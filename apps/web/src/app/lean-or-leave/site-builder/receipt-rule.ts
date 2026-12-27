import type { InventoryPolicy } from "./inventory-policy";
import type { InventoryLot } from "./inventory-ledger";
import type { ProcessFacts } from "./process-data";
import type { ProcessGraph, ProcessBlock } from "./process-v7";

export function lotFacts(
  lot: InventoryLot,
  inventory: number,
  demand?: number,
): ProcessFacts {
  const reserved = lot.uses.reduce((n, u) => n + u.amount, 0);
  return {
    materialId: lot.materialId,
    inventory,
    reserved,
    demand: demand ?? reserved,
    lotQuantity: lot.quantity,
  };
}

// Call once per physical delivery, in arrival order, never during planning.
// A confirmed order may name a different supplier. Unknown suppliers always
// require a check. Material-specific qualification is never inferred from a name.
export function receiptCounter() {
  const counters = new Map<string, number>();
  return (policy: InventoryPolicy | undefined, lot: InventoryLot) => {
    const choice =
      lot.source === "confirmed"
        ? policy?.confirmed?.find((c) => c.id === lot.reference)?.supplierId
        : undefined;
    const supplier = choice
      ? policy?.suppliers?.find((s) => s.id === choice)
      : policy?.suppliers?.[0];
    const key = JSON.stringify([lot.materialId, supplier?.id]);
    const deliveryNumber = (counters.get(key) ?? supplier?.previous ?? 0) + 1;
    counters.set(key, deliveryNumber);
    const interval = policy?.inspectEvery ?? 1;
    const facts: ProcessFacts = {
      materialId: lot.materialId,
      deliveryNumber,
      lotQuantity: lot.quantity,
      supplierQualified: Number(!!supplier?.qualified),
      inspectionDue: Number(
        !supplier?.qualified || deliveryNumber % interval === 0,
      ),
    };
    return { facts, supplierId: supplier?.id };
  };
}

// A visible, editable branch. Preserve the material delivery into sampling
// and all existing pass, retry and quarantine edges. Only offer this on a
// recognisable untouched transition, never overwrite a custom decision.
export function addInspectionGate(
  graph: ProcessGraph,
  groupId: string,
): ProcessGraph | undefined {
  const members = graph.blocks.filter((b) => b.groupId === groupId);
  if (
    graph.groups.find((g) => g.id === groupId)?.shared ||
    members.some((b) => b.read === "inspectionDue")
  )
    return;
  const incoming = members.find((b) => b.flowRole === "receipt");
  const release = members.find((b) => b.flowRole === "release");
  if (!incoming || !release) return;
  const samples = graph.edges.filter(
    (e) => e.from === incoming.id && e.kind === "material",
  );
  const first = members.find((b) => b.id === samples[0]?.to);
  if (
    samples.length !== 1 ||
    !first?.inputRequired ||
    first.kind !== "activity" ||
    graph.edges.filter((e) => e.to === first.id).length !== 1
  )
    return;
  const ids = new Set([...graph.blocks, ...graph.groups].map((b) => b.id));
  const unique = (prefix: string) => {
    let n = 1;
    while (ids.has(prefix + n)) n++;
    return prefix + n;
  };
  const read: ProcessBlock = {
    id: unique("inspection-rule-"),
    name: "Read inspection requirement",
    kind: "activity",
    groupId,
    read: "inspectionDue",
  };
  const decision: ProcessBlock = {
    id: unique("inspection-gate-"),
    name: "Inspection required?",
    kind: "decision",
    groupId,
    predicate: { operator: "eq", value: 1 },
  };
  return {
    ...graph,
    blocks: [...graph.blocks, read, decision],
    edges: [
      ...graph.edges,
      { from: incoming.id, to: read.id, kind: "information" },
      { from: read.id, to: decision.id, kind: "information" },
      { from: decision.id, to: first.id, kind: "control", when: "yes" },
      { from: decision.id, to: release.id, kind: "control", when: "no" },
    ],
  };
}
