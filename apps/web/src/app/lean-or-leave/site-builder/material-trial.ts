import { hierarchy } from "./v7-editor-layout";
import { lotFacts, receiptCounter } from "./receipt-rule";
import { compareValues, type ProcessFacts } from "./process-data";
import { simulateInventory } from "./inventory-ledger";
import { materialChains, materialRoute } from "./material-flow";
import type { Product, Site } from "./model";
import type { ProcessGraph } from "./process-v7";

export type ReceiptChoices = {
  inventoryId: string;
  material: string;
  lots: { id: string; name: string; facts: ProcessFacts }[];
};

// A standalone request starts at minute zero. Shift the purchasing window
// to this origin, retaining absolute dates for already confirmed deliveries.
// The calendar runs one receiving graph per physical lot. This trial follows
// the aggregate demand through one check, after every required input arrives.
export function materialTrial(
  site: Site,
  graph: ProcessGraph,
  product?: Product,
  choices?: Map<string, ReceiptChoices>,
) {
  const values = new Map<
    string,
    {
      outcome?: boolean;
      arrival?: number;
      purchase?: { commitAt: number; transitMinutes: number };
      reason?: string;
      facts?: ProcessFacts;
    }
  >();
  if (!graph.blocks.some((b) => b.flowRole === "inventory")) return values;
  const route = materialRoute(graph, site, product?.id);
  const inputs = route
    ? Object.values(route).flatMap((r) => r.inputs)
    : (product?.steps.flatMap((s) => s.inputs) ?? []);
  const all = materialChains(graph);
  const tree = hierarchy(graph);
  const chains = graph.blocks
    .filter((b) => b.flowRole || b.read)
    .map((b) => ({
      block: b,
      inventory: all.get(b.id)?.inventory,
    }));
  // Share each stock pool between all simultaneous demands in this drawing.
  const pools = new Map<string, typeof graph.blocks>();
  for (const inventory of graph.blocks) {
    if (inventory.flowRole !== "inventory") continue;
    const key = JSON.stringify([inventory.materialId, inventory.to]);
    const pool = pools.get(key) ?? [];
    pool.push(inventory);
    pools.set(key, pool);
  }
  for (const blocks of pools.values()) {
    const { materialId, to } = blocks[0];
    const material = site.materials?.find((m) => m.id === materialId);
    if (!material || !to) continue;
    const required =
      inputs
        .filter(
          (i) =>
            i.materialId === materialId &&
            i.unit.toLowerCase() === material.unit.toLowerCase(),
        )
        .reduce((sum, i) => sum + i.amount, 0) || material.quantity;
    const requests = blocks.map((b) => {
      const quantity = b.amount ?? required;
      return {
        material: { ...material, deliveryLeadDays: 0 },
        need: 0,
        quantity,
        uses: [{ operation: b.id, amount: quantity }],
      };
    });
    const scoped: Site = {
      ...site,
      inventory: site.inventory?.filter(
        (p) => p.materialId === materialId && p.locationId === to,
      ),
    };
    const plan = simulateInventory(scoped, requests, undefined, to);
    const count = receiptCounter();
    const policy = scoped.inventory?.[0];
    const incoming = plan.lots.filter((l) => l.source !== "stock");
    const receipts = new Map(incoming.map((l) => [l.id, count(policy, l)]));
    const lots = new Map(plan.lots.map((lot) => [lot.id, lot]));
    let onHand = plan.lots.find((lot) => lot.source === "stock")?.quantity ?? 0;
    const amount = (quantity: number) =>
      Number(quantity.toFixed(5)) + " " + material.unit;
    for (const { quantity, uses } of requests) {
      const id = uses[0].operation;
      const shares = plan.reservations.get(id) ?? [];
      const buy =
        plan.lines.find((l) => l.shares.some((r) => r.operation === id))
          ?.containers ?? 0;
      const available = shares.every(
        (s) => lots.get(s.lotId)?.source === "stock",
      );
      const deliveries = incoming.filter((l) =>
        shares.some((s) => s.lotId === l.id),
      );
      const buyLot = deliveries.find((l) => l.source === "purchase");
      const reserved = shares.reduce((n, s) => n + s.amount, 0);
      // The isolated receipt test can also inspect confirmed deliveries
      // without current demand. All reads in one service use the same lot.
      const options: ReceiptChoices | undefined =
        choices && incoming.length
          ? {
              inventoryId: id,
              material: material.name,
              lots: incoming.map((lot) => {
                const receipt = receipts.get(lot.id)!;
                return {
                  id: lot.id,
                  name: [
                    lot.reference ?? "New purchase",
                    amount(lot.quantity),
                    receipt.supplierId,
                    "#" + receipt.facts.deliveryNumber,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  facts: { ...lotFacts(lot, onHand), ...receipt.facts },
                };
              }),
            }
          : undefined;
      const at = Math.max(0, plan.available.get(id)?.at ?? 0);
      for (const { block, inventory } of chains) {
        if (inventory?.id !== id) continue;
        const role = block.flowRole;
        if (block.read) {
          const chain = all.get(id);
          const groupIds = new Set(tree.path(block.groupId).map((g) => g.id));
          const inbound =
            !!chain?.receiving && groupIds.has(chain.receiving.id);
          const supply =
            !!chain?.pick?.groupId && groupIds.has(chain.pick.groupId);
          let facts: ProcessFacts;
          if (inbound) {
            if (options) choices?.set(block.id, options);
            // The product trial follows only the lots supplying this order.
            // Never use the first truck's inspection for another truck.
            facts =
              deliveries.length === 1
                ? {
                    ...lotFacts(deliveries[0], onHand),
                    ...receipts.get(deliveries[0].id)!.facts,
                  }
                : {
                    materialId: material.id,
                    inventory: onHand,
                    needsDelivery: deliveries.length > 1,
                  };
          } else if (supply) {
            facts = {
              materialId: material.id,
              demand: quantity,
              reserved,
              inventory: onHand,
              lotQuantity:
                shares.length === 1
                  ? lots.get(shares[0].lotId)?.quantity
                  : undefined,
            };
          } else {
            facts = {
              ...(buyLot
                ? lotFacts(buyLot, onHand, quantity)
                : {
                    materialId: material.id,
                    demand: quantity,
                    reserved,
                    inventory: onHand,
                  }),
              supplierQualified: Number(!!policy?.suppliers?.[0]?.qualified),
            };
          }
          values.set(block.id, { facts });
        }
        if (role === "available") values.set(block.id, { outcome: available });
        if (role === "open") values.set(block.id, { outcome: !buy });
        if (role === "reorder")
          values.set(block.id, {
            outcome: compareValues(onHand, "lte", Number(block.value ?? 0)),
          });
        if (role === "await") {
          const timing = buyLot?.purchase;
          // The ledger already included one delay draw. Keep it with the
          // supplier journey so that late approval shifts the whole shipment.
          values.set(block.id, {
            arrival: at,
            ...(buyLot &&
              timing && {
                purchase: {
                  commitAt: timing.commitAt - timing.requestAt,
                  transitMinutes: buyLot.arrival - timing.commitAt,
                },
              }),
          });
        }
        if (role === "purchase")
          values.set(block.id, {
            reason: buy + " × " + amount(material.quantity),
          });
        if (role === "inventory")
          values.set(block.id, {
            reason: material.name + " · " + amount(onHand) + " on hand",
          });
        if (role === "demand" || role === "reserve" || role === "issue")
          values.set(block.id, {
            reason: material.name + " · " + amount(quantity),
          });
      }
      onHand = Math.max(0, onHand - quantity);
    }
  }
  return values;
}
