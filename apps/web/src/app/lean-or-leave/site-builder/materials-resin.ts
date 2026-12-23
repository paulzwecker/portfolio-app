import type { Material, Site } from "./model";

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
