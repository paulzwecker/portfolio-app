import { grossWebMetres, scrapKg } from "./web-scrap";
import { isFillingPhase } from "./resin-filling";
import { rescaleChecks } from "./mixing-program";
import {
  isProductionPhase,
  isRoutineCleaning,
  bindRecipe,
  recipeUses,
  type Asset,
  type Recipe,
  type RecipeUse,
  type Site,
} from "./model";
import { setDistribution } from "./distribution-keys";

export function storedRecipe(asset: Asset, productId: string, stepId: string) {
  return asset.recipes?.find((r) =>
    recipeUses(r).some((u) => u.productId === productId && u.stepId === stepId),
  );
}
// Roll recipes use the web length once, including when both films feed a tape.
// All handling and cleaning phases remain independent of nominal web speed.
export function webLength(recipe: Recipe) {
  if (recipe.web) return grossWebMetres(recipe);
  return recipe.inputs.find((i) => i.unit.trim().toLowerCase() === "m")?.amount;
}

export function timedRecipe(recipe: Recipe): Recipe {
  const length = webLength(recipe);
  const rate = recipe.speedMPerMinute;
  if (!rate || !length) return recipe;
  return {
    ...recipe,
    phases: recipe.phases.map((p) =>
      isProductionPhase(p) ? { ...p, minutes: length / rate } : p,
    ),
  };
}

// Keep legacy fixed filling inside the cycle. Timed filling and routine
// cleaning run separately and never absorb a production-time change.
// Only a single, identifiable production phase may absorb a change in time.
export function mixerCycle(recipe: Recipe) {
  const phase = recipe.phases.filter(isProductionPhase);
  if (phase.length !== 1) return;
  const fixed = recipe.phases.reduce(
    (sum, p) =>
      p === phase[0] ||
      isRoutineCleaning(p) ||
      (recipe.filling && isFillingPhase(p))
        ? sum
        : sum + p.minutes,
    0,
  );
  return { minutes: fixed + phase[0].minutes, fixed };
}

export function withMixerCycle(recipe: Recipe, minutes: number): Recipe {
  const cycle = mixerCycle(recipe);
  if (!cycle || !Number.isFinite(minutes) || minutes < cycle.fixed + 1)
    throw Error("Allow at least one production minute after the fixed phases.");
  return {
    ...recipe,
    phases: recipe.phases.map((p) =>
      isProductionPhase(p) ? { ...p, minutes: minutes - cycle.fixed } : p,
    ),
  };
}

// Take an independent snapshot on qualification. Later changes on either
// machine must leave the other machine's validated settings untouched.
export function scaledRecipe(
  source: Asset,
  target: Asset,
  recipe: Recipe,
  uses: RecipeUse[],
) {
  const copy = bindRecipe(structuredClone(recipe), uses);
  const suffix = " · " + source.name;
  copy.name =
    (recipe.name.endsWith(suffix)
      ? recipe.name.slice(0, -suffix.length)
      : recipe.name) +
    " · " +
    target.name;

  if (target.kind === "mixer") {
    if (copy.uncertainty?.cycle && source.id !== target.id)
      copy.uncertainty = setDistribution(copy.uncertainty, "cycle");
    // Preserve mass fractions only for an unambiguous kg-based formulation.
    if (!copy.inputs.every((i) => i.unit.trim().toLowerCase() === "kg"))
      return copy;
    const kg = copy.inputs.reduce((sum, i) => sum + i.amount, 0);
    if (kg > 0) {
      copy.inputs = copy.inputs.map((i) => ({
        ...i,
        amount: (i.amount / kg) * target.capacity,
      }));
      copy.phases = rescaleChecks(recipe.inputs, copy.inputs, copy.phases);
    }
    return copy;
  }
  // Rolls keep their dimensions and material consumption. Preserve the
  // grade's speed relative to nameplate, capped at the target's rated speed.
  if (copy.speedMPerMinute) {
    // Measured speeds and their provenance belong to the source machine.
    // Qualification rescales the nominal rate only.
    if (copy.uncertainty?.speed && source.id !== target.id)
      copy.uncertainty = setDistribution(copy.uncertainty, "speed");
    copy.speedMPerMinute =
      target.capacity * Math.min(1, copy.speedMPerMinute / source.capacity);
    return timedRecipe(copy);
  }
  copy.phases = copy.phases.map((p) =>
    isProductionPhase(p)
      ? { ...p, minutes: (p.minutes * source.capacity) / target.capacity }
      : p,
  );
  return copy;
}

// Approval via Processes or the group checkboxes uses the first configured
// source on the operation. Explicit transfers can choose a different source.
// Never generate copies just by importing a document or editing a setting.
export function scaledQualifications(before: Site, after: Site): Site {
  const pending = new Map<
    string,
    Map<Recipe, { source: Asset; uses: RecipeUse[] }>
  >();
  for (const product of after.products) {
    const old = before.products.find((p) => p.id === product.id);
    if (!old || old === product) continue;
    for (const step of product.steps) {
      const previous = old.steps.find((s) => s.id === step.id);
      if (
        !previous ||
        step === previous ||
        step.kind !== previous.kind ||
        step.outputMaterialId !== previous.outputMaterialId
      )
        continue;
      for (const id of step.machines) {
        if (previous.machines.includes(id)) continue;
        for (const from of previous.machines) {
          const source = before.assets.find((a) => a.id === from);
          const recipe = source && storedRecipe(source, product.id, step.id);
          if (!source || !recipe) continue;
          const target = after.assets.find((a) => a.id === id);
          if (target?.kind === "mixer" && scrapKg(recipe) >= target.capacity)
            continue;
          const rows =
            pending.get(id) ??
            new Map<Recipe, { source: Asset; uses: RecipeUse[] }>();
          const row = rows.get(recipe) ?? { source, uses: [] };
          row.uses.push({ productId: product.id, stepId: step.id });
          rows.set(recipe, row);
          pending.set(id, rows);
          break;
        }
      }
    }
  }
  if (!pending.size) return after;
  return {
    ...after,
    assets: after.assets.map((target) => {
      const rows = pending.get(target.id);
      if (!rows) return target;
      const recipes = [...(target.recipes ?? [])];
      for (const [recipe, { source, uses }] of rows) {
        recipes.push(scaledRecipe(source, target, recipe, uses));
      }
      return { ...target, recipes };
    }),
  };
}
