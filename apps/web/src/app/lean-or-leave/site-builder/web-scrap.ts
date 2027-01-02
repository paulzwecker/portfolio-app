import { coatingIndex } from "./week-coating";
import { type Recipe, type WebReference } from "./model";

// Recipe dimensions and roll consumables describe the good output. Both
// edges are lost once per continuous web, independent of the number of cuts.
export function scrapMetres(recipe: Recipe) {
  return (recipe.startupScrapM ?? 0) + (recipe.changeoverScrapM ?? 0);
}

export function scrapKg(recipe: Recipe) {
  return (recipe.startupScrapKg ?? 0) + (recipe.changeoverScrapKg ?? 0);
}

export function grossWebMetres(recipe: Recipe) {
  const w = recipe.web;
  return w ? w.lengthM * w.rolls + scrapMetres(recipe) : 0;
}

// Master BOM -> physical run. Only at the route boundary. A route may be
// resized again for a customer order, so its inputs are already gross.
export function productionRecipe(recipe: Recipe): Recipe {
  if (!recipe.web || !scrapMetres(recipe)) return recipe;
  return resize(recipe, recipe.web, recipe.web.lengthM * recipe.web.rolls);
}

export function resizeProduction(recipe: Recipe, next: WebReference): Recipe {
  return resize(recipe, next, grossWebMetres(recipe));
}

function resize(recipe: Recipe, web: WebReference, previous: number) {
  const gross = web.lengthM * web.rolls + scrapMetres(recipe);
  const ratio = gross / previous;
  const before = recipe.web!;
  const production = coatingIndex(recipe.phases);
  return {
    ...recipe,
    web,
    inputs: recipe.inputs.map((i) => {
      const multiplier =
        i.basis === "roll"
          ? web.rolls / before.rolls
          : i.basis === "m2"
            ? ratio * (web.widthM / before.widthM)
            : ratio;
      return multiplier === 1 ? i : { ...i, amount: i.amount * multiplier };
    }),
    phases: recipe.phases.map((p, i) =>
      i === production
        ? {
            ...p,
            minutes: recipe.speedMPerMinute
              ? gross / recipe.speedMPerMinute
              : p.minutes * ratio,
          }
        : p,
    ),
  };
}

// A pair is exhausted as soon as either web is too short. Reserve the
// two edges once, then cut only whole rolls. Metre yields may differ by side.
export function fittingRolls(
  recipe: Recipe,
  materials: string[],
  available: number,
  net: number,
) {
  const gross = grossWebMetres(recipe);
  return Math.min(
    ...materials.map((id) => {
      const row = recipe.inputs.find((i) => i.materialId === id);
      if (!row || !(row.amount > 0) || row.basis === "roll" || !gross) return 0;
      const capacity = (available * gross) / row.amount;
      return Math.max(
        0,
        Math.floor((capacity - scrapMetres(recipe)) / net + 1e-9),
      );
    }),
  );
}
