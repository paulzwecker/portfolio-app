import { roomCapacity } from "./storage-layout";
import type { Site } from "./model";
import {
  WEEK,
  weeklyOrderId,
  MAX_BATCHES,
  isSale,
  type WeekPlan,
  type WeekOptions,
  type WeekResult,
  type WeekLot,
  type ProductionRoute,
} from "./week-model";
import { planningLeadWeeks, scheduleRules } from "./planning-rules";
import { planningRoutes } from "./week-defaults";
import { inspectFutureOrders, poolRule } from "./pool-inspections";
import { repeatedPlan } from "./repeated-plan";
import { annualPlans } from "./commitment";
import { simulatePeriod } from "./week-engine";
import { forecastOperations, type ScheduledOperation } from "./week-capacity";
import { freezerOpening } from "./week-bookings";
import type { WeekStudy } from "./week-study";

export type PlanningInput = WeekStudy & {
  weeks: number;
  backlog: boolean;
  repeat?: boolean;
  continuous?: boolean;
  warmupWeeks?: number;
  poolCheck?: string;
};
export type PlanningReport = ReturnType<typeof planningReport>;
export type PlanningResponse = { report: PlanningReport } | { error: string };
export type MoveScope = "operation" | "lot" | "order";

export function withoutTargets(plan: WeekPlan): WeekPlan {
  return {
    ...plan,
    orders: plan.orders.map((order) => {
      if (!order.bookings) return order;
      const updated = { ...order };
      delete updated.bookings;
      return updated;
    }),
  };
}

// A campaign moves only the selected machine's work. Upstream and downstream
// steps remain independent. A production order owns each physical batch.
export function moveOperations(
  plan: WeekPlan,
  operations: ScheduledOperation[],
  selected: ScheduledOperation,
  at: number | undefined,
  scope: MoveScope,
): WeekPlan {
  if (plan.frozen || !selected.editable || selected.week !== 1) return plan;
  const order = plan.orders.find((o) => o.id === selected.orderId);
  if (!order) return plan;
  const work = operations
    .filter(
      (op) =>
        op.editable &&
        op.week === 1 &&
        op.orderId === order.id &&
        op.assetId === selected.assetId &&
        (scope === "order" ||
          (scope === "lot"
            ? op.batch === selected.batch
            : op.id === selected.id)),
    )
    .sort((a, b) => a.batch - b.batch || a.plannedStart - b.plannedStart);
  if (!work.length) return plan;
  const keys = new Set(work.map((op) => op.batch + "-" + op.step));
  const bookings = (order.bookings ?? []).filter(
    (b) => !keys.has(b.batch + "-" + b.step),
  );
  if (at !== undefined) {
    for (const op of work) {
      if (!Number.isInteger(at) || at < 0 || at >= 52 * WEEK)
        throw Error("Choose a start within the 52-week planning horizon.");
      bookings.push({
        batch: op.batch,
        step: op.step,
        assetId: op.assetId,
        at,
      });
      at += op.planned.reduce((sum, e) => sum + e.end - e.start, 0);
    }
  }
  const edited = { ...order };
  if (bookings.length) edited.bookings = bookings;
  else delete edited.bookings;
  return {
    ...plan,
    orders: plan.orders.map((o) => (o === order ? edited : o)),
  };
}

export function demoRoute(routes: ProductionRoute[]) {
  return routes.find(
    (r) =>
      !isSale(r) &&
      r.upper.mixer.id === "M2" &&
      r.upper.film.id === "F2" &&
      r.upper.product.id === "h1-a-c",
  );
}

// The isolated trial takes its timings and pack sizes from the active model.
// Only the two batches belong to the trial, with no synthetic follow-up orders.
export function campaignTrial(
  site: Site,
  route: ProductionRoute,
  options: WeekOptions,
): WeekStudy {
  if (isSale(route)) throw Error("A film route is required.");
  const plan: WeekPlan = {
    campaign: 2,
    commitments: [],
    orders: [
      {
        id: "A01",
        batches: 2,
        routeId: route.id,
        release: 0,
        due: 4 * 1440,
        priority: 1,
      },
    ],
  };
  const trialOptions = { ...options, freezerSlots: 300, freezerOpening: 0 };
  const ops = forecastOperations(site, [plan], trialOptions);
  const film = ops.find(
    (op) => op.assetId === route.upper.film.id && op.orderId === "A01",
  );
  if (!film)
    throw Error("Check the M2 and F2 route before starting this trial.");
  return {
    site,
    plan: moveOperations(plan, ops, film, 2 * 1440, "order"),
    options: trialOptions,
  };
}

export type PlanningHorizon = Pick<
  PlanningInput,
  "weeks" | "backlog" | "repeat" | "continuous" | "warmupWeeks" | "poolCheck"
>;

export function sameHorizon(a: PlanningHorizon, b: PlanningHorizon) {
  return (
    a.weeks === b.weeks &&
    a.backlog === b.backlog &&
    !!a.repeat === !!b.repeat &&
    !!a.continuous === !!b.continuous &&
    (a.warmupWeeks ?? 0) === (b.warmupWeeks ?? 0) &&
    a.poolCheck === b.poolCheck
  );
}

type SeriesInput = PlanningHorizon &
  Pick<WeekStudy, "site" | "plan" | "options">;

export function repeatTail(site: Site, plan: WeekPlan) {
  const rules = plan.rules;
  if (!rules) return 2;
  const ids = new Set(plan.orders.map((o) => o.routeId));
  const products = new Set(
    planningRoutes(site)
      .routes.filter((r) => ids.has(r.id) && !isSale(r))
      .map((r) => r.upper.product.id),
  );
  return Math.max(
    0,
    ...Array.from(products, (id) => planningLeadWeeks(site, rules, id)),
  );
}

// Demand is sampled once, independently of the variant's qualifications and
// operating parameters. Keep old repeat horizons reproducible for saved plans.
export function customerSeries({
  site,
  plan,
  weeks,
  backlog,
  repeat,
  continuous,
  poolCheck,
  warmupWeeks = 0,
}: Omit<SeriesInput, "options">): WeekPlan[] {
  if (
    !Number.isInteger(warmupWeeks) ||
    warmupWeeks < 0 ||
    warmupWeeks >= weeks ||
    (warmupWeeks && !repeat && !backlog) ||
    (continuous && !repeat) ||
    (poolCheck !== undefined && (!backlog || repeat || weeks === 1))
  )
    throw Error("Check demand and keep at least one measurement week.");
  if (weeks === 1) return [plan];
  if (backlog && !repeat) {
    const plans = annualPlans(site, plan, weeks);
    return poolCheck === undefined
      ? plans
      : inspectFutureOrders(plans, poolRule({ site, plan }, poolCheck));
  }
  const tail = repeat && !continuous ? repeatTail(site, plan) : 0;
  return Array.from({ length: weeks }, (_, i) =>
    i === 0
      ? plan
      : repeat && i + tail < weeks
        ? repeatedPlan(plan, i)
        : { campaign: plan.campaign, orders: [] },
  );
}

// Only unplanned future commitments may be released earlier. Never move a
// planner-entered release, change a due date or exceed the weekly lot limit.
export function releaseBacklog(
  site: Site,
  demand: WeekPlan[],
  moved?: Map<string, string>,
): WeekPlan[] {
  const rules = demand[0]?.rules;
  if (!rules || demand.length <= 1) return demand;
  const routes = new Map(planningRoutes(site).routes.map((r) => [r.id, r]));
  const series = demand.map((p) => ({ ...p, orders: [...p.orders] }));
  const counts = series.map((p) => p.orders.reduce((n, o) => n + o.batches, 0));
  const ids = series.map((p) => new Set(p.orders.map((o) => o.id)));
  for (let week = 1; week < series.length; week++) {
    series[week].orders = series[week].orders.filter((order) => {
      const route = routes.get(order.routeId);
      if (!route || isSale(route)) return true;
      const lead = planningLeadWeeks(site, rules, route.upper.product.id);
      for (let earlier = Math.max(0, week - lead); earlier < week; earlier++) {
        if (
          counts[earlier] + order.batches > MAX_BATCHES ||
          ids[earlier].has(order.id)
        )
          continue;
        // A decision may change the release week of the same physical order.
        // Retain its original occurrence for paired Monte Carlo event draws.
        moved?.set(
          weeklyOrderId(earlier, order.id),
          weeklyOrderId(week, order.id),
        );
        series[earlier].orders.push({
          ...order,
          due: order.due + (week - earlier) * WEEK,
        });
        counts[earlier] += order.batches;
        counts[week] -= order.batches;
        ids[earlier].add(order.id);
        return false;
      }
      return true;
    });
  }
  return series;
}

export function rawPlanningSeries(
  input: Omit<SeriesInput, "options"> & Partial<Pick<WeekStudy, "options">>,
) {
  const demand = customerSeries(input);
  return input.backlog && !input.repeat
    ? releaseBacklog(input.site, demand)
    : demand;
}

export function planningSeries(
  input: Omit<SeriesInput, "options"> & Partial<Pick<WeekStudy, "options">>,
) {
  return scheduleRules(input.site, rawPlanningSeries(input), input.options)
    .plans;
}

export function planningReport(input: PlanningInput) {
  const { site, options } = input;
  const { plans, targets, conflicts } = scheduleRules(
    site,
    rawPlanningSeries(input),
    options,
  );
  const run = simulatePeriod(site, plans, options);
  const changed = plans.some((p) => p.orders.some((o) => o.bookings?.length));
  const control = changed
    ? simulatePeriod(
        site.planner ? { ...site, planner: undefined } : site,
        plans.map(withoutTargets),
        options,
      )
    : run;
  const issues = [...new Set([...run.issues, ...control.issues])];
  const operations = issues.length
    ? []
    : forecastOperations(site, plans, options, run);
  // An early release from the backlog can fall into week one, but it does not
  // become a mutable order in the user's saved first-week book.
  if (input.backlog && !input.repeat && input.plan.rules) {
    const manual = new Set(input.plan.orders.map((o) => o.id));
    for (const op of operations)
      if (op.week === 1 && !manual.has(op.orderId)) op.editable = false;
  }
  return { plans, run, control, operations, issues, targets, conflicts };
}

export function storageReport(
  site: Site,
  options: WeekOptions,
  run: WeekResult,
  at: number,
) {
  return site.assets
    .filter((a) => a.kind === "freezer")
    .map((asset) => {
      const capacity = roomCapacity(site, asset, options.freezerSlots);
      const opening = freezerOpening(asset, options);
      const reserved = run.events.filter(
        (e) =>
          e.kind === "storage" &&
          e.assetId === asset.id &&
          e.start <= at &&
          at < e.end,
      );
      const booked = reserved.reduce((n, e) => n + (e.units ?? 0), 0);
      const ids = new Set(reserved.map((e) => e.lotId));
      const resin = new Set(
        reserved.filter((e) => !e.stock).map((e) => e.lotId),
      );
      const rolls = new Set(reserved.map((e) => e.itemId));
      // Keep the load IDs behind the displayed physical count. An inbound
      // reservation alone must never appear in the freezer drilldown.
      const present = new Map<string, Set<string>>();
      const counts = { film: 0, tape: 0, finished: 0 };
      let stored = 0,
        kg = 0;
      for (const lot of run.lots) {
        if (!ids.has(lot.id)) continue;
        const loads = new Set<string>();
        for (const row of lot.items) {
          if (
            !rolls.has(row.id) ||
            row.frozen === undefined ||
            row.frozen > at ||
            (row.removedAt !== undefined && row.removedAt <= at) ||
            (row.exit !== undefined && row.exit <= at)
          )
            continue;
          counts[
            row.kind === "slit"
              ? "finished"
              : row.kind === "tape"
                ? "tape"
                : "film"
          ]++;
          stored++;
          loads.add(row.id);
        }
        if (resin.has(lot.id))
          for (const u of lot.units) {
            if (
              u.frozen !== undefined &&
              u.frozen <= at &&
              (u.exit === undefined || u.exit > at)
            ) {
              stored++;
              kg += u.kg;
              loads.add(u.id);
            }
          }
        if (loads.size) present.set(lot.id, loads);
      }
      return {
        present,
        counts,
        asset,
        capacity,
        opening,
        stored,
        kg,
        booked,
        free: capacity - opening - booked,
        peak: run.peak[asset.id] ?? opening,
        reserved: ids,
      };
    });
}

export function coldMetrics(site: Site, run: WeekResult) {
  const cold = new Set(
    site.assets.filter((a) => a.kind === "freezer").map((a) => a.id),
  );
  const reservations = new Map<string, number>();
  let slotMinutes = 0,
    frozenKgMinutes = 0;
  for (const e of run.events) {
    if (e.kind === "storage" && cold.has(e.assetId)) {
      slotMinutes += (e.end - e.start) * (e.units ?? 0);
      if (!e.stock) reservations.set(e.lotId, e.end);
    }
  }
  // Open reservations are clipped at the simulation horizon. Only count
  // physical storage between each pallet's arrival and its own departure.
  for (const lot of run.lots) {
    const end = reservations.get(lot.id);
    if (end === undefined) continue;
    for (const unit of lot.units)
      if (unit.frozen !== undefined)
        frozenKgMinutes +=
          unit.kg * Math.max(0, Math.min(end, unit.exit ?? end) - unit.frozen);
  }
  return {
    slotMinutes,
    frozenKgMinutes,
    transfers: run.loadedTrips ?? 0,
    peak: Math.max(0, ...Array.from(cold, (id) => run.peak[id] ?? 0)),
  };
}

// Expiry is paused separately for each frozen unit. The earliest expiry
// governs the batch. Never project a future release from a planned target.
export function resinTiming(lot: WeekLot, route: ProductionRoute, at: number) {
  const limit = route.upper.material.outtime;
  const mixed = lot.batchEnd;
  if (mixed === undefined || at < mixed || limit === undefined) return;
  const stop = Math.min(lot.end ?? at, at);
  let remaining = Infinity;
  let paused = true;
  for (const unit of lot.units) {
    const arrived = unit.frozen;
    const inStore =
      arrived !== undefined &&
      arrived <= stop &&
      (unit.exit === undefined || stop < unit.exit);
    if (!inStore) paused = false;
    const frozen =
      arrived === undefined
        ? 0
        : Math.max(0, Math.min(stop, unit.exit ?? stop) - arrived);
    remaining = Math.min(remaining, limit * 60 - (stop - mixed - frozen));
  }
  if (!Number.isFinite(remaining)) return;
  return { remaining: Math.max(0, remaining), paused };
}

export function lotConstraints(run: WeekResult) {
  const reasons = new Map<string, Set<string>>();
  function add(id: string, reason: string) {
    const set = reasons.get(id) ?? new Set<string>();
    set.add(reason);
    reasons.set(id, set);
  }
  for (const l of run.lots)
    if (
      l.status === "blocked" ||
      l.status === "expired" ||
      l.status === "partial"
    )
      add(l.id, l.reason);
  for (const e of run.events)
    if (e.kind === "wait" && e.label.startsWith("No space available"))
      add(e.lotId, e.label);
  return reasons;
}
