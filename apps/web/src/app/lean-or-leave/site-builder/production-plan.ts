import type { Site } from "./model";
import {
  WEEK,
  isSale,
  type WeekPlan,
  type WeekOptions,
  type WeekResult,
  type WeekLot,
  type ProductionRoute,
} from "./week-model";
import { annualPlans, routeForOrder } from "./commitment";
import { simulatePeriod } from "./week-engine";
import { plannedOperations, type ScheduledOperation } from "./week-capacity";
import { bookingSteps, freezerOpening } from "./week-bookings";
import type { WeekStudy } from "./week-study";

export type PlanningInput = WeekStudy & {
  weeks: number;
  backlog: boolean;
  repeat?: boolean;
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
  const direct = simulatePeriod(site, [plan], trialOptions);
  const ops = plannedOperations(site, [plan], direct, direct, trialOptions);
  const film = ops.find(
    (op) => op.assetId === route.upper.film.id && op.orderId === "A01",
  );
  if (!film)
    throw Error(
      direct.issues[0] ??
        "Check the M2 and F2 route before starting this trial.",
    );
  return {
    site,
    plan: moveOperations(plan, ops, film, 2 * 1440, "order"),
    options: trialOptions,
  };
}

// Keep the order mix and the plant. In this experiment the due day is in
// the tape week. Each machine has a separate sequence of earliest starts.
// Do not carry pre-existing manual targets into this temporary schedule.
export function staggeredTrial(
  { site, plan, options }: WeekStudy,
  routes: ProductionRoute[],
): WeekStudy {
  const next = new Map<string, number>();
  const byId = new Map(routes.map((r) => [r.id, r]));
  const orders = plan.orders.map((order) => {
    const base = byId.get(order.routeId);
    if (!base || isSale(base)) return order;
    const route = routeForOrder(base, order);
    if (!route) throw Error("Check the web lengths for " + order.id + ".");
    const bookings = [];
    for (let batch = 1; batch <= order.batches; batch++) {
      for (const { step, assetId, recipe } of bookingSteps(
        order,
        route,
        batch,
      )) {
        if (step === "mix" || step.endsWith("-S")) continue;
        const week = step.startsWith("T") ? 2 : 1;
        const at = Math.max(
          next.get(assetId) ?? 0,
          week * WEEK + order.release,
        );
        bookings.push({ step, assetId, batch, at });
        next.set(
          assetId,
          at + Math.ceil(recipe.phases.reduce((n, p) => n + p.minutes, 0)),
        );
      }
    }
    return { ...order, bookings, due: 2 * WEEK + ((order.due - 1) % WEEK) + 1 };
  });
  return {
    site,
    plan: { ...plan, frozen: false, orders },
    options: {
      ...options,
      rollBuffers: true,
      dynamicLogistics: true,
      drivers: options.drivers ?? options.vehicles,
      slitterStops: options.slitterStops ?? 3,
      pickupHours: options.pickupHours ?? 24,
    },
  };
}

export type PlanningHorizon = Pick<
  PlanningInput,
  "weeks" | "backlog" | "repeat"
>;

// The schedule and both sides of Compare must use the same release calendar.
export function planningSeries({
  site,
  plan,
  weeks,
  backlog,
  repeat,
}: PlanningHorizon & Pick<WeekStudy, "site" | "plan">): WeekPlan[] {
  return weeks === 1
    ? [plan]
    : repeat
      ? Array.from({ length: weeks }, (_, i) =>
          i === 0 || i + 2 < weeks
            ? plan
            : { campaign: plan.campaign, orders: [] },
        )
      : backlog
        ? annualPlans(site, plan, weeks)
        : [
            plan,
            ...Array.from({ length: weeks - 1 }, () => ({
              campaign: plan.campaign,
              orders: [],
            })),
          ];
}

export function planningReport(input: PlanningInput) {
  const { site, plan, options, repeat } = input;
  const plans = planningSeries(input);
  const run = simulatePeriod(site, plans, options);
  const changed = plan.orders.some((o) => o.bookings?.length);
  const control = changed
    ? simulatePeriod(
        site,
        plans.map((p, i) => (i === 0 || repeat ? withoutTargets(p) : p)),
        options,
      )
    : run;
  const issues = [...new Set([...run.issues, ...control.issues])];
  const operations = issues.length
    ? []
    : plannedOperations(site, plans, control, run, options);
  return { plans, run, control, operations, issues };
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
      const capacity = options.freezerSlots ?? asset.capacity;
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
    if (l.status === "blocked" || l.status === "expired") add(l.id, l.reason);
  for (const e of run.events)
    if (e.kind === "wait" && e.label.startsWith("No space available"))
      add(e.lotId, e.label);
  return reasons;
}
