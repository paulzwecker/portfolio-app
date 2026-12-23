import { filmDemand, pairsForBatch, routeForOrder } from "./commitment";
import { containersPerSlot, deliveryLeadDays } from "./material-policy";
import type { Material, Recipe, Site } from "./model";
import { planningRoutes, weekPlan } from "./week-defaults";
import { isSale, type WeekPlan } from "./week-model";

const DAY = 1440;
type Requirement = { material: Material; quantity: number; need: number };
export function netRequirements(site: Site, needs: Requirement[]) {
  const available = new Map<string, number>();
  for (const asset of site.assets) {
    const place = asset.place;
    const id = place?.materialId;
    // Occupied is a slot count. Mixed locations have no allocation by material.
    if (!id || !place || (place.materialIds?.length ?? 0) > 1) continue;
    const m = site.materials?.find((m) => m.id === id);
    if (m)
      available.set(
        id,
        (available.get(id) ?? 0) +
          place.occupied * m.quantity * containersPerSlot(m),
      );
  }
  const lines = [...needs]
    .sort((a, b) => a.need - b.need)
    .flatMap(({ material, quantity, need }) => {
      const days = deliveryLeadDays(site, material);
      if (days === undefined || quantity <= 0) return [];
      const stock = available.get(material.id) ?? 0;
      const deficit = (quantity - stock) / material.quantity;
      const containers = Math.max(0, Math.ceil(deficit - 1e-9));
      const slots = Math.ceil(containers / containersPerSlot(material));
      const remaining = Math.max(
        0,
        stock + containers * material.quantity - quantity,
      );
      available.set(material.id, remaining);
      return [
        {
          material,
          quantity,
          need,
          stock,
          containers,
          slots,
          remaining,
          arrival: need - days * DAY,
        },
      ];
    });
  return lines.sort(
    (a, b) =>
      a.arrival - b.arrival ||
      a.material.name.localeCompare(b.material.name, "en"),
  );
}

// Use the same order-specific recipes, paper side and roll counts as the weekly
// engine. Order release is the planned need date for all its purchased inputs.
export function procurementPlan(site: Site, plan?: WeekPlan) {
  const { routes } = planningRoutes(site);
  const orders = (plan ?? weekPlan(routes)).orders;
  const needs = new Map<string, Requirement>();
  const issues = new Set<string>();
  const catalogue = new Map(site.materials?.map((m) => [m.id, m]));
  for (const order of orders) {
    const base = routes.find((r) => r.id === order.routeId);
    const route = base && routeForOrder(base, order);
    if (!route) {
      issues.add(order.id + " · Check route and lengths");
      continue;
    }
    function add(recipe: Recipe, count: number) {
      for (const row of recipe.inputs) {
        const material = row.materialId && catalogue.get(row.materialId);
        if (
          !material ||
          row.unit.trim().toLowerCase() !== material.unit.trim().toLowerCase()
        ) {
          issues.add(row.name + " · Check material and unit");
          continue;
        }
        const key = JSON.stringify([order.release, material.id]);
        const quantity = (needs.get(key)?.quantity ?? 0) + row.amount * count;
        needs.set(key, { material, quantity, need: order.release });
      }
    }
    add(route.upper.mixRecipe, order.batches);
    if (isSale(route)) continue;
    const { pairs, rolls, length } = filmDemand(route);
    let sets = 0;
    for (let i = 0; i < order.batches; i++)
      sets += pairsForBatch(order, pairs, rolls * length, i);
    add(route.upper.filmRecipe, sets);
    add(route.lower.filmRecipe, sets);
    add(route.tapeRecipe, sets);
    add(route.slitRecipe, sets * rolls);
  }
  const lines = netRequirements(site, [...needs.values()]);
  return { lines, issues: [...issues], orders: orders.length };
}
