import type { ComponentSection } from "./component-catalog";
import { dataKeys, dataNames, type DataKey } from "./process-data";
import type { ProcessBlock, ProcessGraph } from "./process-v7";

export const readDescriptions: Record<DataKey, string> = {
  inventory: "Released stock available for this material",
  demand: "Quantity required by the consuming operation",
  reserved: "Quantity already allocated to this demand",
  lotQuantity: "Quantity in this delivery lot",
  deliveryNumber: "Position in the sequence of deliveries",
  supplierQualified: "Supplier status · 1 qualified, 0 unqualified",
  orderRelease: "Earliest start in minutes from the plan origin",
  orderDue: "Customer due time in minutes from the plan origin",
  elapsed: "Minutes since this process started",
  crew: "People available in the selected department now",
  inspectionDue: "Receiving rule · 1 inspect, 0 skip inspection",
};

export function readName(key: DataKey) {
  return "Read " + dataNames[key].toLowerCase();
}

function readBlock(read: DataKey, materialId?: string): ProcessBlock {
  return { id: read, name: readName(read), kind: "activity", read, materialId };
}

export function compareBlock(): ProcessBlock {
  return {
    id: "compare",
    kind: "decision",
    name: "Compare",
    predicate: { operator: "gte" },
  };
}

export function dataSection(materialId?: string): ComponentSection {
  const part = (block: ProcessBlock): ProcessGraph => ({
    blocks: [block],
    groups: [],
    edges: [],
  });
  return {
    name: "Data & logic",
    hint: "Connect a read to Compare. Add a second read or set a limit, then connect Yes and No.",
    items: [
      {
        name: "Compare",
        detail: "Route two values or a value and a limit to Yes or No",
        icon: "decision",
        part: () => part(compareBlock()),
      },
      ...dataKeys.map((key) => ({
        name: readName(key),
        detail: readDescriptions[key],
        icon: "data" as const,
        part: () =>
          part(
            readBlock(
              key,
              key === "inventory" || key === "demand" ? materialId : undefined,
            ),
          ),
      })),
    ],
  };
}

// A read-only question. The two messages show which branch was taken.
// Neither branch books a lot or changes the quantity held by the warehouse.
export function coverageExample(materialId?: string): ProcessGraph {
  const blocks: ProcessBlock[] = [
    readBlock("inventory", materialId),
    readBlock("demand", materialId),
    { ...compareBlock(), name: "Material available?" },
    {
      id: "enough",
      name: "Stock covers demand",
      kind: "message",
      signal: "Stock covers demand",
      owner: "Warehouse",
    },
    {
      id: "short",
      name: "Report shortfall",
      kind: "message",
      signal: "Material shortfall",
      owner: "Purchasing",
    },
  ];
  return {
    groups: [{ id: "coverage", name: "Check material coverage" }],
    blocks: blocks.map((block) => ({ ...block, groupId: "coverage" })),
    edges: [
      { from: "inventory", to: "compare", kind: "information" },
      { from: "demand", to: "compare", kind: "information" },
      { from: "compare", to: "enough", kind: "control", when: "yes" },
      { from: "compare", to: "short", kind: "control", when: "no" },
    ],
  };
}
