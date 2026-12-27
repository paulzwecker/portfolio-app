import { simulateInventory } from "./inventory-ledger";
import { materialChains, materialRoute } from "./material-flow";
import type { Product, Site } from "./model";
import type { ProcessGraph } from "./process-v7";

// One order in isolation. Unlike a dated weekly booking, its purchase is due
// at trial start. A confirmed delivery keeps its date relative to day zero.
// The calendar runs one receiving graph per physical lot. This trial follows
// the aggregate demand through one check, after every required input arrives.
export function materialTrial(
  site: Site,
  graph: ProcessGraph,
  product?: Product,
) {
  const values = new Map<
    string,
    { outcome?: boolean; arrival?: number; reason?: string }
  >();
  if (!graph.blocks.some((b) => b.flowRole === "inventory")) return values;
  const route = materialRoute(graph, site, product?.id);
  const inputs = route
    ? Object.values(route).flatMap((r) => r.inputs)
    : (product?.steps.flatMap((s) => s.inputs) ?? []);
  const all = materialChains(graph);
  const chains = graph.blocks
    .filter((b) => b.flowRole)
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
    if (!material) continue;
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
      assets: site.assets.filter((a) => a.id === to),
      inventory: site.inventory?.filter(
        (p) => p.materialId === materialId && p.locationId === to,
      ),
    };
    const plan = simulateInventory(scoped, requests);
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
      const at = Math.max(0, plan.available.get(id)?.at ?? 0);
      for (const { block, inventory } of chains) {
        if (inventory?.id !== id) continue;
        const role = block.flowRole;
        if (role === "available") values.set(block.id, { outcome: available });
        if (role === "open") values.set(block.id, { outcome: !buy });
        if (role === "reorder")
          values.set(block.id, { outcome: onHand <= Number(block.value ?? 0) });
        if (role === "await") values.set(block.id, { arrival: at });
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
