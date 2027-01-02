import { scrapMetres } from "./web-scrap";
import { changeTime, paperRolls, type LastRun } from "./changeover-time";
import { runOrderId } from "./event-draws";
import { routeForOrder } from "./commitment";
import { slitterDelay } from "./flow-settings";
import { nominalInbound } from "./nominal-inbound";
import { SupportRuntime } from "./support-runtime";
import { supportSettings } from "./support";
import { plannedPurchases } from "./material-needs";
import type { ProductionPlanner, Recipe, Site, Step } from "./model";
import { nominalTapeExtra } from "./tape-progress";
import {
  mixerWindows,
  compareJobs,
  nominalSignoff,
  nominalDuration,
} from "./nominal-mixer";
import {
  activeProductionSample,
  sampleMaterial,
  sampleMinutes,
} from "./sample-plan";
import { bookingIssues, bookingSteps } from "./week-bookings";
import { planningRoutes, standardWeek } from "./week-defaults";
import {
  isSale,
  MAX_BATCHES,
  WEEK,
  type OperationBooking,
  type WeekOptions,
  type WeekOrder,
  type WeekPlan,
} from "./week-model";

export const ruleLimits = {
  hours: 52 * 7 * 24 - 1,
  days: 52 * 7 - 1,
  weeks: 51,
};
export type GapRule = { unit: keyof typeof ruleLimits; value: number };
const links = ["film", "tape", "slit"] as const;
type Link = (typeof links)[number];
export type PlanningRules = Record<Link | "cadence", GapRule> & {
  overrides?: Record<string, Partial<Record<Link, GapRule>>>;
};

export const currentPlanning: PlanningRules = {
  film: { unit: "weeks", value: 1 },
  tape: { unit: "weeks", value: 1 },
  slit: { unit: "hours", value: 0 },
  cadence: { unit: "hours", value: 0 },
};

function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function validGap(v: unknown): v is GapRule {
  if (
    !record(v) ||
    Object.keys(v).length !== 2 ||
    !Object.hasOwn(v, "unit") ||
    !Object.hasOwn(v, "value") ||
    typeof v.unit !== "string" ||
    !Object.hasOwn(ruleLimits, v.unit)
  )
    return false;
  return (
    typeof v.value === "number" &&
    Number.isInteger(v.value) &&
    v.value >= 0 &&
    v.value <= ruleLimits[v.unit as GapRule["unit"]]
  );
}

export function validPlanningRules(v: unknown): v is PlanningRules {
  if (
    !record(v) ||
    Object.keys(v).some(
      (k) => ![...links, "cadence", "overrides"].includes(k),
    ) ||
    !links.every((k) => Object.hasOwn(v, k) && validGap(v[k])) ||
    !Object.hasOwn(v, "cadence") ||
    !validGap(v.cadence) ||
    v.cadence.unit === "weeks"
  )
    return false;
  return (
    v.overrides === undefined ||
    (record(v.overrides) &&
      Object.entries(v.overrides).every(
        ([id, row]) =>
          id.trim() &&
          id.length <= 160 &&
          !Object.hasOwn(Object.prototype, id) &&
          record(row) &&
          Object.keys(row).length > 0 &&
          Object.entries(row).every(
            ([key, gap]) => links.some((k) => k === key) && validGap(gap),
          ),
      ))
  );
}

export function ruleGapMinutes(gap: GapRule) {
  return (
    gap.value * ({ hours: 60, days: 1440, weeks: WEEK } as const)[gap.unit]
  );
}

// Planning horizon allowance only. Nominal operation times and any capacity
// conflicts are evaluated on each actual order below.
export function planningLeadWeeks(
  site: Site,
  rules: PlanningRules,
  productId?: string,
) {
  let weeks = 0;
  for (const product of site.products) {
    if (
      (productId !== undefined && product.id !== productId) ||
      !product.steps.some((s) => s.kind === "tape")
    )
      continue;
    const overrides = rules.overrides?.[product.id];
    const total = links.reduce(
      (sum, key) => sum + ruleGapMinutes(overrides?.[key] ?? rules[key]),
      0,
    );
    weeks = Math.max(weeks, Math.ceil(total / WEEK));
  }
  return weeks;
}

// Times use the same origin as an OperationBooking (Monday 06:00 of the order
// week). predecessor is the latest nominal release of all required inputs.
export type RuleTarget = OperationBooking & {
  week: number;
  orderId: string;
  predecessor: number;
  duration?: number;
  /** End including nominal output checks, relative to the order week. */
  nominalEnd?: number;
  /** Machine work across staffed shifts, in absolute horizon minutes. */
  slices?: { start: number; end: number }[];
  source: "plant" | "product" | "manual";
};
type Job = {
  order: WeekOrder;
  offset: number;
  label: string;
  bookings: OperationBooking[];
  filmWindows: Map<number, number>;
};
type Task = {
  job: Job;
  batch: number;
  step: string;
  assetId: string;
  duration: number;
  setup?: (
    prior: LastRun | undefined,
    start: number,
  ) => ReturnType<typeof changeTime>;
  windows?: ReturnType<typeof mixerWindows>;
  slices?: RuleTarget["slices"];
  materialReady?: number;
  check: Step;
  pin?: OperationBooking;
  gap?: GapRule;
  source: RuleTarget["source"];
  parents: Task[];
  filmRank?: number;
  start: number;
  release: number;
  ready: number;
  predecessor: number;
};

// Shared by the nominal plan and the fallback load of an unfinished job.
// A tape roll change is work between two rolls, independent of matrix setup.
export function bookingDuration(
  order: WeekOrder,
  step: string,
  recipe: Recipe,
  assetId: string,
  options?: WeekOptions,
) {
  const duration = nominalDuration(recipe, assetId, options ?? {});
  if (step.endsWith("-S")) return duration + slitterDelay(options);
  return step.startsWith("T") && (order.filmCampaign || scrapMetres(recipe))
    ? duration +
        nominalTapeExtra(
          recipe,
          duration,
          order.filmCampaign?.rollChangeMinutes ?? 0,
        )
    : duration;
}

// An adaptive set is estimated conservatively as single pairs. The
// runtime dispatcher can extend it when actual tape supply permits.
function filmRank(order: WeekOrder, step: string) {
  const policy = order.filmCampaign;
  if (!policy || policy.mode !== "fixed") return;
  const n = Number(step.slice(1)) - 1;
  return (
    Math.floor(n / policy.setSize) * 2 * policy.setSize +
    (step[0] === "U" ? policy.setSize : 0) +
    (n % policy.setSize)
  );
}

// Nominal lead time is a planning input. The calendar remains responsible
// for actual inspections, shared resources, modeled approvals and outtime.
function nominalChecks(site: Site, options: WeekOptions) {
  const tests = new Map<string, number>();
  const fallbackLab = site.assets.find((a) => a.kind === "lab")?.id;
  return (task: Task, end: number) => {
    const sample = activeProductionSample(site, task.check);
    if (!sample && site.recipeVersion === 6) return end;
    const elapsed = sample
      ? sampleMinutes(sample.labId ? sample : { ...sample, labId: fallbackLab })
      : undefined;
    const due = end + (elapsed ?? options.labMinutes);
    const films = task.job.order.filmRolls;
    if (films && /^[OU]/.test(task.step))
      return Math.max(
        due,
        end + (sample?.sampling ?? 0) + films.packMinutes + films.labelMinutes,
      );
    const material = sampleMaterial(site, task.check);
    const frequency = material?.inspection?.frequency;
    if (!material || (frequency !== "lot" && frequency !== "order")) return due;
    const key = JSON.stringify([
      task.job.offset,
      task.job.order.id,
      task.assetId,
      material.id,
      frequency === "lot" ? task.batch : 0,
    ]);
    if (!tests.has(key)) tests.set(key, due);
    return Math.max(tests.get(key)!, end);
  };
}

function prepare(task: Task, floor = 0) {
  const { job, parents, gap } = task;
  task.predecessor = Math.max(
    floor,
    job.offset + job.order.release,
    task.materialReady ?? -Infinity,
    ...parents.map((t) => t.release),
  );
  if (gap?.unit === "weeks") {
    // Friday → next Monday is one planning week. An inspection ending on
    // Monday still gates the start but does not add another week.
    const from = Math.max(...parents.map((t) => t.start));
    task.ready = Math.max(
      task.predecessor,
      Math.floor(from / WEEK) * WEEK + ruleGapMinutes(gap),
    );
  } else {
    task.ready = task.predecessor + (gap ? ruleGapMinutes(gap) : 0);
  }
}

type MixerPolicy = {
  sequence: ProductionPlanner["sequence"];
};
function rank(a: Task, b: Task, sequence: MixerPolicy["sequence"]) {
  const one = a.job.order,
    two = b.job.order;
  return (
    compareJobs(
      sequence,
      { priority: one.priority, due: a.job.offset + one.due },
      { priority: two.priority, due: b.job.offset + two.due },
    ) ||
    a.ready - b.ready ||
    a.job.offset - b.job.offset ||
    one.id.localeCompare(two.id, "en") ||
    a.batch - b.batch
  );
}

// Reserve manual windows first. Fit work in release order around those
// windows. Cadence applies only to first starts of distinct orders per asset.
function allocate(
  tasks: Task[],
  cadence: number,
  conflicts: Set<string>,
  commit: (task: Task) => void,
  mixer?: MixerPolicy,
) {
  const fixed = tasks.filter((t) => t.pin).sort((a, b) => a.start - b.start);
  const queue = tasks
    .filter((t) => !t.pin)
    .sort(
      (a, b) =>
        a.ready - b.ready ||
        a.job.order.priority - b.job.order.priority ||
        (a.job === b.job && a.batch === b.batch
          ? (a.filmRank ?? 0) - (b.filmRank ?? 0)
          : 0),
    );
  const started = new Set<Job>();
  let previous: LastRun | undefined;
  let free = 0,
    nextOrder = 0,
    i = 0,
    j = 0;
  const staffed = (task: Task, at: number) => {
    const { setup, windows } = task;
    return windows?.next(at, setup && (() => setup(previous, at))) ?? at;
  };
  const startOf = (task: Task) =>
    staffed(
      task,
      Math.max(task.ready, free, started.has(task.job) ? 0 : nextOrder),
    );
  function slot(t: Task, at: number) {
    const setup = t.setup?.(previous, at);
    const minutes = t.duration + (setup?.setup ?? 0);
    const { slices, conflict } = t.windows?.reserve(at, setup) ?? {};
    return {
      start: at,
      setup,
      minutes,
      slices,
      conflict,
      end: slices?.at(-1)?.end ?? at + minutes,
    };
  }
  while (i < queue.length || j < fixed.length) {
    const pin = fixed[j];
    // Choose only among tasks which can actually start when this machine
    // becomes free. A newly eligible urgent job can precede a waiting batch.
    // Avoid re-sorting the full horizon at each dispatch.
    let chosen = -1;
    let reservation: ReturnType<typeof slot> | undefined;
    for (let k = i; k < queue.length; k++) {
      const t = queue[k];
      if (reservation && t.ready > reservation.start) break;
      if (!mixer && k > i) break;
      const at = startOf(t);
      if (pin && at >= pin.start) continue;
      if (
        mixer &&
        reservation &&
        (at > reservation.start ||
          (at === reservation.start &&
            rank(t, queue[chosen], mixer.sequence) >= 0))
      )
        continue;
      if (
        pin &&
        pin.job !== t.job &&
        !started.has(pin.job) &&
        !started.has(t.job) &&
        at + cadence > pin.start
      )
        continue;
      const offer = slot(t, at);
      if (pin && offer.end > pin.start) continue;
      chosen = k;
      reservation = offer;
    }
    let task: Task;
    if (!reservation && pin) {
      task = pin;
      j++;
      if (pin.start < Math.max(startOf(pin), staffed(pin, pin.start)))
        conflicts.add(
          pin.job.label +
            " · " +
            pin.assetId +
            " · " +
            pin.step +
            " · Manual start conflicts with the planned release, capacity or spacing.",
        );
      // Keep the user's requested minute on the booking. It cannot release
      // downstream material before either the input or the machine exists.
      reservation = slot(
        pin,
        staffed(pin, Math.max(pin.start, pin.predecessor, free)),
      );
    } else {
      task = queue[chosen];
      if (chosen !== i) queue.splice(i, 0, ...queue.splice(chosen, 1));
      i++;
    }
    task.start = reservation!.start;
    task.slices = reservation!.slices;
    if (!started.has(task.job)) {
      started.add(task.job);
      nextOrder = Math.max(nextOrder, task.start + cadence);
    }
    const { setup, end, conflict } = reservation!;
    if (conflict) conflicts.add(conflict);
    if (setup) {
      if (mixer) for (const issue of setup.issues) conflicts.add(issue);
      previous = { ...setup.next, ended: end };
    }
    task.duration = end - task.start;
    free = end;
    commit(task);
  }
}

export function hasPlannerSchedule(plans: WeekPlan[]) {
  return plans.some((p) =>
    p.orders.some(
      (o) => Array.isArray(o.bookings) && o.bookings.some((b) => b?.derived),
    ),
  );
}
type Forecast = {
  arrivals: Map<string, { at: number; issue?: number }>;
  prepareInputs?: true;
};
const gap: GapRule = { value: 0, unit: "hours" };
const immediate: PlanningRules = {
  film: gap,
  tape: gap,
  slit: gap,
  cadence: gap,
};

// Expand only at the simulation boundary. Drafts retain the rule and any
// manual exceptions. Removing rules from the output prevents a second pass
// from misclassifying derived times as manual bookings.
export function scheduleRules(
  site: Site,
  plans: WeekPlan[],
  options: WeekOptions = standardWeek(),
  forecast?: Forecast,
) {
  if (!site.planner || forecast || !plans.length)
    return compile(site, plans, options, forecast);
  if (hasPlannerSchedule(plans))
    return {
      plans,
      targets: [] as RuleTarget[],
      estimates: [] as RuleTarget[],
      conflicts: [] as string[],
    };
  const arrivals: Forecast["arrivals"] = new Map();
  const forecastInputs = { arrivals, prepareInputs: true as const };
  let result = compile(site, plans, options, forecastInputs);
  // Net the whole tentative schedule before moving a slot for a known
  // receipt. An uncovered requirement with a new purchase has a delivery
  // calculated *from* its slot, never use that as a constraint on the slot.
  // Moving a slot may give its original reservation to another batch. Only
  // raise lower bounds, then verify the netting again. No stochastic draws.
  if (site.inventory?.length) {
    const services = nominalInbound(site);
    const signoff = nominalSignoff(site) ?? site.planner.minutes;
    for (let pass = 0; ; pass++) {
      let moved = false;
      for (const lot of plannedPurchases(site, result.plans).lots) {
        const service = services.get(lot.materialId);
        if (!service && lot.source !== "confirmed") continue;
        // A confirmed order can arrive before Planning signs off. A new
        // order still needs purchase approval and its normal receipt route.
        const ready =
          lot.source === "stock"
            ? 0
            : (lot.source === "confirmed"
                ? lot.plannedAt
                : signoff + (service?.approval ?? 0)) + (service?.receipt ?? 0);
        for (const { operation } of lot.uses) {
          const prior = arrivals.get(operation);
          const at = Math.max(ready, prior?.at ?? signoff);
          const issue = Math.max(service?.issue ?? 0, prior?.issue ?? 0);
          if (at === (prior?.at ?? signoff) && issue === (prior?.issue ?? 0))
            continue;
          arrivals.set(operation, { at, issue });
          moved = true;
        }
      }
      if (!moved) break;
      if (pass >= 16) {
        result.conflicts.push(
          "Check material allocations. Some promised receipts still fall after their proposed use.",
        );
        break;
      }
      result = compile(site, plans, options, forecastInputs);
    }
  }
  return result;
}

function compile(
  site: Site,
  plans: WeekPlan[],
  options: WeekOptions,
  forecast?: Forecast,
) {
  const targets: RuleTarget[] = [];
  const estimates: RuleTarget[] = [];
  const conflicts = new Set<string>();
  const policy = site.planner;
  const signoff = nominalSignoff(site);
  if (policy && signoff === undefined)
    conflicts.add(
      "Planning · No planner on shift. A timetable can be proposed but cannot be released.",
    );
  const rules = plans[0]?.rules ?? (policy ? immediate : undefined);
  if (!rules) return { plans, targets, estimates, conflicts: [] as string[] };
  if (!validPlanningRules(rules))
    throw Error("Check planning rules and product overrides.");
  const cadence = ruleGapMinutes(rules.cadence);
  // Reserve nominal paper and tape changeovers even when compiling
  // spacing rules directly, before there is an inventory forecast.
  const campaigns = plans.some((p) => p.orders.some((o) => o.filmCampaign));
  const rolls = (forecast || campaigns) && paperRolls(site.materials ?? []);
  const machines =
    forecast || campaigns
      ? new Map(site.assets.map((a) => [a.id, a]))
      : undefined;
  const routes = new Map(planningRoutes(site).routes.map((r) => [r.id, r]));
  const stages = {
    mix: new Map<string, Task[]>(),
    film: new Map<string, Task[]>(),
    tape: new Map<string, Task[]>(),
    slit: new Map<string, Task[]>(),
  };
  // Gantt forecasts already contain the compiled mixer slots. Only reserve
  // the shared preparation resources when creating the nominal schedule.
  const support =
    policy && forecast?.prepareInputs && supportSettings(site).enabled
      ? SupportRuntime.nominal(site)
      : undefined;
  const inputs: { task: Task; prepareAt: (at: number) => number }[] = [];
  const jobs: Job[] = [];
  const result = plans.map((plan, wi) => {
    const copy = { ...plan };
    delete copy.rules;
    copy.orders = plan.orders.map((original) => {
      if (
        original.process?.stage === "delivery" ||
        !Number.isInteger(original.batches) ||
        original.batches < 1 ||
        original.batches > MAX_BATCHES
      )
        return original;
      const base = routes.get(original.routeId);
      const route = base && routeForOrder(base, original);
      if (!route || bookingIssues(original, base).length) return original;
      const order = { ...original };
      const job: Job = {
        order,
        offset: wi * WEEK,
        label: "W" + (wi + 1) + " · " + order.id,
        bookings: [...(order.bookings ?? [])],
        filmWindows: new Map(),
      };
      jobs.push(job);
      const pins = new Map(
        order.bookings?.map((b) => [b.batch + ":" + b.step, b]),
      );
      const overrides = rules.overrides?.[route.upper.product.id];
      const batches = new Map<number, Map<string, Task>>();
      const tapeTasks: Task[] = [];
      for (let batch = 1; batch <= order.batches; batch++) {
        const batchTasks = new Map<string, Task>();
        batches.set(batch, batchTasks);
        for (const { assetId, step, recipe } of bookingSteps(
          order,
          route,
          batch,
        )) {
          const pin = pins.get(batch + ":" + step);
          const stage =
            step === "mix"
              ? "mix"
              : step.endsWith("-S")
                ? "slit"
                : step.startsWith("T")
                  ? "tape"
                  : "film";
          const override = stage === "mix" ? undefined : overrides?.[stage];
          const gap = stage === "mix" ? undefined : (override ?? rules[stage]);
          const check =
            isSale(route) || stage === "mix"
              ? route.upper.mixStep
              : stage === "slit"
                ? route.slitStep
                : stage === "tape"
                  ? route.tapeStep
                  : step.startsWith("O")
                    ? route.upper.filmStep
                    : route.lower.filmStep;
          const parents =
            stage === "film"
              ? [batchTasks.get("mix")!]
              : stage === "slit"
                ? [batchTasks.get(step.split(".")[0])!]
                : [];
          const task: Task = {
            job,
            batch,
            step,
            assetId,
            pin,
            gap,
            check,
            duration: bookingDuration(order, step, recipe, assetId, options),
            parents,
            filmRank: stage === "film" ? filmRank(order, step) : undefined,
            source:
              pin && !pin.derived && pin.filmWindow === undefined
                ? "manual"
                : override
                  ? "product"
                  : "plant",
            start: job.offset + (pin?.at ?? 0),
            release: 0,
            ready: 0,
            predecessor: 0,
          };
          if (rolls && (forecast || stage === "film" || stage === "tape")) {
            const machine = machines?.get(assetId);
            const id =
              plans.length > 1 ? runOrderId(site, wi, order.id) : order.id;
            const lot = { id: id + "-" + batch };
            const material = forecast?.arrivals.get(lot.id + "-" + step);
            if (material)
              task.materialReady =
                Math.max(material.at, job.offset + order.release) +
                (material.issue ?? 0);
            if (stage === "mix" && support) {
              prepare(task, signoff ?? policy?.minutes);
              inputs.push({
                task,
                prepareAt: (at) =>
                  support.prepareMixer(recipe, at, lot.id, id, undefined, at),
              });
            }
            // Deliberately omit the execution context. Changeover times
            // come from the current staffing matrix, never its future draws.
            if (machine && policy && stage === "mix")
              task.windows = mixerWindows(site, machine, options, recipe);
            if (machine)
              task.setup = (prior, at) =>
                changeTime(
                  { machine, recipe, lot, resin: route.resin },
                  prior,
                  at,
                  rolls,
                );
          }
          if (stage === "tape") tapeTasks.push(task);
          batchTasks.set(step, task);
          const queue = stages[stage].get(assetId) ?? [];
          queue.push(task);
          stages[stage].set(assetId, queue);
        }
      }
      // A shared pair belongs to the top film’s batch. Its matching bottom
      // film is the extra roll of the next batch in this order only. Resolve
      // after building all tasks so both real releases gate the tape start.
      for (const task of tapeTasks) {
        const batch = batches.get(task.batch)!;
        const pair = task.step.slice(1);
        const upper = batch.get("O" + pair);
        const lower =
          batch.get("U" + pair) ??
          (order.filmCampaign?.crossBatch
            ? batches.get(task.batch + 1)?.get("U" + pair)
            : undefined);
        if (!upper || !lower)
          throw Error("Missing film for " + job.label + " · " + task.step);
        task.parents = [upper, lower];
      }
      return order;
    });
    return copy;
  });
  if (policy && inputs.length) {
    // All mixers draw from the same supply fleet and ovens. A later order
    // must not take the only oven from a batch that can already be started.
    inputs.sort(
      (a, b) =>
        a.task.ready - b.task.ready || rank(a.task, b.task, policy.sequence),
    );
    for (const { task, prepareAt } of inputs)
      task.materialReady = prepareAt(task.ready);
  }
  const inspected = nominalChecks(site, options);
  for (const stage of ["mix", ...links] as const) {
    for (const tasks of stages[stage].values()) {
      const station = machines?.get(tasks[0].assetId);
      const mixer =
        policy && stage === "mix" && station
          ? {
              sequence: policy.sequence,
            }
          : undefined;
      tasks.forEach((t) =>
        prepare(t, mixer ? (signoff ?? policy?.minutes) : 0),
      );
      allocate(
        tasks,
        cadence,
        conflicts,
        (task) => {
          const { job, assetId, batch, step, start, pin, gap, source } = task;
          task.release = inspected(task, start + task.duration);
          const at = pin?.at ?? start - job.offset;
          // Preserve each nominal start in the forecast. At execution the
          // sequence can change once this batch is eligible.
          // Manual pins retain their exact lower bounds.
          let filmWindow = pin?.filmWindow;
          if (!pin && stage === "film" && job.order.filmCampaign) {
            filmWindow = job.filmWindows.get(batch) ?? at;
            job.filmWindows.set(batch, filmWindow);
          }
          const booking = {
            assetId,
            batch,
            step,
            at,
            ...(filmWindow !== undefined && { filmWindow }),
            ...(mixer &&
              !pin && {
                derived: true as const,
                duration: task.duration,
                ...(cadence > 0 && { cadence }),
              }),
          };
          const target = {
            ...booking,
            week: job.offset / WEEK + 1,
            orderId: job.order.id,
            predecessor: task.predecessor - job.offset,
            ...(forecast && { duration: task.duration }),
            ...(policy && { nominalEnd: task.release - job.offset }),
            ...(task.slices &&
              task.start === at + job.offset && { slices: task.slices }),
            source,
          };
          estimates.push(target);
          // The mixer normally follows the dispatch queue. With a zero
          // slitting gap the real infeed and freezer decide when to pull.
          if (
            pin ||
            mixer ||
            cadence ||
            (plans[0].rules &&
              (stage === "film" || stage === "tape" || gap?.value))
          ) {
            if (!pin) job.bookings.push(booking);
            targets.push(target);
            if (at >= 52 * WEEK)
              conflicts.add(
                job.label + " · Start outside the 52-week planning limit.",
              );
          }
          if (task.release > job.offset + job.order.due)
            conflicts.add(
              job.label + " · Planned work extends past the customer due date.",
            );
        },
        mixer,
      );
    }
  }
  for (const job of jobs)
    if (job.bookings.length) job.order.bookings = job.bookings;
  return { plans: result, targets, estimates, conflicts: [...conflicts] };
}
