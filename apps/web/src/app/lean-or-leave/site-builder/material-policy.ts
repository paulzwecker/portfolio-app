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
  if (m.carrier) return 1;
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

export function materialCarrierIssue(m: Material): string | undefined {
  const { carrier, minTemperatureC: min, maxTemperatureC: max } = m;
  for (const bound of [min, max]) {
    if (
      bound !== undefined &&
      (!Number.isFinite(bound) || bound < -273.15 || bound > 1000)
    )
      return "Enter a temperature between −273.15 and 1,000 °C.";
  }
  if (min !== undefined && max !== undefined && min > max)
    return "Minimum temperature cannot exceed the maximum.";
  if (carrier === undefined) return;
  if (!carrier || !["ibc", "euro-pallet", "custom"].includes(carrier.kind))
    return "Choose a carrier type.";
  const count = containersPerSlot(m);
  const limit =
    carrier.kind === "ibc" ? 1 : carrier.kind === "euro-pallet" ? 4 : 1_000_000;
  if (!Number.isInteger(count) || count < 1 || count > limit)
    return limit === 1
      ? "An IBC holds one container."
      : `Enter 1 to ${limit} containers per carrier.`;
  if (
    [carrier.widthMm, carrier.depthMm, carrier.heightMm].some(
      (n) => !Number.isFinite(n) || n <= 0 || n > 1_000_000,
    )
  )
    return "Enter positive loaded dimensions up to 1,000,000 mm.";
  const { grossKg } = carrier;
  if (!Number.isFinite(grossKg) || grossKg <= 0 || grossKg > 1_000_000_000)
    return "Enter the positive gross weight in kg.";
  if (
    m.unit.trim().toLowerCase() === "kg" &&
    grossKg * (1 + Number.EPSILON) < m.quantity * count
  )
    return "Gross weight must include the contents of all containers.";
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

export function hasStorageRequirements(m: Material) {
  return (
    !!m.storage.trim() ||
    m.minTemperatureC !== undefined ||
    m.maxTemperatureC !== undefined ||
    m.hazards.length > 0
  );
}
