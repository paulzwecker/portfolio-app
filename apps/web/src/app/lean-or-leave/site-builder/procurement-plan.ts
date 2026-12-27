import { planInventory, type Requirement } from "./inventory-ledger";
import { plannedPurchases } from "./material-needs";
import type { Site } from "./model";
import { scheduleRules } from "./planning-rules";
import { planningRoutes, weekPlan } from "./week-defaults";
import type { WeekOptions, WeekPlan } from "./week-model";

export { plannedPurchases, simulatedPurchases } from "./material-needs";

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
