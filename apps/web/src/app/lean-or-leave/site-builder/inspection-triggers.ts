import { inspectionTrigger, testTriggers } from "./material-policy";
import type { Inspection, InspectionTrigger, Material, Site } from "./model";

export function inspectionEvents(site: Site, m: Material): InspectionTrigger[] {
  return m.inspection?.triggers ?? [inspectionTrigger(site, m)];
}

// Legacy plans without an event inherit the workflow they are attached to.
// A new explicit event set always takes precedence, even on an existing route.
export function testsAt(
  plan: Inspection | undefined,
  event: InspectionTrigger,
) {
  if (!plan) return false;
  return (
    plan.triggers?.includes(event) ??
    (plan.trigger
      ? plan.trigger === event
      : event === "production" || event === "receipt")
  );
}

export function productionTestEnabled(plan: Inspection | undefined) {
  return !plan || testsAt(plan, "production");
}

export function inspectionAgeDays(
  plan: Pick<Inspection, "shelfLifeDays" | "agePercent">,
) {
  if (!plan.shelfLifeDays || !plan.agePercent) return;
  return (plan.shelfLifeDays * plan.agePercent) / 100;
}

export function validTriggers(plan: Inspection) {
  const events = plan.triggers;
  if (
    events !== undefined &&
    (plan.trigger !== undefined ||
      !Array.isArray(events) ||
      !events.length ||
      events.some(
        (event) =>
          typeof event !== "string" || !Object.hasOwn(testTriggers, event),
      ) ||
      new Set(events).size !== events.length)
  )
    return false;
  if (
    plan.trigger !== undefined &&
    plan.trigger !== "receipt" &&
    plan.trigger !== "production"
  )
    return false;
  if (
    (events?.includes("receipt") ||
      plan.trigger === "receipt" ||
      (events && !events.includes("production"))) &&
    !["lot", "order"].includes(plan.frequency)
  )
    return false;
  if (!events?.includes("age"))
    return plan.shelfLifeDays === undefined && plan.agePercent === undefined;
  const { shelfLifeDays, agePercent } = plan;
  return (
    typeof shelfLifeDays === "number" &&
    shelfLifeDays > 0 &&
    shelfLifeDays <= 1_000_000 &&
    typeof agePercent === "number" &&
    agePercent > 0 &&
    agePercent <= 100
  );
}
