import { changeTime, paperRolls, type LastRun } from "./changeover-time";
import { runOrderId } from "./event-draws";
import { routeForOrder } from "./commitment";
import { slitterDelay } from "./flow-settings";
import type { Site, Step } from "./model";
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
  source: "plant" | "product" | "manual";
};
type Job = {
  order: WeekOrder;
  offset: number;
  label: string;
  bookings: OperationBooking[];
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
  materialReady?: number;
  check: Step;
  pin?: OperationBooking;
  gap?: GapRule;
  source: RuleTarget["source"];
  parents: Task[];
  start: number;
  release: number;
  ready: number;
  predecessor: number;
};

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

function prepare(task: Task) {
  const { job, parents, gap } = task;
  task.predecessor = Math.max(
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

// Reserve manual windows first. Fit work in release order around those
// windows. Cadence applies only to first starts of distinct orders per asset.
function allocate(
  tasks: Task[],
  cadence: number,
  conflicts: Set<string>,
  commit: (task: Task) => void,
) {
  const fixed = tasks.filter((t) => t.pin).sort((a, b) => a.start - b.start);
  const queue = tasks
    .filter((t) => !t.pin)
    .sort(
      (a, b) =>
        a.ready - b.ready || a.job.order.priority - b.job.order.priority,
    );
  const started = new Set<Job>();
  let previous: LastRun | undefined;
  let free = 0,
    nextOrder = 0,
    i = 0,
    j = 0;
  while (i < queue.length || j < fixed.length) {
    const candidate = queue[i],
      pin = fixed[j];
    const earliest =
      candidate &&
      Math.max(
        candidate.ready,
        free,
        started.has(candidate.job) ? 0 : nextOrder,
      );
    const change = candidate?.setup?.(previous, earliest);
    let task: Task;
    if (
      pin &&
      (!candidate ||
        earliest + candidate.duration + (change?.setup ?? 0) > pin.start ||
        (pin.job !== candidate.job &&
          !started.has(pin.job) &&
          !started.has(candidate.job) &&
          earliest + cadence > pin.start))
    ) {
      task = pin;
      j++;
      if (
        pin.start <
        Math.max(pin.ready, free, started.has(pin.job) ? 0 : nextOrder)
      )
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
      task.start = Math.max(pin.start, pin.predecessor, free);
    } else {
      task = candidate;
      task.start = earliest;
      i++;
    }
    if (!started.has(task.job)) {
      started.add(task.job);
      nextOrder = Math.max(nextOrder, task.start + cadence);
    }
    const setup =
      task === candidate ? change : task.setup?.(previous, task.start);
    if (setup) {
      task.duration += setup.setup;
      previous = { ...setup.next, ended: task.start + task.duration };
    }
    free = Math.max(free, task.start + task.duration);
    commit(task);
  }
}

// Expand only at the simulation boundary. Drafts retain the rule and any
// manual exceptions. Removing rules from the output prevents a second pass
// from misclassifying derived times as manual bookings.
export function scheduleRules(
  site: Site,
  plans: WeekPlan[],
  options: WeekOptions = standardWeek(),
  forecast?: { arrivals: Map<string, { at: number }> },
) {
  const targets: RuleTarget[] = [];
  const estimates: RuleTarget[] = [];
  const conflicts = new Set<string>();
  const rules = plans[0]?.rules;
  if (!rules) return { plans, targets, estimates, conflicts: [] as string[] };
  if (!validPlanningRules(rules))
    throw Error("Check planning rules and product overrides.");
  const cadence = ruleGapMinutes(rules.cadence);
  const rolls = forecast && paperRolls(site.materials ?? []);
  const machines = forecast && new Map(site.assets.map((a) => [a.id, a]));
  const routes = new Map(planningRoutes(site).routes.map((r) => [r.id, r]));
  const stages = {
    mix: new Map<string, Task[]>(),
    film: new Map<string, Task[]>(),
    tape: new Map<string, Task[]>(),
    slit: new Map<string, Task[]>(),
  };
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
      };
      jobs.push(job);
      const pins = new Map(
        order.bookings?.map((b) => [b.batch + ":" + b.step, b]),
      );
      const overrides = rules.overrides?.[route.upper.product.id];
      for (let batch = 1; batch <= order.batches; batch++) {
        const batchTasks = new Map<string, Task>();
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
          const previous =
            stage === "mix"
              ? []
              : stage === "film"
                ? ["mix"]
                : stage === "tape"
                  ? ["O" + step.slice(1), "U" + step.slice(1)]
                  : [step.split(".")[0]];
          const nominal = recipe.phases.reduce((sum, p) => sum + p.minutes, 0);
          const duration =
            Math.max(
              1,
              Math.ceil(
                (nominal * (options.fasterAsset === assetId ? 90 : 100)) / 100,
              ),
            ) + (stage === "slit" ? slitterDelay(options) : 0);
          const task: Task = {
            job,
            batch,
            step,
            assetId,
            pin,
            gap,
            check,
            duration,
            parents: previous.map((id) => batchTasks.get(id)!),
            source: pin ? "manual" : override ? "product" : "plant",
            start: job.offset + (pin?.at ?? 0),
            release: 0,
            ready: 0,
            predecessor: 0,
          };
          if (forecast && rolls) {
            const machine = machines?.get(assetId);
            const id =
              plans.length > 1 ? runOrderId(site, wi, order.id) : order.id;
            const lot = { id: id + "-" + batch };
            task.materialReady = forecast.arrivals.get(lot.id + "-" + step)?.at;
            // Deliberately omit the execution context. Changeover times
            // come from the current staffing matrix, never its future draws.
            if (machine)
              task.setup = (prior, at) =>
                changeTime(
                  { machine, recipe, lot, resin: route.resin },
                  prior,
                  at,
                  rolls,
                );
          }
          batchTasks.set(step, task);
          const queue = stages[stage].get(assetId) ?? [];
          queue.push(task);
          stages[stage].set(assetId, queue);
        }
      }
      return order;
    });
    return copy;
  });
  const inspected = nominalChecks(site, options);
  for (const stage of ["mix", ...links] as const) {
    for (const tasks of stages[stage].values()) {
      tasks.forEach(prepare);
      allocate(tasks, cadence, conflicts, (task) => {
        const { job, assetId, batch, step, start, pin, gap, source } = task;
        task.release = inspected(task, start + task.duration);
        const at = pin?.at ?? start - job.offset;
        const booking = { assetId, batch, step, at };
        const target = {
          ...booking,
          week: job.offset / WEEK + 1,
          orderId: job.order.id,
          predecessor: task.predecessor - job.offset,
          ...(forecast && { duration: task.duration }),
          source,
        };
        estimates.push(target);
        // The mixer normally follows the dispatch queue. With a zero
        // slitting gap the real infeed and freezer decide when to pull.
        if (
          pin ||
          cadence ||
          stage === "film" ||
          stage === "tape" ||
          gap?.value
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
      });
    }
  }
  for (const job of jobs)
    if (job.bookings.length) job.order.bookings = job.bookings;
  return { plans: result, targets, estimates, conflicts: [...conflicts] };
}
