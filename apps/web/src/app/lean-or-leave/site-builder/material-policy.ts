import type { Material, Site } from "./model";
import { drumPacking } from "./packaging";

export const materialTypes = {
  raw: "Raw material",
  wip: "WIP",
  finished: "Finished good",
  consumable: "Consumable",
} as const;
export type MaterialType = keyof typeof materialTypes;
export const testTriggers = {
  receipt: "After receipt",
  production: "After production",
} as const;

// Older documents have neither classifications nor slot sizes. Derive a
// starting point without mutating them or depending on translated names.
export function materialType(site: Site, m: Material): MaterialType {
  if (m.materialType) return m.materialType;
  let output = false;
  for (const product of site.products) {
    for (const step of product.steps) {
      if (step.outputMaterialId !== m.id) continue;
      if (product.links.some((link) => link.from === step.id)) return "wip";
      output = true;
    }
  }
  if (output) return "finished";
  if (/^(paper(-lower(-\d+)?)?|core|narrow(-core)?|wrap(-[0-9]+)?)$/.test(m.id))
    return "consumable";
  return "raw";
}

export function containersPerSlot(m: Material) {
  if (m.containersPerSlot !== undefined) return m.containersPerSlot;
  if (m.unit.toLowerCase() === "kg") {
    const container = m.container.toLowerCase();
    if (container === "drum" && m.quantity === 200) return 2;
    if (
      m.id === "h4" &&
      container === "drum" &&
      m.quantity === drumPacking.kgPerDrum
    )
      return drumPacking.drumsPerPallet;
    if (container === "pail" && m.quantity === 10) return 25;
  }
  return 1;
}

export function purchased(type: MaterialType) {
  return type === "raw" || type === "consumable";
}

export const standardLeadDays = 10;
export function deliveryLeadDays(site: Site, m: Material) {
  if (purchased(materialType(site, m)))
    return m.deliveryLeadDays ?? standardLeadDays;
}

export function inspectionTrigger(site: Site, m: Material) {
  if (m.inspection?.trigger) return m.inspection.trigger;
  if (
    site.products.some((p) =>
      p.steps.some((step) => step.outputMaterialId === m.id),
    )
  )
    return "production";
  return purchased(materialType(site, m)) ? "receipt" : "production";
}
