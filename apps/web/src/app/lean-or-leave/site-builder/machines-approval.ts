import { qualifyGroup } from "./machines";
import { type Asset, type Site } from "./model";
import { outputLabel, qualificationGroups } from "./recipe-groups";
import { storedRecipe } from "./recipes";
import { planningRoutes } from "./week-defaults";
import type { WeekPlan } from "./week-model";

type Group = ReturnType<typeof qualificationGroups>[number];

// Restoring a delivery permission must be explicit. Only offer it when
// replaying the exact last removal reproduces today's products and recipes.
function priorApproval(
  site: Site,
  machine: Asset,
  group: Group,
  previous?: Site,
) {
  const source = previous?.assets.find((a) => a.id === machine.id);
  if (!previous || !source || source.kind !== machine.kind) return;
  const rows = qualificationGroups(previous, source).find(
    (g) =>
      g.length === group.length &&
      g.every(
        ({ product, step }, i) =>
          step.machines.includes(machine.id) &&
          product.id === group[i].product.id &&
          step.id === group[i].step.id,
      ),
  );
  if (!rows) return;
  const removed = qualifyGroup(previous, source, rows, false);
  if (
    JSON.stringify(removed.products) !== JSON.stringify(site.products) ||
    JSON.stringify(removed.assets) !== JSON.stringify(site.assets)
  )
    return;
  return { ...site, products: previous.products, assets: previous.assets };
}

export function previewApproval(
  site: Site,
  machine: Asset,
  group: Group,
  enable: boolean,
  plan?: WeekPlan,
  previous?: Site,
) {
  const restored = enable
    ? priorApproval(site, machine, group, previous)
    : undefined;
  const next = restored ?? qualifyGroup(site, machine, group, enable);
  const target = enable
    ? next.assets.find((a) => a.id === machine.id)!
    : machine;
  const changed = group.filter(
    (g) => g.step.machines.includes(machine.id) !== enable,
  );
  const recipes = [
    ...new Set(
      changed.map(({ product, step }) =>
        storedRecipe(target, product.id, step.id),
      ),
    ),
  ].filter((r) => r !== undefined);
  const pairs = (s: Site) =>
    s.products.reduce(
      (n, p) => n + p.links.reduce((sum, link) => sum + link.pairs.length, 0),
      0,
    );
  const before = new Set(planningRoutes(site).routes.map((r) => r.id));
  const after = new Set(planningRoutes(next).routes.map((r) => r.id));
  const orders = plan?.orders
    .filter((o) => before.has(o.routeId) !== after.has(o.routeId))
    .map((o) => o.id);
  return {
    action: !enable
      ? "Remove approval"
      : restored
        ? "Restore approval"
        : "Approve material",
    material: outputLabel(site, group[0].step),
    operations: changed.length,
    recipes,
    permissions: Math.abs(pairs(site) - pairs(next)),
    before: before.size,
    after: after.size,
    orders,
    next,
  };
}
