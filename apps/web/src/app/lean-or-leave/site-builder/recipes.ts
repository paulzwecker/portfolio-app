import { fillingIssue, fillingMaterial } from "./resin-filling";
import { mixingIssue, rescaleChecks } from "./mixing-program";
import {
  isProductionPhase,
  validAttendance,
  recipeUses,
  type Asset,
  type Recipe,
  type Site,
  type Step,
} from "./model";
import { validBom } from "./bom";
import { scrapIssue } from "./recipe-scrap";
import { validPackaging } from "./packaging";
import { mixerProjection } from "./process-helpers";

import { storedRecipe, timedRecipe, webLength } from "./recipe-scaling";
export { storedRecipe, timedRecipe, webLength };

export function recipeFor(asset: Asset, productId: string, stepId: string) {
  const recipe = storedRecipe(asset, productId, stepId);
  return recipe?.speedMPerMinute ? timedRecipe(recipe) : recipe;
}

// Create a snapshot. Later changes to batch size or the process template must
// not silently change a deliberately configured machine recipe.
export function copyRecipe(
  asset: Asset,
  productId: string,
  step: Step,
): Recipe {
  const projection = mixerProjection(step, [asset])?.mixers[0];
  const inputs = step.inputs.map((item, i) => ({
    ...item,
    amount: projection?.amounts[i] ?? item.amount,
  }));
  return {
    productId,
    stepId: step.id,
    name: step.name + " · " + asset.name,
    inputs,
    phases: rescaleChecks(step.inputs, inputs, step.phases),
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
        (p: Recipe["phases"][number]) =>
          label(p?.name) &&
          positive(p.minutes) &&
          validAttendance(p.attendance, p.people),
      ) ||
      mixingIssue(recipe, asset.kind === "mixer")
    )
      return false;
    if (
      recipe.speedMPerMinute !== undefined &&
      (!["film", "tape", "slitter", "rewinder"].includes(asset.kind) ||
        !positive(recipe.speedMPerMinute) ||
        recipe.phases.filter(isProductionPhase).length !== 1 ||
        !positive(webLength(recipe)) ||
        !positive(webLength(recipe)! / recipe.speedMPerMinute))
    )
      return false;
    if (
      (recipe.web !== undefined && site.recipeVersion !== 6) ||
      scrapIssue(recipe, asset.kind) ||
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
    if (
      recipe.filling !== undefined &&
      fillingIssue(recipe, fillingMaterial(site, asset, recipe))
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
