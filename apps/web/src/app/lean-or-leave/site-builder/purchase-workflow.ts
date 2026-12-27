import { materialChains, type MaterialRole } from "./material-flow";
import type { ProcessBlock, ProcessGraph } from "./process-v7";

// A generic step added to the purchase path belongs to Purchasing by default.
// Explicit departments and qualified machine tasks retain their own staffing.
export function leadsToPurchase(graph: ProcessGraph, block: ProcessBlock) {
  if (
    block.flowRole ||
    !["activity", "message", "wait"].includes(block.kind) ||
    block.assetId ||
    block.skillId ||
    !graph.blocks.some((b) => b.flowRole === "purchase")
  )
    return false;
  const destinations = new Map<string, string | undefined>();
  for (const e of graph.edges)
    destinations.set(e.from, destinations.has(e.from) ? undefined : e.to);
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  let next = block;
  for (let i = 0; i < graph.blocks.length; i++) {
    const target = blocks.get(destinations.get(next.id) ?? "");
    if (!target) return false;
    if (target.flowRole) return target.flowRole === "purchase";
    next = target;
  }
  return false;
}

type PurchasePath = {
  issue?: string;
  approval?: { graph: ProcessGraph; releaseBlock: string };
};

// The ledger owns quantities and decisions. A visual branch may never issue
// missing stock or purchase against a covered demand. Compile the user's
// serial approval path for the same process engine as the single trial.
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
  const chain: ProcessBlock[] = [];
  let edge = outgoing(first).find((e) => e.when === "no");
  if (edge?.minutes)
    return invalid(
      "open",
      "Use an activity on the No branch for approval work.",
    );
  while (
    edge &&
    edge.to !== purchase.id &&
    chain.length < graph.blocks.length
  ) {
    const target = edge.to;
    const b = graph.blocks.find((b) => b.id === target);
    if (
      !b ||
      b.flowRole ||
      !["activity", "message", "wait"].includes(b.kind) ||
      incoming(b).length !== 1 ||
      outgoing(b).length !== 1 ||
      b.hold ||
      b.inputRequired
    )
      return invalid(
        "open",
        "Connect No to Purchase order, optionally through a sequence of approval activities.",
      );
    chain.push(b);
    edge = outgoing(b)[0];
    if (edge.people && !edge.owner && edge.kind !== "material")
      return invalid(
        "purchase",
        "Assign a department to the staffed approval handover.",
      );
  }
  if (
    edge?.to !== purchase.id ||
    incoming(purchase).length !== 1 ||
    purchase.hold
  )
    return invalid(
      "open",
      "Connect No to Purchase order. Only confirmed purchases may skip it.",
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
  // Inside each service the editor controls the steps and branches. A
  // disconnected issue or putaway would otherwise start at time zero.
  function connected(from: MaterialRole, to: MaterialRole) {
    const start = roles.get(from);
    const finish = roles.get(to);
    if (!start || !finish) return false;
    const seen = new Set([start.id]);
    for (const id of seen) {
      if (id === finish.id) return true;
      for (const edge of graph.edges) if (edge.from === id) seen.add(edge.to);
    }
    return false;
  }
  if (!connected("receipt", "putaway"))
    return invalid("receipt", "Reconnect the receiving path through Putaway.");
  if (
    !connected("reserve", "released") ||
    !connected("released", "pick") ||
    !connected("pick", "issue") ||
    !connected("issue", "ready")
  )
    return invalid(
      "reserve",
      "Connect the reservation through order release, pick and issue to the material-ready event.",
    );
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
  if (
    !chain.length &&
    !purchase.minutes &&
    !purchase.people &&
    !purchase.assetId &&
    !purchase.signal
  )
    return {};
  chain.push(purchase);
  const ids = new Set(chain.map((b) => b.id));
  return {
    approval: {
      releaseBlock: purchase.id,
      graph: {
        groups: [],
        blocks: chain.map((b) => ({ ...b, groupId: undefined })),
        edges: graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to)),
        resources: graph.resources?.filter((r) =>
          chain.some((b) => b.assetId === r.id),
        ),
      },
    },
  };
}
