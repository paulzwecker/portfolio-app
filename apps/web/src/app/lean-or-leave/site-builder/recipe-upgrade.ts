import { productionSettings } from "./material-balance";
import { upgradeBoms } from "./bom";
import { withChangeEvents } from "./changeovers";
import {
  bindRecipe,
  recipeUses,
  type Asset,
  type Product,
  type Recipe,
  type Site,
  type Step,
} from "./model";
import { withMaterialPlans } from "./sample-plan";

// Only the established campus IDs have a known mapping in V5. Never infer
// a missing material from free text or guess which of several flows is output.
function campusOutput(product: Product, step: Step) {
  const match = /^(h[123])-[ab]-[cg]$/.exec(product.id);
  if (!match)
    return product.id === "h4-sale" &&
      step.kind === "mixer" &&
      step.id === "resin"
      ? "h4"
      : undefined;
  if (step.kind === "mixer" && step.id === "resin") return match[1];
  if (step.kind === "film" && (step.id === "upper" || step.id === "lower"))
    return product.id.slice(0, 4) + "-" + step.id;
  if (step.kind === "tape" && step.id === "impreg") return product.id + "-roll";
  if (step.kind === "slitter" && step.id === "cut") return product.id + "-slit";
}

function withOutputs(site: Site) {
  const materials = new Set(site.materials?.map((m) => m.id));
  return site.products.map((p) => ({
    ...p,
    steps: p.steps.map((s) => {
      const id = campusOutput(p, s);
      return !s.outputMaterialId &&
        id &&
        materials.has(id) &&
        p.flows?.some((f) => f.kind === "material" && f.materialId === id)
        ? {
            ...s,
            outputMaterialId: id,
            ...(s.kind === "film" && s.id === "lower" ? { bottom: true } : {}),
          }
        : s;
    }),
  }));
}

// The two film positions are separate stock items, initially fed by one
// coating specification. Their assignment can be split per machine.
export function specification(s: Step) {
  const id = s.outputMaterialId;
  if (s.kind === "film" && id && /^h[123]-[ab]-(upper|lower)$/.test(id))
    return id.slice(0, 4);
  return id;
}

function sharedRecipes(asset: Asset, products: Product[]) {
  if (
    !asset.recipes?.length ||
    (asset.kind !== "mixer" && asset.kind !== "film")
  )
    return asset;
  const result: Recipe[] = [];
  const matches = new Map<string, number>();
  for (const recipe of asset.recipes) {
    const product = products.find((p) => p.id === recipe.productId);
    const step = product?.steps.find((s) => s.id === recipe.stepId);
    if (!step?.outputMaterialId || recipe.alsoFor) {
      result.push(recipe);
      continue;
    }
    const spec = specification(step);
    const standardName = recipe.name === step.name + " · " + asset.name;
    // Explicit overrides (including a custom name) retain their own definition.
    const key = JSON.stringify([
      spec,
      standardName ? null : recipe.name,
      recipe.inputs,
      recipe.phases,
      recipe.packaging,
      recipe.filling,
      recipe.web,
      recipe.speedMPerMinute,
    ]);
    const index = matches.get(key);
    if (index === undefined) {
      matches.set(key, result.length);
      result.push(
        standardName && step.kind === "film" && spec !== step.outputMaterialId
          ? {
              ...recipe,
              name: "Film " + spec!.toUpperCase() + " · " + asset.name,
            }
          : recipe,
      );
    } else {
      const first = result[index];
      result[index] = bindRecipe(first, [
        ...recipeUses(first),
        ...recipeUses(recipe),
      ]);
    }
  }
  return { ...asset, recipes: result };
}

// Only selected for a NEW variant or a new example. No on-read migration.
export function upgradeSite(source: Site): Site {
  if (source.recipeVersion === 6) return source;
  const site = upgradeBoms({
    ...source,
    recipeVersion: 6,
    products: withOutputs(source),
  });
  return withMaterialPlans(
    productionSettings({
      ...site,
      assets: site.assets.map((a) =>
        withChangeEvents(sharedRecipes(a, site.products)),
      ),
    }),
  );
}
