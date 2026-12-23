import {
  recipeUses,
  type Asset,
  type Recipe,
  type Site,
  type Step,
} from "./model";
import { validBom } from "./bom";
import { validPackaging } from "./packaging";
import { mixerProjection } from "./process-helpers";

export function storedRecipe(asset: Asset, productId: string, stepId: string) {
  return asset.recipes?.find((r) =>
    recipeUses(r).some((u) => u.productId === productId && u.stepId === stepId),
  );
}
export function recipeFor(asset: Asset, productId: string, stepId: string) {
  const recipe = storedRecipe(asset, productId, stepId);
  return recipe?.speedMPerMinute ? timedRecipe(recipe) : recipe;
}

// Roll recipes use the web length once, including when both films feed a tape.
// All handling and cleaning phases remain independent of nominal web speed.
export function webLength(recipe: Recipe) {
  if (recipe.web) return recipe.web.lengthM * recipe.web.rolls;
  return recipe.inputs.find((i) => i.unit.trim().toLowerCase() === "m")?.amount;
}

export function timedRecipe(recipe: Recipe): Recipe {
  const length = webLength(recipe);
  const rate = recipe.speedMPerMinute;
  if (!rate || !length) return recipe;
  return {
    ...recipe,
    phases: recipe.phases.map((p) =>
      p.name === "Production" ? { ...p, minutes: length / rate } : p,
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
      (recipe.bottomPaperId !== undefined &&
        (asset.kind !== "film" ||
          !site.materials?.some(
            (m) =>
              m.id === recipe.bottomPaperId &&
              m.unit.trim().toLowerCase() === "m",
          ))) ||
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
          (p: Recipe["phases"][number]) => p.name === "Production",
        ).length !== 1 ||
        !positive(webLength(recipe)) ||
        !positive(webLength(recipe)! / recipe.speedMPerMinute))
    )
      return false;
    if (
      (recipe.web !== undefined && site.recipeVersion !== 6) ||
      !validBom(recipe, asset)
    )
      return false;
    if (
      recipe.alsoFor !== undefined &&
      (site.recipeVersion !== 6 ||
        !Array.isArray(recipe.alsoFor) ||
        !recipe.alsoFor.every(
          (u: unknown) =>
            !!u &&
            typeof u === "object" &&
            "productId" in u &&
            "stepId" in u &&
            label(u.productId) &&
            label(u.stepId),
        ))
    )
      return false;
    for (const use of recipeUses(recipe)) {
      const product = site.products.find((p) => p.id === use.productId);
      const step = product?.steps.find((s) => s.id === use.stepId);
      if (
        !step ||
        asset.kind !== step.kind ||
        !step.machines.includes(asset.id)
      )
        return false;
      const key = JSON.stringify([use.productId, use.stepId]);
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  return true;
}
