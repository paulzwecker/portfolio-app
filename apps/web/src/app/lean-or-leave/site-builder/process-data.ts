import type { Comparison, ProcessBlock, ProcessGraph } from "./process-v7";
import { openingQuantity, sameQuantity } from "./inventory-ledger";
import { materialRoute } from "./material-flow";
import type { Site, Product } from "./model";

export const dataNames = {
  inventory: "Inventory",
  demand: "Material demand",
  reserved: "Reserved quantity",
  lotQuantity: "Lot quantity",
  deliveryNumber: "Delivery number",
  supplierQualified: "Supplier qualified",
  orderRelease: "Order release",
  orderDue: "Order due",
  elapsed: "Elapsed time",
  crew: "Available crew",
  inspectionDue: "Inspection due",
};
export type DataKey = keyof typeof dataNames;
export const dataKeys = Object.keys(dataNames) as DataKey[];
export type ProcessFacts = Partial<Record<DataKey, number>> & {
  /** An aggregate trial cannot pick a physical delivery on the user's behalf. */
  needsDelivery?: boolean;
  materialId?: string;
  unit?: string;
};

const dimensions = {
  inventory: "quantity",
  demand: "quantity",
  reserved: "quantity",
  lotQuantity: "quantity",
  deliveryNumber: "delivery",
  supplierQualified: "flag",
  orderRelease: "minute",
  orderDue: "minute",
  elapsed: "duration",
  crew: "people",
  inspectionDue: "flag",
} as const;

export function readMaterial(key: DataKey) {
  return dimensions[key] === "quantity";
}

export function compareValues(
  left: number,
  operator: Comparison["operator"],
  right: number,
) {
  switch (operator) {
    case "lt":
      return left < right;
    case "lte":
      return left <= right;
    case "eq":
      return left === right;
    case "gte":
      return left >= right;
    case "gt":
      return left > right;
  }
}

export const comparisonSymbols = {
  lt: "<",
  lte: "≤",
  eq: "=",
  gte: "≥",
  gt: ">",
};
const unitId = (unit?: string) => unit?.trim().toLowerCase();

export type Reading = {
  key: DataKey;
  value: number;
  materialId?: string;
  unit?: string;
};

export function dataIssue(left: ProcessBlock, right: ProcessBlock) {
  if (
    left.read &&
    right.read &&
    dimensions[left.read] !== dimensions[right.read]
  )
    return "Compare values with the same units.";
  if (
    left.materialId &&
    right.materialId &&
    left.materialId !== right.materialId
  )
    return "Compare quantities of the same material.";
}

function format(reading: Reading) {
  const { unit, value } = reading;
  return unit ? value + " " + unit : String(value);
}

export function readingLabel(reading: Reading) {
  return dataNames[reading.key] + " · " + format(reading);
}

export function compareReadings(
  predicate: NonNullable<ProcessBlock["predicate"]>,
  first: Reading,
  second?: Reading,
) {
  if (
    second &&
    (unitId(first.unit) !== unitId(second.unit) ||
      first.materialId !== second.materialId)
  )
    return "Compare quantities of the same material and unit.";
  const right = second ?? { ...first, value: predicate.value! };
  const secondValue =
    readMaterial(first.key) && sameQuantity(first.value, right.value)
      ? first.value
      : right.value;
  const yes = compareValues(first.value, predicate.operator, secondValue);
  return {
    outcome: yes ? "yes" : "no",
    reason:
      format(first) +
      " " +
      comparisonSymbols[predicate.operator] +
      " " +
      format({ ...right, value: secondValue }) +
      (yes ? " · Yes" : " · No"),
  };
}

// A single free-standing diagram may query the selected product and opening
// balances. A live week must supply its real quantities, including reservations.
export function readProcessData(
  block: ProcessBlock,
  facts: ProcessFacts | undefined,
  context: {
    site: Site;
    graph: ProcessGraph;
    product?: Product;
    standalone: boolean;
    elapsed: number;
    crew: () => number;
  },
): Reading | string {
  const key = block.read!;
  const dimension = dimensions[key];
  const { site, graph, product } = context;
  let value = facts?.[key];
  if (
    facts?.needsDelivery &&
    value === undefined &&
    key !== "elapsed" &&
    key !== "crew"
  )
    return "Several deliveries are available. Test the receiving group and select one delivery.";
  let unit: string | undefined;
  let materialId: string | undefined;
  if (dimension === "quantity") {
    if (
      block.materialId &&
      facts?.materialId &&
      block.materialId !== facts.materialId
    )
      return "The selected material differs from this lot.";
    materialId = block.materialId ?? facts?.materialId;
    const material = site.materials?.find((m) => m.id === materialId);
    if (materialId && !material) return "Missing material.";
    if (material && facts?.unit && unitId(material.unit) !== unitId(facts.unit))
      return "The quantity unit differs from the material unit.";
    unit = material?.unit ?? facts?.unit;
    if (value === undefined && material && context.standalone) {
      if (key === "inventory") value = openingQuantity(site, material);
      if (key === "demand") {
        const route = materialRoute(graph, site, product?.id);
        const inputs = (route ? Object.values(route) : (product?.steps ?? []))
          .flatMap((step) => step.inputs)
          .filter((i) => i.materialId === materialId);
        if (inputs.some((i) => unitId(i.unit) !== unitId(unit)))
          return "Check the bill of materials unit.";
        if (inputs.length) value = inputs.reduce((sum, i) => sum + i.amount, 0);
      }
    }
    if (!unit?.trim())
      return "Select a material or supply a quantity with its unit.";
  } else if (key === "elapsed") {
    value = context.elapsed;
    unit = "min";
  } else if (key === "crew") {
    value = context.crew();
    unit = "people";
  } else if (dimension === "minute") unit = "min";

  if (value === undefined || !Number.isFinite(value))
    return dataNames[key] + " is unavailable for this run.";
  if (
    (dimension === "quantity" && value < 0) ||
    (dimension === "delivery" && (!Number.isSafeInteger(value) || value < 1)) ||
    (dimension === "flag" && value !== 0 && value !== 1)
  )
    return "Invalid value for " + dataNames[key] + ".";
  return { key, value, materialId, unit };
}
