import type { Material, Recipe } from "./model";
import { fillingPlan, isFillingPhase } from "./resin-filling";
import { qty } from "./packaging";
import { scrapKg } from "./web-scrap";

export function phaseTime(recipe: Recipe, p: Recipe["phases"][number]) {
  return recipe.filling && isFillingPhase(p)
    ? "timed by pack"
    : p.minutes + " min";
}

// Show the configured time bases separately from the result. A review must
// distinguish following the material default from pinning its current pack.
export function fillingAction(recipe: Recipe, material?: Material) {
  const f = recipe.filling;
  if (!f) return;
  const kg =
    recipe.inputs.reduce((sum, i) => sum + i.amount, 0) - scrapKg(recipe);
  const plan = material && fillingPlan(recipe, material, kg);
  return [
    "Filling · " + (f.container ?? "Material default"),
    f.minutesPerContainer + " min per container",
    f.minutesPerSlot + " min per slot",
    plan &&
      [
        (!f.container ? plan.container + " · " : "") +
          "up to " +
          qty(plan.quantity) +
          " kg each",
        plan.perSlot + " per slot",
        plan.containers +
          (plan.containers === 1 ? " container on " : " containers on ") +
          plan.slots +
          (plan.slots === 1 ? " slot" : " slots"),
        "last " + qty(plan.lastKg) + " kg",
        plan.minutes + " min filling",
        plan.cleanMinutes &&
          plan.cleanMinutes + " min cleaning after final pickup",
      ]
        .filter(Boolean)
        .join(" · "),
  ]
    .filter(Boolean)
    .join(" · ");
}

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
