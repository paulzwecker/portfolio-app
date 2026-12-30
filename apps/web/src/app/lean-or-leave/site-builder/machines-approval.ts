import { qualifyGroup, requiredKg } from "./machines";
import {
  uid,
  type Asset,
  type Material,
  type Product,
  type Site,
  type Step,
} from "./model";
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

export function mixerOutputIssue(machine: Asset, output: Material) {
  if (output.unit.trim().toLowerCase() !== "kg")
    return (
      output.name +
      " uses " +
      output.unit +
      ". Check the container quantity and set the unit to kg in Materials."
    );
  if (
    !Number.isFinite(machine.capacity) ||
    machine.capacity < 0.01 ||
    machine.capacity > 1_000_000 ||
    machine.capacity + 1e-8 < requiredKg(machine)
  )
    return "Check the maximum batch size against the existing recipes.";
}

// Approvals live on operations. Stage just that operation for review before a
// recipe exists. Future mixers use the existing group for this same material.
export function previewMixerOutput(
  site: Site,
  machine: Asset,
  outputId: string,
  plan?: WeekPlan,
) {
  const output = site.materials?.find((m) => m.id === outputId);
  if (
    !output ||
    machine.kind !== "mixer" ||
    site.recipeVersion !== 6 ||
    !site.assets.includes(machine)
  )
    throw Error("Choose an existing mixer and output material.");
  const issue = mixerOutputIssue(machine, output);
  if (issue) throw Error(issue);
  if (
    qualificationGroups(site, machine).some(
      (g) => g[0].step.outputMaterialId === outputId,
    )
  )
    throw Error("Use the existing material approval.");
  const step: Step = {
    id: uid(),
    name: "Mix " + output.name,
    kind: "mixer",
    outputMaterialId: output.id,
    machines: [],
    inputs: [],
    phases: [],
    rework: [],
  };
  const product: Product = {
    id: uid(),
    name: output.name,
    steps: [step],
    links: [],
  };
  const staged = { ...site, products: [...site.products, product] };
  return {
    ...previewApproval(staged, machine, [{ product, step }], true, plan),
    newOperation: step.name,
  };
}
