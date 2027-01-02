import { withBom } from "./bom";
import {
  bindRecipe,
  isMachine,
  recipeUses,
  type Asset,
  type Material,
  type Recipe,
  type RecipeUse,
  type Site,
  type Step,
} from "./model";
import { copyRecipe, storedRecipe, validRecipes } from "./recipes";
import { basesFor, groupBases, saveBase } from "./recipe-library";

import { scaledRecipe } from "./recipe-scaling";

export function availableOperations(site: Site, machine: Asset) {
  return site.products.flatMap((product) =>
    product.steps
      .filter(
        (step) =>
          step.kind === machine.kind &&
          !storedRecipe(machine, product.id, step.id),
      )
      .map((step) => ({ product, step })),
  );
}

export function transferableRecipes(site: Site, machine: Asset) {
  return site.assets.flatMap((source) => {
    if (source.kind !== machine.kind || source.id === machine.id) return [];
    return (source.recipes ?? []).flatMap((recipe) => {
      const uses = recipeUses(recipe).filter(
        (u) => !storedRecipe(machine, u.productId, u.stepId),
      );
      if (!uses.length) return [];
      return [{ source, recipe, uses }];
    });
  });
}

// Installing an explicit choice is one undoable edit. It grants equipment
// approval for the selected operations, never any new supply-route pair.
function install(site: Site, machine: Asset, recipe: Recipe) {
  const uses = recipeUses(recipe);
  const products = site.products.map((p) => {
    const ids = uses.filter((u) => u.productId === p.id).map((u) => u.stepId);
    if (!ids.length) return p;
    return {
      ...p,
      steps: p.steps.map((s) =>
        !ids.includes(s.id) || s.machines.includes(machine.id)
          ? s
          : { ...s, machines: [...s.machines, machine.id] },
      ),
    };
  });
  const recipes = [...(machine.recipes ?? []), recipe];
  const next = {
    ...site,
    products,
    assets: site.assets.map((a) =>
      a.id === machine.id ? { ...a, recipes } : a,
    ),
  };
  if (!validRecipes(recipes, machine, next))
    throw new Error("Check the operation, materials and production settings.");
  return { site: next, recipe };
}

export function qualifyRecipe(
  site: Site,
  machine: Asset,
  source: Asset,
  recipe: Recipe,
) {
  const transfer = transferableRecipes(site, machine).find(
    (t) => t.source === source && t.recipe === recipe,
  );
  if (!transfer)
    throw new Error("No unassigned operations remain for this recipe.");
  return install(
    site,
    machine,
    scaledRecipe(source, machine, recipe, transfer.uses),
  );
}

type Creation = { name: string; filling?: Recipe["filling"] } & (
  | { operation: RecipeUse; scale?: boolean; shared?: boolean }
  | ({ outputId: string; inputs: Step["inputs"] } & (
      { minutes: number } | { phases: Step["phases"] }
    ))
);

export function createRecipe(
  site: Site,
  machine: Asset,
  draft: Creation,
  identity?: RecipeUse,
) {
  const name = draft.name.trim();
  if (!name || !isMachine(machine)) throw new Error("Enter a recipe name.");
  const finish = (base: Site, recipe: Recipe) =>
    install(
      base,
      machine,
      site.recipeVersion === 6 ? withBom(recipe, machine) : recipe,
    );
  if ("operation" in draft) {
    const row = availableOperations(site, machine).find(
      ({ product, step }) =>
        product.id === draft.operation.productId &&
        step.id === draft.operation.stepId,
    );
    if (!row)
      throw new Error("Choose an operation without a recipe on this machine.");
    const { product, step } = row;
    const template = copyRecipe(machine, product.id, {
      ...step,
      machines: [machine.id],
    });
    if (draft.filling) template.filling = { ...draft.filling };
    if (draft.scale === false) {
      const kg = step.inputs.reduce(
        (sum, i) =>
          i.unit.trim().toLowerCase() === "kg" ? sum + i.amount : sum,
        0,
      );
      if (machine.kind === "mixer" && kg > machine.capacity + 1e-8)
        throw new Error(
          "This batch exceeds the mixer capacity. Reduce the quantities in kg before assigning.",
        );
      // Fixed batches keep the measured shortfall as well as the original BOM.
      template.inputs = structuredClone(step.inputs);
      template.phases = structuredClone(step.phases);
    }
    if (draft.shared && site.recipeVersion === 6) {
      const group = groupBases(basesFor(site, step.kind)).find((items) =>
        items.some((item) => item.step === step),
      )!;
      const uses = group.flatMap(({ product, step }) =>
        storedRecipe(machine, product.id, step.id)
          ? []
          : [{ productId: product.id, stepId: step.id }],
      );
      return finish(site, bindRecipe({ ...template, name }, uses));
    }
    return finish(site, { ...template, name });
  }
  const created = saveBase(
    site,
    machine.kind,
    {
      ...draft,
      phases:
        "phases" in draft
          ? draft.phases
          : [{ name: "Production", minutes: draft.minutes }],
    },
    undefined,
    [],
    identity,
  );
  return createRecipe(created.site, machine, {
    name,
    operation: created.operation,
    scale: false,
    filling: draft.filling,
  });
}

export function inputFromMaterial(material: Material) {
  return {
    materialId: material.id,
    name: material.name,
    amount: 1,
    unit: material.unit,
  };
}
