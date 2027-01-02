import { isRoutineCleaning, type Recipe } from "./model";

// An addition refers to the BOM row, never to a display label or an array
// position. A check may withhold part of that same weighed portion for a
// corrective dose. No material can be created by repeating a phase.
export function mixingIssue(
  recipe: Pick<Recipe, "inputs" | "phases">,
  mixer = true,
): string | undefined {
  const charged = new Set<string>();
  const checked = new Set<string>();
  for (const phase of recipe.phases) {
    const { charge, check } = phase;
    if (charge === undefined && check === undefined) continue;
    if (!mixer) return "Only mixer recipes can charge or check ingredients.";
    if (charge !== undefined && check !== undefined)
      return "Use separate phases for charging and checking.";
    if (
      isRoutineCleaning(phase) ||
      (phase.attendance !== "manual" && phase.attendance !== "continuous") ||
      (phase.people !== undefined &&
        (!Number.isInteger(phase.people) ||
          phase.people < 1 ||
          phase.people > 30))
    )
      return "Assign a staffed manual or continuous phase to each addition and check.";
    const id = charge ?? check?.materialId;
    if (typeof id !== "string" || !id.trim() || charge === null)
      return "Select an ingredient from the recipe.";
    const rows = recipe.inputs.filter((item) => item.materialId === id);
    if (
      rows.length !== 1 ||
      !Number.isFinite(rows[0].amount) ||
      rows[0].amount <= 0
    )
      return "Use one recipe input per charged ingredient.";
    if (charge !== undefined) {
      if (charged.has(id)) return "Charge each ingredient only once.";
      charged.add(id);
      continue;
    }
    if (!charged.has(id))
      return "Charge the ingredient before its quantity check.";
    if (checked.has(id)) return "Use one quantity check per addition.";
    if (
      !check ||
      !Number.isFinite(check.shortfall) ||
      check.shortfall < 0 ||
      check.shortfall >= rows[0].amount
    )
      return "Set a shortfall from zero to less than the recipe quantity.";
    if (
      !Number.isInteger(check.topUpMinutes) ||
      check.topUpMinutes < 1 ||
      check.topUpMinutes > 10080
    )
      return "Set a whole top-up duration from 1 to 10080 minutes.";
    checked.add(id);
  }
}

// A deliberately resized batch preserves the fraction left for correction.
// An ordinary edit of the BOM or a reorder does not change scenario values.
export function rescaleChecks(
  before: Recipe["inputs"],
  after: Recipe["inputs"],
  phases: Recipe["phases"],
): Recipe["phases"] {
  return phases.map((p) => {
    const check = p.check;
    if (!check) return { ...p };
    const prior = before.find((i) => i.materialId === check.materialId);
    const next = after.find((i) => i.materialId === check.materialId);
    const shortfall =
      prior && next && prior.amount > 0
        ? (check.shortfall * next.amount) / prior.amount
        : check.shortfall;
    return { ...p, check: { ...check, shortfall } };
  });
}
