import {
  conflictingRelease,
  inventoryServiceIssue,
} from "./inventory-service-path";
import { materialChains, type MaterialRole } from "./material-flow";
import { holdsLot } from "./process-ports";
import type { ProcessBlock, ProcessEdge, ProcessGraph } from "./process-v7";

// The default is inherited from the purchasing path. A data read, a physical
// resource, a machine qualification or a chosen department keeps its meaning.
function inheritsPurchasing(b: ProcessBlock) {
  return (
    !b.flowRole &&
    !b.owner &&
    !b.read &&
    !b.assetId &&
    !b.skillId &&
    b.kind !== "transport"
  );
}

export function leadsToPurchase(graph: ProcessGraph, block: ProcessBlock) {
  if (
    !inheritsPurchasing(block) ||
    !graph.blocks.some((b) => b.flowRole === "purchase")
  )
    return false;
  const roles = new Map(graph.blocks.map((b) => [b.id, b.flowRole]));
  const parents = new Map<string, ProcessEdge[]>();
  for (const e of graph.edges) {
    if (!parents.has(e.to)) parents.set(e.to, []);
    parents.get(e.to)!.push(e);
  }
  // Follow the shortage trigger backwards, including the rejection arm.
  // Never walk past another material service on the same canvas.
  const path = new Set([block.id]);
  for (const id of path) {
    for (const e of parents.get(id) ?? []) {
      const role = roles.get(e.from);
      if (role === "open" && e.when === "no") return true;
      if (!role) path.add(e.from);
    }
  }
  return false;
}

type PurchasePath = {
  issue?: string;
  approval?: { graph: ProcessGraph; releaseBlock: string };
};

// The ledger owns quantities, reservations and the existence of a shortfall.
// Between that trigger and the purchase, execute the actual connected blocks.
// This transient projection only removes the inventory service boundaries.
export function purchasePath(
  graph: ProcessGraph,
  inventoryId: string,
  chains = materialChains(graph),
): PurchasePath {
  if (!chains.get(inventoryId)?.inventory)
    return { issue: "Use a single Inventory block per material flow." };
  const members = graph.blocks.filter(
    (b) => chains.get(b.id)?.inventory?.id === inventoryId,
  );
  const roles = new Map<MaterialRole, ProcessBlock>();
  for (const b of members) {
    if (!b.flowRole || b.flowRole === "reorder") continue;
    if (roles.has(b.flowRole))
      return {
        issue:
          b.name + " · Use one step per material role in this inventory flow.",
      };
    roles.set(b.flowRole, b);
  }
  // An individual inventory node can use a separate receiving service.
  if (
    !roles.has("available") &&
    !roles.has("open") &&
    !roles.has("purchase") &&
    !roles.has("pick")
  )
    return {};
  const outgoing = (b: ProcessBlock) =>
    graph.edges.filter((e) => e.from === b.id);
  const incoming = (b: ProcessBlock) =>
    graph.edges.filter((e) => e.to === b.id);
  const invalid = (role: MaterialRole, guidance: string): PurchasePath => ({
    issue: (roles.get(role)?.name ?? "Material flow") + " · " + guidance,
  });
  const first = roles.get("open");
  const purchase = roles.get("purchase");
  if (!first || !purchase)
    return invalid(
      "open",
      "Connect the open purchase decision and purchase order.",
    );
  const path = (from: MaterialRole, to: MaterialRole, when?: string) => {
    const a = roles.get(from);
    const b = roles.get(to);
    if (!a || !b) return false;
    const edges = outgoing(a);
    return (
      edges.length === (when ? 2 : 1) &&
      edges.some((e) => e.to === b.id && e.when === when && !e.minutes) &&
      incoming(b).length === (to === "await" || to === "reserve" ? 2 : 1)
    );
  };
  if (
    !path("order", "demand") ||
    !path("demand", "inventory") ||
    !path("inventory", "available")
  )
    return invalid(
      "inventory",
      "Connect Order planned → Calculate demand → Inventory → Material available?",
    );
  if (!path("available", "reserve", "yes") || !path("available", "open", "no"))
    return invalid(
      "available",
      "Connect Yes to Reserve material and No to the open purchase check.",
    );
  if (!path("open", "await", "yes") || !path("purchase", "await"))
    return invalid("open", "Connect Yes and Purchase order to Await delivery.");
  if (
    !path("await", "arrived") ||
    !path("arrived", "receipt") ||
    !path("putaway", "reserve")
  )
    return invalid(
      "await",
      "Connect delivery to Goods receipt and Putaway to Reserve material.",
    );
  const issue = inventoryServiceIssue(graph, roles);
  if (issue) return { issue };
  // These are ledger lookups, not scheduled work. Explicitly surface work
  // attached to the wrong side of a service boundary instead of losing it.
  for (const role of [
    "order",
    "demand",
    "inventory",
    "available",
    "open",
    "await",
    "arrived",
  ] as const) {
    const b = roles.get(role)!;
    if (
      b.minutes ||
      b.maxMinutes ||
      b.inputRequired ||
      (b.kind === "wait" && b.signal) ||
      b.people ||
      b.assetId ||
      b.states?.length ||
      b.times?.length ||
      b.durationDistribution ||
      b.hold
    )
      return invalid(
        role,
        "Move timed work and extra prerequisites to a purchase approval, receiving or supply activity.",
      );
  }
  return approvalGraph(graph, first, purchase, outgoing, invalid);
}

function approvalGraph(
  graph: ProcessGraph,
  first: ProcessBlock,
  purchase: ProcessBlock,
  outgoing: (b: ProcessBlock) => ProcessEdge[],
  invalid: (role: MaterialRole, guidance: string) => PurchasePath,
): PurchasePath {
  const trigger = outgoing(first).find((e) => e.when === "no");
  if (!trigger || holdsLot(purchase))
    return invalid("open", "Connect No to Purchase order.");
  const byId = new Map(graph.blocks.map((b) => [b.id, b]));
  const ids = new Set([trigger.to]);
  for (const id of ids) {
    const b = byId.get(id);
    if (
      !b ||
      (b.flowRole && b !== purchase) ||
      b.kind === "transport" ||
      b.inputRequired
    )
      return invalid(
        "open",
        "Connect No to Purchase order through approval steps without physical material transfers.",
      );
    if (b === purchase) continue;
    const next = outgoing(b);
    if (holdsLot(b) && next.length)
      return invalid(
        "purchase",
        b.name + " · A purchase hold must be a terminal step.",
      );
    if (!next.length && !holdsLot(b))
      return invalid(
        "purchase",
        b.name + " · Continue to Purchase order or mark this exit as a hold.",
      );
    for (const e of next) ids.add(e.to);
  }
  if (!ids.has(purchase.id))
    return invalid(
      "open",
      "Connect No to Purchase order. Only confirmed purchases may skip it.",
    );

  // No second entry is allowed. In particular a free-standing Read feeding
  // a decision could otherwise order material even on a covered demand.
  const edges: ProcessEdge[] = [];
  let inputIndex = 0;
  for (const e of graph.edges) {
    if (!ids.has(e.to)) continue;
    if (e !== trigger && !ids.has(e.from))
      return invalid(
        "purchase",
        byId.get(e.to)!.name +
          " · Connect every approval input to the No branch. Use a split for parallel inputs.",
      );
    if (e.people && !e.owner && e.kind !== "material")
      return invalid(
        "purchase",
        "Assign a department to the staffed approval handover.",
      );
    if (e === trigger) inputIndex = edges.length;
    else edges.push(e);
  }

  const conflict = conflictingRelease(graph, trigger.to, purchase.id);
  if (conflict)
    return invalid(
      "purchase",
      conflict +
        " · Join parallel approvals before deciding whether to purchase or hold.",
    );

  if (
    ids.size === 1 &&
    !trigger.minutes &&
    !purchase.minutes &&
    !purchase.people &&
    !purchase.times?.length &&
    !purchase.assetId &&
    !purchase.signal
  )
    return {};
  const blocks = graph.blocks
    .filter((b) => ids.has(b.id))
    .map((b): ProcessBlock =>
      inheritsPurchasing(b) ? { ...b, owner: "Purchasing" } : b,
    );
  if (trigger.minutes) {
    // The trigger has already evaluated to No. Keep its handover in this
    // service so its owner, duration and resource contention are preserved.
    const groups = new Set(graph.groups.map((g) => g.id));
    let i = 0,
      id: string;
    do id = "purchase-input-" + ++i;
    while (byId.has(id) || groups.has(id));
    blocks.unshift({ id, name: "Uncovered demand", kind: "event" });
    edges.splice(inputIndex, 0, { ...trigger, from: id, when: undefined });
  }
  return {
    approval: {
      releaseBlock: purchase.id,
      graph: {
        groups: graph.groups,
        blocks,
        edges,
        resources: graph.resources?.filter((r) =>
          blocks.some(
            (b) => b.assetId === r.id || b.alternatives?.includes(r.id),
          ),
        ),
      },
    },
  };
}
