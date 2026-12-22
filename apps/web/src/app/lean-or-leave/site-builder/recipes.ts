import type { Asset, Recipe, Site, Step } from "./model";
import { validPackaging } from "./packaging";
import { mixerProjection } from "./process-helpers";

export function recipeFor(asset: Asset, productId: string, stepId: string) {
  const recipe = asset.recipes?.find(
    (r) => r.productId === productId && r.stepId === stepId,
  );
  return recipe?.speedMPerMinute ? timedRecipe(recipe) : recipe;
}

// Roll recipes use the web length once, including when both films feed a tape.
// All handling and cleaning phases remain independent of nominal web speed.
export function webLength(recipe: Recipe) {
  return recipe.inputs.find((i) => i.unit.trim().toLowerCase() === "m")?.amount;
}

export function timedRecipe(recipe: Recipe): Recipe {
  const length = webLength(recipe);
  const rate = recipe.speedMPerMinute;
  if (!rate || !length) return recipe;
  return {
    ...recipe,
    phases: recipe.phases.map((p) =>
      p.name === "Produktion" ? { ...p, minutes: length / rate } : p,
    ),
  };
}

// Create a snapshot. Later changes to batch size or the process template must
// not silently change a deliberately configured machine recipe.
export function copyRecipe(
  asset: Asset,
  productId: string,
  step: Step,
): Recipe {
  const projection = mixerProjection(step, [asset])?.mixers[0];
  return {
    productId,
    stepId: step.id,
    name: step.name + " · " + asset.name,
    inputs: step.inputs.map((item, i) => ({
      ...item,
      amount: projection?.amounts[i] ?? item.amount,
    })),
    phases: step.phases.map((phase) => ({ ...phase })),
  };
}

function label(v: unknown) {
  return typeof v === "string" && v.trim().length > 0;
}

function positive(v: unknown) {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

export function validRecipes(
  value: unknown,
  asset: Asset,
  site: Site,
): value is Recipe[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const recipe of value) {
    if (
      !label(recipe?.name) ||
      !label(recipe.productId) ||
      !label(recipe.stepId) ||
      (recipe.packaging !== undefined &&
        (asset.kind !== "mixer" || !validPackaging(recipe.packaging))) ||
      !Array.isArray(recipe.inputs) ||
      !recipe.inputs.every(
        (i: Recipe["inputs"][number]) =>
          label(i?.name) && positive(i.amount) && label(i.unit),
      ) ||
      !Array.isArray(recipe.phases) ||
      !recipe.phases.every(
        (p: Recipe["phases"][number]) => label(p?.name) && positive(p.minutes),
      )
    )
      return false;
    if (
      recipe.speedMPerMinute !== undefined &&
      (!["film", "tape", "slitter", "rewinder"].includes(asset.kind) ||
        !positive(recipe.speedMPerMinute) ||
        recipe.phases.filter(
          (p: Recipe["phases"][number]) => p.name === "Produktion",
        ).length !== 1 ||
        !positive(webLength(recipe)) ||
        !positive(webLength(recipe)! / recipe.speedMPerMinute))
    )
      return false;
    const product = site.products.find((p) => p.id === recipe.productId);
    const step = product?.steps.find((s) => s.id === recipe.stepId);
    if (!step || asset.kind !== step.kind || !step.machines.includes(asset.id))
      return false;
    const key = JSON.stringify([recipe.productId, recipe.stepId]);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}
