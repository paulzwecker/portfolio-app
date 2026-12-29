import { containersPerSlot } from "./material-policy";
import { handoffs, sourceAsset } from "./storage-uses";
import { handoffAccepts } from "./places";
import {
  recipeUses,
  type Product,
  type Asset,
  type Material,
  type Site,
} from "./model";

// Old projects identified the transition matrix by a display name. Keep that
// fallback for untouched projects only. V6 records the key on the mixer output.
export function resinSystem(material: Material) {
  return (
    material.resinSystem ??
    material.name.trim().replace(/^(?:Harz|Resin)\s+/i, "")
  );
}

export function mixerOutputs(site: Site) {
  const ids = new Set<string>();
  const mixers = new Set(
    site.assets.filter((a) => a.kind === "mixer").map((a) => a.id),
  );
  for (const product of site.products) {
    for (const step of product.steps)
      if (step.kind === "mixer" && step.outputMaterialId)
        ids.add(step.outputMaterialId);
    for (const flow of product.flows ?? []) {
      if (
        flow.kind === "material" &&
        flow.materialId &&
        "assetId" in flow.from &&
        mixers.has(flow.from.assetId)
      )
        ids.add(flow.materialId);
    }
  }
  return ids;
}

export function matrixSystems(site: Site) {
  return new Set(
    site.assets.flatMap((asset) =>
      (asset.changeovers ?? []).flatMap((rule) => [rule.from, rule.to]),
    ),
  );
}

export function initialResinSystem(material: Material, systems: Set<string>) {
  if (material.resinSystem) return material.resinSystem;
  const previous = resinSystem(material);
  if (!/^h[1-4]$/.test(material.id)) return previous;
  const campus = material.id.toUpperCase();
  // Campus users often rename materials before upgrading. An intentionally
  // replaced matrix can still use the old display name as its own key.
  return !systems.has(campus) && systems.has(previous) ? previous : campus;
}

// A mixer can make different resins. Use only a catalog material explicitly
// linked to this product's pickup flow, never the first recipe ingredient.
export function outputMaterial(site: Site, product: Product, mixer: Asset) {
  const outputs = handoffs(site).filter(
    (a) =>
      a.kind === "outbound" &&
      (!a.place?.machineId || a.place.machineId === mixer.id),
  );
  const ids = new Set<string>();
  for (const flow of product.flows ?? []) {
    const pickupId = "assetId" in flow.to ? flow.to.assetId : undefined;
    if (
      flow.kind === "material" &&
      flow.materialId &&
      "assetId" in flow.from &&
      flow.from.assetId === mixer.id &&
      "assetId" in flow.to &&
      outputs.some(
        (a) =>
          sourceAsset(site, a).id === pickupId &&
          handoffAccepts(site, a, flow.materialId!),
      )
    )
      ids.add(flow.materialId);
  }
  if (ids.size === 1)
    return site.materials?.find(
      (m) => ids.has(m.id) && m.unit.trim().toLowerCase() === "kg",
    );
}

// Imported plants may carry explicit recipe settings. Editing the primary
// pack replaces those overrides only for recipes making this material.
export function updateFilling(
  site: Site,
  previous: Material,
  next: Material,
): Site {
  if (
    previous.container === next.container &&
    previous.quantity === next.quantity &&
    previous.unit === next.unit &&
    containersPerSlot(previous) === containersPerSlot(next) &&
    previous.carrier?.kind === next.carrier?.kind
  )
    return site;
  const assets = site.assets.map((machine) => {
    if (machine.kind !== "mixer" || !machine.recipes?.some((r) => r.packaging))
      return machine;
    const recipes = machine.recipes.map((recipe) => {
      if (
        !recipe.packaging ||
        !recipeUses(recipe).every(({ productId, stepId }) => {
          const product = site.products.find((p) => p.id === productId);
          const step = product?.steps.find((s) => s.id === stepId);
          return (
            product &&
            step &&
            (step.outputMaterialId ??
              outputMaterial(site, product, machine)?.id) === previous.id
          );
        })
      )
        return recipe;
      const updated = { ...recipe };
      delete updated.packaging;
      return updated;
    });
    return { ...machine, recipes };
  });
  return { ...site, assets };
}
