import { planningRoutes } from "./week-defaults";
import { MAX_BATCHES, MAX_PROCESS_SEED, type WeekPlan } from "./week-model";
import { compileProcesses } from "./week-process";
import type { WeekStudy } from "./week-study";

type Inputs = Pick<WeekStudy, "site" | "plan">;

// A per-batch check may become a rule only by explicit selection. Never
// duplicate a physical delivery or an inventory-managed incoming lot.
export function poolCheckChoices({ site, plan }: Inputs) {
  const { models, issues } = compileProcesses(site, plan);
  if (issues.length) return [];
  const routes = planningRoutes(site).routes;
  const stock = new Set(site.inventory?.map((p) => p.materialId));
  const seen = new Set<string>();
  return plan.orders.flatMap((order) => {
    const source = models.get(order)?.get("receiving");
    if (!source || source.binding.deliveryId) return [];
    const { binding, materials } = source;
    const workflow = site.workflows?.find((w) => w.id === binding.modelId);
    if (!workflow) return [];
    const universal =
      !workflow.routeId &&
      !workflow.productId &&
      !materials.size &&
      plan.orders.every((o) => {
        const b = models.get(o)?.get("receiving")?.binding;
        return (
          b &&
          !b.deliveryId &&
          b.modelId === binding.modelId &&
          b.groupId === binding.groupId &&
          b.releaseId === binding.releaseId
        );
      });
    const eligible = routes.filter(
      (r) =>
        (universal || r.id === order.routeId) &&
        !(materials.size
          ? [...materials].some((id) => stock.has(id))
          : r.upper.mixRecipe.inputs.some(
              (input) => input.materialId && stock.has(input.materialId),
            )),
    );
    if (!eligible.length) return [];
    const scope = universal ? "all eligible routes" : order.routeId;
    const key = JSON.stringify([
      binding.modelId,
      binding.groupId,
      binding.releaseId,
      scope,
    ]);
    if (seen.has(key)) return [];
    seen.add(key);
    return [
      {
        id: order.id,
        name: workflow.name + " · " + scope + " · from " + order.id,
        binding,
        routes: new Set(eligible.map((r) => r.id)),
      },
    ];
  });
}

export function poolRule(study: Inputs, id: string) {
  const rule = poolCheckChoices(study).find((c) => c.id === id);
  if (!rule)
    throw Error(
      "Select an eligible receiving check for new orders from the pool.",
    );
  return rule;
}

export function inspectFutureOrders(
  plans: WeekPlan[],
  rule: ReturnType<typeof poolRule>,
) {
  // Allocate separate physical streams before any planner moves. A change
  // to release order must never change the sample taken for a customer.
  const stride = Math.floor(MAX_PROCESS_SEED / (52 * MAX_BATCHES));
  return plans.map((p, week) =>
    week === 0
      ? p
      : {
          ...p,
          orders: p.orders.map((o, index) => {
            if (
              o.process ||
              o.additionalProcesses ||
              !rule.routes.has(o.routeId)
            )
              return o;
            const seed =
              1 +
              (((rule.binding.seed ?? 1) -
                1 +
                stride * (week * MAX_BATCHES + index)) %
                MAX_PROCESS_SEED);
            return { ...o, process: { ...rule.binding, seed } };
          }),
        },
  );
}
