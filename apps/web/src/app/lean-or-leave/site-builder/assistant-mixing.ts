import type { Recipe } from "./model";

// Resolve a phase against its own recipe. Never display internal IDs or
// serialize the full phase, since imported projects can contain private notes.
export function phaseAction(recipe: Recipe, phase: Recipe["phases"][number]) {
  const { charge, check } = phase;
  const id = charge ?? check?.materialId;
  if (!id) return;
  const input = recipe.inputs.find((row) => row.materialId === id);
  if (!input) return "Missing ingredient";
  if (!check) return "Charge " + input.name;
  return [
    "Check " + input.name,
    check.shortfall + " " + input.unit + " shortfall",
    check.topUpMinutes + " min top-up if short",
    check.shortfall > 0 && phase.minutes + " min recheck",
  ]
    .filter(Boolean)
    .join(" · ");
}
