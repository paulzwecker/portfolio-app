import { bookingSteps } from "./week-bookings";
import { runOrderId } from "./event-draws";
import {
  planInventory,
  simulateInventory,
  type Requirement,
} from "./inventory-ledger";
import { scheduleRules } from "./planning-rules";
import { routeForOrder } from "./commitment";
import { deliveryLeadDays } from "./material-policy";
import type { Site } from "./model";
import { planningRoutes, weekPlan } from "./week-defaults";
import { WEEK, type WeekOptions, type WeekPlan } from "./week-model";

export function netRequirements(
  site: Site,
  needs: Omit<Requirement, "uses">[],
) {
  return planInventory(
    site,
    needs.map((row, i) => ({
      ...row,
      uses: [{ operation: "requirement-" + i, amount: row.quantity }],
    })),
  ).lines;
}

export function procurementPlan(
  site: Site,
  plan?: WeekPlan,
  options?: WeekOptions,
) {
  const active = plan ?? weekPlan(planningRoutes(site).routes);
  return plannedPurchases(site, scheduleRules(site, [active], options).plans);
}

// Inputs are required at the consuming operation, not at a customer's due
// date. The UI and the calendar share one netting pass for the entire horizon.
export function plannedPurchases(site: Site, plans: WeekPlan[]) {
  return purchases(site, plans);
}

export function simulatedPurchases(
  site: Site,
  plans: WeekPlan[],
  options: WeekOptions,
) {
  return purchases(site, plans, options);
}

function purchases(site: Site, plans: WeekPlan[], execution?: WeekOptions) {
  const routes = new Map(planningRoutes(site).routes.map((r) => [r.id, r]));
  const needs = new Map<string, Requirement>();
  const issues = new Set<string>();
  const inventoryIssues = new Set<string>();
  const catalogue = new Map(site.materials?.map((m) => [m.id, m]));
  let orders = 0;
  const key = (time: number, id: string) => JSON.stringify([time, id]);
  for (const [index, plan] of plans.entries()) {
    const offset = index * WEEK;
    for (const order of plan.orders) {
      if (order.process?.stage === "delivery") continue;
      orders++;
      const base = routes.get(order.routeId);
      const route = base && routeForOrder(base, order);
      if (!route) {
        issues.add(order.id + " · Check route and lengths");
        continue;
      }
      const bookings = new Map(
        order.bookings?.map((b) => [b.batch + ":" + b.step, b.at]),
      );
      for (let batch = 1; batch <= order.batches; batch++) {
        const lot =
          (plans.length > 1 ? runOrderId(site, index, order.id) : order.id) +
          "-" +
          batch;
        let tapeAt = order.release;
        for (const { step, recipe } of bookingSteps(order, route, batch)) {
          const booked = bookings.get(batch + ":" + step);
          // A pull slitter has no booked start. Stage its consumables with the tape.
          const at = Math.max(
            order.release,
            booked ?? (step.endsWith("-S") ? tapeAt : order.release),
          );
          if (step.startsWith("T") && !step.endsWith("-S")) tapeAt = at;
          const need = offset + at;
          for (const row of recipe.inputs) {
            const material = row.materialId && catalogue.get(row.materialId);
            if (
              !material ||
              row.unit.trim().toLowerCase() !==
                material.unit.trim().toLowerCase()
            ) {
              const problem = row.name + " · Check material and unit";
              issues.add(problem);
              if (site.inventory?.some((p) => p.materialId === row.materialId))
                inventoryIssues.add(problem);
              continue;
            }
            if (deliveryLeadDays(site, material) === undefined) continue;
            const id = key(need, material.id);
            const demand = needs.get(id) ?? {
              material,
              quantity: 0,
              need,
              uses: [],
            };
            demand.quantity += row.amount;
            demand.uses.push({
              operation: lot + "-" + step,
              amount: row.amount,
            });
            needs.set(id, demand);
          }
        }
      }
    }
  }
  return {
    ...(execution
      ? simulateInventory(site, [...needs.values()], execution)
      : planInventory(site, [...needs.values()])),
    issues: [...issues],
    inventoryIssues: [...inventoryIssues],
    orders,
  };
}
