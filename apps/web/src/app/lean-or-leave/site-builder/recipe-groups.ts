import {
  bindRecipe,
  recipeUses,
  type Asset,
  type Product,
  type Recipe,
  type RecipeUse,
  type Site,
  type Step,
} from "./model";
import { specification } from "./recipe-upgrade";
import { storedRecipe } from "./recipes";

type Consumer = { product: Product; step: Step };
export type RecipeGroup = Consumer & {
  key: string;
  name: string;
  uses: Consumer[];
  recipe?: Recipe;
};
export function recipeUseKey(u: RecipeUse) {
  return JSON.stringify([u.productId, u.stepId]);
}
export function asUse({ product, step }: Consumer) {
  return { productId: product.id, stepId: step.id };
}

export function outputLabel(site: Site, step: Step) {
  const key = specification(step);
  if (key && key !== step.outputMaterialId) return "Film " + key.toUpperCase();
  return site.materials?.find((m) => m.id === key)?.name ?? step.name;
}

// Qualification belongs to the stage output. A route may still be disabled
// individually under Processes, including its transport permissions.
export function qualificationGroups(site: Site, machine: Asset) {
  const groups = new Map<string, Consumer[]>();
  for (const product of site.products)
    for (const step of product.steps) {
      if (step.kind !== machine.kind) continue;
      const key =
        specification(step) ??
        recipeUseKey({ productId: product.id, stepId: step.id });
      const rows = groups.get(key) ?? [];
      rows.push({ product, step });
      groups.set(key, rows);
    }
  return [...groups.values()];
}

export function recipeGroups(site: Site, asset: Asset) {
  const choices = new Map<string, RecipeGroup>();
  for (const product of site.products)
    for (const step of product.steps) {
      if (!step.machines.includes(asset.id)) continue;
      const recipe = storedRecipe(asset, product.id, step.id);
      const use = { productId: product.id, stepId: step.id };
      const key = recipeUseKey(recipe ?? use);
      // Unassigned, identical templates can become one recipe in one click.
      const spec = site.recipeVersion === 6 && specification(step);
      const group =
        !recipe && spec
          ? JSON.stringify([spec, step.inputs, step.phases])
          : key;
      if (!choices.has(group))
        choices.set(group, {
          key,
          product,
          step,
          recipe,
          uses: [],
          name: spec
            ? outputLabel(site, step)
            : product.name + " · " + step.name,
        });
      choices.get(group)!.uses.push({ product, step });
    }
  return [...choices.values()].map((row, _, all) => {
    if (!all.some((other) => other !== row && other.name === row.name))
      return row;
    const suffix = !row.recipe
      ? "Base recipe"
      : row.product.name === row.step.name
        ? row.product.name
        : row.product.name + " · " + row.step.name;
    return { ...row, name: row.name + " · " + suffix };
  });
}

export function separateRecipe(
  recipes: Recipe[],
  recipe: Recipe,
  use: RecipeUse,
  name: string,
) {
  const others = recipeUses(recipe).filter(
    (u) => recipeUseKey(u) !== recipeUseKey(use),
  );
  if (!others.length || others.length === recipeUses(recipe).length)
    return recipes;
  const split = { ...recipe, ...use, name, alsoFor: undefined };
  return recipes.flatMap((r) =>
    r === recipe ? [bindRecipe(r, others), split] : [r],
  );
}

// Connecting an unassigned template is explicit. Otherwise the user could
// unknowingly change a batch, cycle time or packaging during a V5 import.
export function compatibleRecipes(
  site: Site,
  machine: Asset,
  group: RecipeGroup,
) {
  const spec = specification(group.step);
  if (!spec || group.recipe) return [];
  return (machine.recipes ?? []).filter((r) => {
    const step = site.products
      .find((p) => p.id === r.productId)
      ?.steps.find((s) => s.id === r.stepId);
    return step && specification(step) === spec;
  });
}
export function attachRecipe(
  recipes: Recipe[],
  recipe: Recipe,
  group: RecipeGroup,
) {
  return recipes.map((r) =>
    r === recipe
      ? bindRecipe(recipe, [...recipeUses(recipe), ...group.uses.map(asUse)])
      : r,
  );
}
