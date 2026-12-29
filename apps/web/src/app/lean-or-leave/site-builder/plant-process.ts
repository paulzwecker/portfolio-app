import { resolveResources, resourceSources } from "./resource-sources";
import { routeForOrder } from "./commitment";
import { runOrderId } from "./event-draws";
import { linkIssue } from "./inventory-runtime";
import { processIssues } from "./week-process";
import type { Site } from "./model";
import { scheduleRules } from "./planning-rules";
import { nominalSignoff } from "./nominal-mixer";
import { initialPeriod } from "./planning-session";
import { plannedPurchases } from "./procurement-plan";
import { rawPlanningSeries } from "./production-plan";
import { routesAvailable, type Scenario } from "./project-model";
import { bookingSteps } from "./week-bookings";
import { emptyPlan, planningRoutes, siteWeek } from "./week-defaults";
import { WEEK, MAX_BATCHES, orderProcesses } from "./week-model";

export function currentScenario(site: Site, saved?: Scenario) {
  const plan = saved?.plan ?? emptyPlan();
  return {
    plan,
    options: saved
      ? resolveResources(site, saved.options, plan.frozen)
      : siteWeek(site),
    period: saved?.period ?? initialPeriod(plan),
  };
}

// A view over the live plan. Never run the calendar here, and always reserve
// across the entire plant before narrowing the display to a product.
export function plantSchedule(
  site: Site,
  scenario: ReturnType<typeof currentScenario>,
) {
  const { plan, options, period } = scenario;
  const { routes } = planningRoutes(site);
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const issues = new Set<string>(
    resourceSources(site, options, plan.frozen).blocking,
  );
  if (plan.orders.length && !routesAvailable(site, scenario, routes))
    issues.add("Check the plan. A route or machine is no longer available.");
  const series = rawPlanningSeries({
    site,
    plan,
    options,
    weeks: period.weeks,
    repeat: period.demand === "repeat",
    backlog: period.demand === "pool",
  });
  const scheduled = scheduleRules(site, series, options);
  const purchases = plannedPurchases(site, scheduled.plans);
  const endByOrder = new Map<string, number>();
  if (site.planner) {
    for (const step of scheduled.estimates) {
      if (step.nominalEnd === undefined) continue;
      const key = step.week + "/" + step.orderId;
      endByOrder.set(key, Math.max(endByOrder.get(key) ?? 0, step.nominalEnd));
    }
  }
  for (const policy of site.inventory ?? []) {
    const issue = linkIssue(site, policy);
    if (issue) issues.add(issue);
  }
  for (const message of [
    ...scheduled.conflicts,
    ...purchases.issues,
    ...processIssues(site, plan),
  ])
    issues.add(message);
  const orders = scheduled.plans.flatMap((week, index) =>
    week.orders.map((order) => {
      const route = routesById.get(order.routeId);
      const assigned = route && routeForOrder(route, order);
      const offset = index * WEEK;
      const id =
        scheduled.plans.length > 1
          ? runOrderId(site, index, order.id)
          : order.id;
      const operations = new Set<string>();
      const machines = new Set<string>();
      if (
        assigned &&
        order.process?.stage !== "delivery" &&
        order.batches <= MAX_BATCHES
      ) {
        for (let batch = 1; batch <= order.batches; batch++) {
          for (const { step, assetId } of bookingSteps(
            order,
            assigned,
            batch,
          )) {
            operations.add(id + "-" + batch + "-" + step);
            machines.add(assetId);
          }
        }
      }
      const reservations = [...operations].flatMap(
        (op) => purchases.reservations.get(op) ?? [],
      );
      const lastStep = endByOrder.get(index + 1 + "/" + order.id);
      return {
        id,
        order,
        plannedEnd: lastStep === undefined ? undefined : lastStep + offset,
        mixerSlots: (order.bookings ?? [])
          .filter((b) => b.step === "mix")
          .map((b) => ({
            lotId: id + "-" + b.batch,
            assetId: b.assetId,
            at: offset + b.at,
            duration: b.duration,
            manual: !b.derived,
          })),
        editableOrder:
          index === 0 && plan.orders.some((o) => o.id === order.id),
        product: route?.upper.product,
        release: offset + order.release,
        due: offset + order.due,
        machines: [...machines],
        reservations,
        bindings: orderProcesses(order),
      };
    }),
  );
  return {
    orders,
    purchases,
    signoff: nominalSignoff(site),
    issues: [...issues],
    weeks: scheduled.plans.length,
  };
}

export function plantScope(
  data: ReturnType<typeof plantSchedule>,
  productId?: string,
) {
  const orders = productId
    ? data.orders.filter((o) => o.product?.id === productId)
    : data.orders;
  const materialIds = new Set<string>(),
    lotIds = new Set<string>();
  const bookings = new Set<string>(),
    machines = new Set<string>();
  let batches = 0,
    allocations = 0;
  for (const row of orders) {
    batches += row.order.batches;
    for (const machine of row.machines) machines.add(machine);
    for (const b of row.order.bookings ?? [])
      bookings.add(JSON.stringify([row.id, b.batch, b.step]));
    for (const r of row.reservations) {
      materialIds.add(r.materialId);
      lotIds.add(r.lotId);
      allocations++;
    }
  }
  const lots = productId
    ? data.purchases.lots.filter((l) => lotIds.has(l.id))
    : data.purchases.lots;
  return {
    orders,
    batches,
    allocations,
    materials: materialIds,
    machines,
    slots: bookings.size,
    lots,
    buy: lots.filter((l) => l.source === "purchase"),
    confirmed: lots.filter((l) => l.source === "confirmed"),
  };
}
