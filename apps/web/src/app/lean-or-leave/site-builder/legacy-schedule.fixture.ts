// Archived V17.2 behaviour, only for the existing deterministic regression suite.
import { WEEK, isSale, type ProductionRoute } from "./week-model";
import { routeForOrder } from "./commitment";
import { bookingSteps } from "./week-bookings";
import type { WeekStudy } from "./week-study";

// Pre-engine-14 archives of the example plant knew a single pack per
// resin. Keep today's sample variants out of these historical fixtures.
export function useLegacyResinPacks(site: WeekStudy["site"]) {
  for (const material of site.materials ?? []) {
    if (/^h[1-4]$/.test(material.id)) delete material.packVariants;
  }
}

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
