import { byAmount, validInspection, inspectionFrequency } from "./sample-plan";
import type { Inspection, Material } from "./model";

const textFields = {
  testMethod: "method",
  sampleUnit: "unit",
  testIntervalUnit: "intervalUnit",
} as const;
const quantityFields = {
  sampleQuantity: "quantity",
  samplePeople: "people",
  samplingMinutes: "sampling",
  labMinutes: "measurement",
  shelfLifeDays: "shelfLifeDays",
  agePercent: "agePercent",
  testInterval: "interval",
} as const;
const fields = {
  ...textFields,
  ...quantityFields,
  testFrequency: "frequency",
} as const;
export function testFields(plan: Inspection) {
  const values: Record<string, string> = {};
  for (const [key, property] of Object.entries(fields))
    if (plan[property] !== undefined) values[key] = String(plan[property]);
  values.testTriggers = plan.triggers?.join(",") ?? plan.trigger ?? "";
  return values;
}

export function editInspection(item: Material, values: Map<string, string>) {
  if (values.has("testRemove")) {
    if (!item.inspection)
      throw Error("This material has no test plan to remove.");
    delete item.inspection;
    return;
  }
  if (!["testTriggers", ...Object.keys(fields)].some((k) => values.has(k)))
    return;
  if (!item.inspection && !values.has("testTriggers"))
    throw Error("Choose at least one test trigger.");
  const plan: Partial<Inspection> = { ...item.inspection };
  if (values.has("testTriggers")) {
    plan.triggers = values
      .get("testTriggers")!
      .split(",")
      .map((key) => key.trim()) as Inspection["triggers"];
    delete plan.trigger;
    if (!plan.triggers?.includes("age")) {
      delete plan.shelfLifeDays;
      delete plan.agePercent;
    }
  }
  for (const [key, property] of Object.entries(textFields))
    if (values.has(key)) plan[property] = values.get(key)!;
  for (const [key, property] of Object.entries(quantityFields))
    if (values.has(key))
      plan[property] = Number(values.get(key)!.replace(",", "."));
  if (values.has("testFrequency")) {
    plan.frequency = values.get("testFrequency") as Inspection["frequency"];
    if (!byAmount(plan.frequency)) {
      delete plan.interval;
      delete plan.intervalUnit;
      if (values.has("testInterval") || values.has("testIntervalUnit"))
        throw Error("Only quantity-based tests need an interval.");
    }
  }
  if (!validInspection(plan as Inspection))
    throw Error(
      "Review the test method, triggers, sample quantity and unit, frequency, crew, sampling and lab minutes in Materials.",
    );
  item.inspection = plan as Inspection;
}

export function inspectionSummary(plan: Inspection) {
  return [
    plan.method,
    (plan.triggers?.join(",") ?? plan.trigger ?? "inherited") +
      (plan.agePercent
        ? " at " + plan.agePercent + "% of " + plan.shelfLifeDays + " days"
        : ""),
    inspectionFrequency(plan),
    plan.quantity + " " + plan.unit,
    plan.people + " sampling · " + plan.sampling + " min",
    "Lab " + plan.measurement + " min",
  ].join(" · ");
}
