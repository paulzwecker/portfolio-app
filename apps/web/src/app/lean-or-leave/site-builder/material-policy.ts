import type { Material, MaterialCarrier, MaterialPack, Site } from "./model";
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
  dispatch: "Before dispatch",
  age: "Shelf life",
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

// Starter estimates are editable at the point of use. Height always describes
// the specific loaded stack, so it is never part of a carrier preset.
export type CarrierPreset = { name: string } & Partial<
  Pick<MaterialCarrier, "widthMm" | "depthMm" | "tareKg">
>;
export const carrierPresets: Record<MaterialCarrier["kind"], CarrierPreset> = {
  ibc: { name: "IBC", widthMm: 1200, depthMm: 1000, tareKg: 60 },
  "euro-pallet": {
    name: "Euro pallet",
    widthMm: 1200,
    depthMm: 800,
    tareKg: 25,
  },
  custom: { name: "Custom" },
};

const normalized = (unit: string) => unit.trim().toLowerCase();

export function netMassKg(pack: MaterialPack, unit: string) {
  return normalized(unit) === "kg" ? pack.quantity : pack.massKg;
}

export function grossWeightKg(pack: MaterialPack, unit: string) {
  const net = netMassKg(pack, unit);
  const tare = pack.carrier?.tareKg;
  if (net === undefined || tare === undefined) return NaN;
  return tare + net * (pack.containersPerSlot ?? 1);
}

export function withGrossWeight<T extends MaterialPack>(
  pack: T,
  unit: string,
): T {
  if (pack.carrier?.tareKg === undefined) return pack;
  const grossKg = grossWeightKg(pack, unit);
  return grossKg === pack.carrier.grossKg
    ? pack
    : { ...pack, carrier: { ...pack.carrier, grossKg } };
}

export function remainderUnit(m: Material) {
  // Legacy spools were counted in metres even if the purchase unit was kg.
  return m.minRestUnit ?? (m.spoolLengthM ? "m" : m.unit.trim());
}

export function remainderUnits(m: Material) {
  const units = [m.unit.trim()];
  const packs = [m, ...(m.packVariants ?? [])];
  if (
    normalized(m.unit) !== "kg" &&
    packs.every((p) => p.massKg && p.massKg > 0)
  )
    units.push("kg");
  if (
    normalized(m.unit) !== "m" &&
    packs.every((p) => p.spoolLengthM && p.spoolLengthM > 0)
  )
    units.push("m");
  return units;
}

function contentsIn(m: Material, unit: string) {
  if (normalized(unit) === normalized(m.unit)) return m.quantity;
  if (normalized(unit) === "m") return m.spoolLengthM;
  if (normalized(unit) === "kg") return m.massKg;
}

// Simulations still use the nominal default pack. Compare in the unit of
// the actual remainder and keep the original unit on the reported balance.
export function minimumRemainder(m: Material, unit: string) {
  if (!m.minRest) return 0;
  const from = remainderUnit(m);
  if (normalized(from) === normalized(unit)) return m.minRest;
  const source = contentsIn(m, from);
  const target = contentsIn(m, unit);
  if (!source || !target) return 0;
  return (m.minRest * target) / source;
}

export function containerLimit(kind?: string) {
  return kind === "ibc" ? 1 : kind === "euro-pallet" ? 4 : 1_000_000;
}

function loadIssue(pack: MaterialPack, unit: string) {
  const { carrier } = pack;
  const count = pack.containersPerSlot ?? 1;
  if (!Number.isInteger(count) || count < 1 || count > 1_000_000)
    return "Enter a whole number of containers from 1 to 1,000,000.";
  if (carrier === undefined) return;
  if (!carrier || !["ibc", "euro-pallet", "custom"].includes(carrier.kind))
    return "Choose a carrier type.";
  const limit = containerLimit(carrier.kind);
  if (count > limit)
    return limit === 1
      ? "An IBC holds one container."
      : `Enter 1 to ${limit} containers per carrier.`;
  if (
    [carrier.widthMm, carrier.depthMm, carrier.heightMm].some(
      (n) => !Number.isFinite(n) || n <= 0 || n > 1_000_000,
    )
  )
    return "Enter positive loaded dimensions up to 1,000,000 mm.";
  const { grossKg, tareKg } = carrier;
  const net = netMassKg(pack, unit);
  if (tareKg !== undefined) {
    if (!Number.isFinite(tareKg) || tareKg < 0 || tareKg > 1_000_000_000)
      return "Enter a carrier weight between 0 and 1,000,000,000 kg.";
    if (!net || !Number.isFinite(net))
      return "Enter the mass per container to calculate gross weight.";
    const expected = grossWeightKg(pack, unit);
    if (Math.abs(grossKg - expected) > 1e-10 * Math.max(grossKg, expected))
      return "Gross weight must equal the carrier weight plus all contents.";
  }
  if (!Number.isFinite(grossKg) || grossKg <= 0 || grossKg > 1_000_000_000)
    return "Gross weight must be positive and at most 1,000,000,000 kg.";
  if (net !== undefined && grossKg * (1 + Number.EPSILON) < net * count)
    return "Gross weight must include the contents of all containers.";
}

function temperatureIssue(m: Material) {
  const { minTemperatureC: min, maxTemperatureC: max } = m;
  for (const bound of [min, max]) {
    if (
      bound !== undefined &&
      (!Number.isFinite(bound) || bound < -273.15 || bound > 1000)
    )
      return "Enter a temperature between −273.15 and 1,000 °C.";
  }
  if (min !== undefined && max !== undefined && min > max)
    return "Minimum temperature cannot exceed the maximum.";
}

export function materialCarrierIssue(m: Material): string | undefined {
  return temperatureIssue(m) ?? loadIssue(m, m.unit);
}

export const maxPackVariants = 100;
export function packIssue(pack: MaterialPack, unit: string) {
  const size = (n: number) => Number.isFinite(n) && n > 0 && n <= 1_000_000;
  if (typeof pack?.container !== "string" || !pack.container.trim())
    return "Enter a container.";
  if (!size(pack.quantity))
    return "Enter a quantity greater than 0 and up to 1,000,000.";
  if (
    pack.massKg !== undefined &&
    (!size(pack.massKg) || normalized(unit) === "kg")
  )
    return "Enter mass in kg once, greater than 0 and up to 1,000,000.";
  if (pack.spoolLengthM !== undefined && !size(pack.spoolLengthM))
    return "Enter a positive length up to 1,000,000 m or leave it blank.";
  const spread = pack.twoSigmaPct;
  if (
    spread !== undefined &&
    !(Number.isFinite(spread) && spread > 0 && spread < 100)
  )
    return "Enter a normal spread above 0% and below 100%.";
  return loadIssue(pack, unit);
}

export function materialPackIssue(m: Material) {
  const issue = packIssue(m, m.unit) ?? temperatureIssue(m);
  if (issue) return issue;
  if (m.packVariants !== undefined) {
    if (
      !Array.isArray(m.packVariants) ||
      m.packVariants.length > maxPackVariants
    )
      return `Use up to ${maxPackVariants} additional packs.`;
    for (const [index, pack] of m.packVariants.entries()) {
      const problem = packIssue(pack, m.unit);
      if (problem) return `Pack ${index + 2} · ${problem}`;
      if ("unit" in pack || "packVariants" in pack)
        return "Additional packs share the material unit and cannot contain more packs.";
    }
  }
  const restUnit = m.minRestUnit;
  if (
    restUnit !== undefined &&
    (typeof restUnit !== "string" ||
      !remainderUnits(m).some((u) => normalized(u) === normalized(restUnit)))
  )
    return "Choose a remainder unit available for every pack.";
}

export function purchased(type: MaterialType) {
  return type === "raw" || type === "consumable";
}

export const maxPurchaseHours = 365 * 24;
export function validPurchaseHours(value: number | undefined) {
  return (
    value === undefined ||
    (Number.isInteger(value) && value >= 0 && value <= maxPurchaseHours)
  );
}

export const standardLeadDays = 10;
export function deliveryLeadDays(site: Site, m: Material) {
  if (purchased(materialType(site, m)))
    return m.deliveryLeadDays ?? standardLeadDays;
}

export function inspectionTrigger(site: Site, m: Material) {
  if (m.inspection?.trigger) return m.inspection.trigger;
  if (m.inspection?.triggers?.length) return m.inspection.triggers[0];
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
