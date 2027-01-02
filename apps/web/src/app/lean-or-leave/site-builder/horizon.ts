import { mixSavings } from "./before-mix";
import { purchaseSummary } from "./purchase-summary";
import { materialChangeSummary } from "./material-change-summary";
import { tapeOutput } from "./week-isolation";
import { poolRule } from "./pool-inspections";
import { repeatedPlan } from "./repeated-plan";
import {
  customerSeries,
  releaseBacklog,
  type PlanningHorizon,
} from "./production-plan";
import { bookingIssues, pruneBookings } from "./week-bookings";
import { planningRoutes } from "./week-defaults";
import { simulatePeriod } from "./week-engine";
import { SAT22, SUN22 } from "./week-calendar";
import { WEEK, type ProductionRoute, type WeekResult } from "./week-model";
import { weekRoutes } from "./week-routes";
import type { WeekStudy } from "./week-study";

export type HorizonInput = { baseline: WeekStudy; variant: WeekStudy };
export type HorizonResult = ReturnType<typeof compareHorizon>;
export type HorizonMetrics = ReturnType<typeof summarizeHorizon>;
export type HorizonRequest = { input: HorizonInput; period: PlanningHorizon };
export type HorizonMessage =
  { comparing: true } | { error: string } | { result: HorizonResult };

const ratio = (x: number, y: number) => (y > 0 ? (100 * x) / y : undefined);

// Express mixed gauges and products as nominal machine minutes before
// aggregation. An untested roll at cutoff is pending, never inferred scrap.
export function summarizeHorizon(
  { site, options }: WeekStudy,
  run: WeekResult,
  weeks: number,
) {
  const slitters = new Map(
    site.assets
      .filter((a) => a.kind === "slitter")
      .map((a) => [a.id, a.capacity]),
  );
  const widths = new Map(
    weekRoutes(site).routes.map((r) => [
      r.id,
      r.tapeRecipe.web?.widthM ?? options.width,
    ]),
  );
  const scheduled =
    slitters.size * weeks * (WEEK - (options.production24 ? 0 : SUN22 - SAT22));
  const worked = run.events.reduce(
    (sum, e) =>
      e.kind === "work" && e.stopIndex === undefined && slitters.has(e.assetId)
        ? sum + e.end - e.start
        : sum,
    0,
  );
  let cut = 0,
    released = 0,
    pending = 0;
  let valid = scheduled > 0;
  const buckets = Array<number>(weeks === 1 ? 7 : weeks).fill(0);
  const step = weeks === 1 ? 1440 : WEEK;
  for (const lot of run.lots) {
    const width = widths.get(lot.routeId);
    for (const item of lot.items) {
      if (item.kind !== "slit") continue;
      const speed = slitters.get(item.assetId);
      if (!speed || !width) valid = false;
      const ideal = speed && width ? item.area / (speed * width) : 0;
      cut += ideal;
      if (item.release !== undefined) {
        released += ideal;
        // Exact cutoff completions belong to the shift that just ended.
        const index = Math.max(0, Math.ceil(item.release / step) - 1);
        buckets[index] += item.area;
      } else if (lot.status === "open" && item.removedAt === undefined)
        pending += ideal;
    }
  }
  valid =
    valid &&
    worked <= scheduled &&
    cut <= worked + 1e-6 &&
    Number.isFinite(cut);
  const { shifts, maintenance, kanban } = run;
  const support = run.support;
  const names = new Map(site.materials?.map((m) => [m.id, m.name]));
  return {
    area: run.area,
    ...tapeOutput(run.lots),
    coldHolds: run.events.filter((e) => e.machineHold).length,
    sale: run.saleKg,
    deliveries: run.onTime,
    dueOrders: run.dueOrders,
    dueOnTime: run.dueOnTime,
    dueRate: ratio(run.dueOnTime, run.dueOrders),
    orders: run.totalOrders,
    otif: ratio(run.onTime, run.totalOrders),
    setupHours: run.setup / 60,
    staffWaitMinutes: run.events.reduce(
      (sum, e) => (e.kind === "staff" ? sum + e.end - e.start : sum),
      0,
    ),
    shifts: shifts && {
      mode: shifts.mode,
      taken: shifts.taken,
      required: shifts.required,
      breakMinutes: shifts.breakMinutes,
      walkMinutes: shifts.walkMinutes,
      handoverMinutes: shifts.handoverMinutes,
      reliefs: shifts.reliefs,
      conflicts: shifts.conflicts,
    },
    // Keep comparisons and files independent of per-order logs. Absence of
    // an enabled policy must remain distinguishable from a measured zero.
    equipment: {
      ...(maintenance && {
        maintenanceOrders: maintenance.orders.length,
        maintenanceCompleted: maintenance.completed,
        maintenanceMinutes: maintenance.serviceMinutes,
        maintenanceWaitMinutes: maintenance.waitingMinutes,
        maintenanceBlockedMinutes: maintenance.blockedMinutes,
      }),
      ...(kanban && {
        kanbanSignals: kanban.signals,
        kanbanTrips: kanban.trips,
        kanbanDeliveries: kanban.deliveries,
        kanbanStockouts: kanban.stockouts,
        kanbanWaitMinutes: kanban.waitMinutes,
        kanbanIssues: kanban.locations.filter((l) => l.issue).length,
      }),
    },
    mixSavings: mixSavings(run.lots),
    purchases: purchaseSummary(run.purchases),
    materialChanges:
      run.materialPlan && materialChangeSummary(run.materialPlan.changes),
    paperChanges: run.paperChanges,
    remainders: (run.remainders ?? []).map((r) => ({
      ...r,
      key: JSON.stringify([r.materialId, r.unit]),
      name: names.get(r.materialId) ?? r.materialId,
    })),
    open: run.lots.filter((l) => l.status === "open").length,
    loss: run.lots.filter((l) => l.status === "expired").length,
    blocked: run.lots.filter((l) => l.status === "blocked").length,
    rework: support?.enabled ? support.reworkCompleted : undefined,
    scheduled,
    worked,
    availability: ratio(worked, scheduled),
    performance: valid ? ratio(cut, worked) : undefined,
    quality: valid ? ratio(released, cut) : undefined,
    oee: valid ? ratio(released, scheduled) : undefined,
    upper: valid ? ratio(released + pending, scheduled) : undefined,
    buckets,
    issues: run.issues.slice(0, 3),
  };
}

export function comparisonOrders({ baseline, variant }: HorizonInput) {
  // Freeze quantities, routes and due dates from the baseline. A modeled
  // check or a planned start on the same order is a scenario change.
  const current = new Map(variant.plan.orders.map((o) => [o.id, o]));
  let routes: ProductionRoute[] | undefined;
  const invalidBookings: string[] = [];
  const orders = baseline.plan.orders.map((order) => {
    const alt = current.get(order.id);
    if (!alt || alt.routeId !== order.routeId) return order;
    // A staffed planner can reorder the same demand. Historical comparisons
    // without planning keep the baseline priority as well as the quantities.
    const priority = variant.site.planner ? alt.priority : order.priority;
    const resize =
      alt.bookings !== undefined &&
      (alt.batches !== order.batches ||
        alt.target !== order.target ||
        alt.filmM !== order.filmM ||
        alt.tapeM !== order.tapeM);
    if (
      !resize &&
      priority === order.priority &&
      alt.bookings === order.bookings &&
      alt.process === order.process &&
      alt.resinReview === order.resinReview &&
      alt.resinSupply === order.resinSupply &&
      alt.filmTrial === order.filmTrial &&
      alt.filmRolls === order.filmRolls &&
      alt.filmCampaign === order.filmCampaign &&
      alt.filmReuse === order.filmReuse &&
      alt.additionalProcesses === order.additionalProcesses
    )
      return order;
    const projected = {
      ...order,
      priority,
      bookings: alt.bookings,
      process: alt.process,
      resinReview: alt.resinReview,
      resinSupply: alt.resinSupply,
      filmTrial: alt.filmTrial,
      filmRolls: alt.filmRolls,
      filmCampaign: alt.filmCampaign,
      filmReuse: alt.filmReuse,
      additionalProcesses: alt.additionalProcesses,
    };
    if (!resize) return projected;
    // Validate against the original demand before dropping starts for batches
    // or rolls outside the pinned order. A stale assignment must stay visible.
    routes ??= planningRoutes(variant.site).routes;
    const route = routes.find((r) => r.id === alt.routeId);
    const issues = bookingIssues(alt, route);
    if (issues.length) {
      invalidBookings.push(...issues);
      return projected;
    }
    return pruneBookings(projected, route);
  });
  return { orders, invalidBookings };
}

// Draw demand once from the starting qualifications, order book and seed.
// Repeated weeks use the same edited bookings as week 1, unlike new backlog jobs.
export function projectHorizon(input: HorizonInput, horizon: PlanningHorizon) {
  const { baseline, variant } = input;
  const { weeks } = horizon;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52)
    throw Error("Choose a period between one and 52 weeks.");
  const demand = customerSeries({ ...baseline, ...horizon });
  const backlog = horizon.backlog && !horizon.repeat;
  const baselineIds = new Map<string, string>();
  const plans = backlog
    ? releaseBacklog(baseline.site, demand, baselineIds)
    : demand;
  if (plans.length !== weeks)
    throw Error("The order backlog does not cover this period.");
  const { orders, invalidBookings } = comparisonOrders(input);
  // The lock controls planner reviews and whether capacity follows People.
  // Never reuse locked inputs for a variant that needs to check live resources.
  const frozen =
    variant.site.planner ||
    variant.options.plantFleet ||
    variant.options.plantStations
      ? variant.plan.frozen
      : baseline.plan.frozen;
  const identical =
    !invalidBookings.length &&
    !!frozen === !!baseline.plan.frozen &&
    JSON.stringify(orders) === JSON.stringify(baseline.plan.orders) &&
    JSON.stringify(baseline.site) === JSON.stringify(variant.site) &&
    JSON.stringify(baseline.options) === JSON.stringify(variant.options) &&
    JSON.stringify(baseline.plan.rules) ===
      JSON.stringify(variant.plan.rules) &&
    baseline.plan.campaign === variant.plan.campaign &&
    JSON.stringify(baseline.plan.campaigns) ===
      JSON.stringify(variant.plan.campaigns);
  if (identical)
    return {
      plans,
      adjusted: plans,
      invalidBookings,
      baselineIds,
      variantIds: baselineIds,
    };
  const first = {
    ...baseline.plan,
    frozen,
    orders,
    rules: variant.plan.rules,
    campaign: variant.plan.campaign,
    campaigns: variant.plan.campaigns,
  };
  if (horizon.poolCheck) {
    const source = poolRule(baseline, horizon.poolCheck);
    const target = poolRule(
      { site: variant.site, plan: first },
      horizon.poolCheck,
    );
    if (
      JSON.stringify(source.binding) !== JSON.stringify(target.binding) ||
      demand
        .slice(1)
        .some((p) =>
          p.orders.some(
            (o) =>
              source.routes.has(o.routeId) !== target.routes.has(o.routeId),
          ),
        )
    )
      throw Error("Select the same eligible receiving check on both sides.");
  }
  const proposed = demand.map((plan, i) =>
    i === 0
      ? first
      : horizon.repeat && plan.orders.length
        ? repeatedPlan(first, i)
        : { ...plan, campaign: first.campaign, campaigns: first.campaigns },
  );
  const variantIds = new Map<string, string>();
  const adjusted = backlog
    ? releaseBacklog(variant.site, proposed, variantIds)
    : proposed;
  return { plans, adjusted, invalidBookings, baselineIds, variantIds };
}

export function compareHorizon(
  input: HorizonInput,
  period: 1 | 52 | PlanningHorizon,
  comparing?: () => void,
) {
  const { baseline, variant } = input;
  const horizon =
    typeof period === "number" ? { weeks: period, backlog: true } : period;
  const { weeks } = horizon;
  const { plans, adjusted, invalidBookings } = projectHorizon(input, horizon);
  const baselineRun = simulatePeriod(baseline.site, plans, baseline.options);
  const a = summarizeHorizon(baseline, baselineRun, weeks);
  if (adjusted === plans) return { a, b: a, weeks };
  comparing?.();
  const variantRun = simulatePeriod(variant.site, adjusted, variant.options);
  const b = summarizeHorizon(variant, variantRun, weeks);
  if (invalidBookings.length)
    b.issues = [...new Set([...invalidBookings, ...b.issues])].slice(0, 3);
  return { a, b, weeks };
}
