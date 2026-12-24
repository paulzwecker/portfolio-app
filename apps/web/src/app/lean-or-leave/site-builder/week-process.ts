import { MAX_PROCESS_SEED } from "./week-model";
import { isMachine, type Site } from "./model";
import { effectiveBlock } from "./process-v7-validation";
import type {
  WeekPlan,
  ProcessBinding,
  WeekOrder,
  ProductionRoute,
} from "./week-model";
import { groupTrial } from "./group-trial";
import { validateProcess, type ProcessGraph } from "./process-v7";
import { workflowProduct } from "./werk-process";
import { weekRoutes } from "./week-routes";

type Inspection = {
  graph?: ProcessGraph;
  productId?: string;
  releaseBlock?: string;
  issues: string[];
  exits: { id: string; name: string }[];
};

// Group tests create temporary boundary blocks in drawing order. The order
// book must still point to the same output after another port is added.
export function inspectProcess(
  site: Site,
  binding: ProcessBinding,
  route?: ProductionRoute,
): Inspection {
  const model = site.workflows?.find((m) => m.id === binding.modelId);
  const fail = (message: string) => ({ issues: [message], exits: [] });
  if (!model) return fail("Process model missing. Select a saved process.");
  const { groupId, releaseId, seed, deliveryId } = binding;
  if (
    groupId !== undefined &&
    (!groupId || !model.graph.groups.some((g) => g.id === groupId))
  )
    return fail("The selected process group no longer exists.");
  const part = groupId ? groupTrial(model.graph, groupId) : undefined;
  const graph = part?.graph ?? model.graph;
  const issues = validateProcess(site, graph);
  const boundary = new Map<string, string>();
  if (part) {
    const inside = new Set(graph.blocks.map((b) => b.id));
    model.graph.edges
      .filter((e) => inside.has(e.from) && !inside.has(e.to))
      .forEach((e, i) => {
        const port = part.outputs[i];
        if (port)
          boundary.set(
            port.id,
            "out:" + JSON.stringify([e.from, e.to, e.when]),
          );
      });
  }
  const terminals = graph.blocks.filter(
    (b) => !graph.edges.some((e) => e.from === b.id),
  );
  const exits = terminals.map(({ id, name }) => ({
    id: boundary.get(id) ?? id,
    name,
  }));
  const releaseBlock =
    terminals[exits.findIndex((e) => e.id === releaseId)]?.id;
  if (!exits.length) issues.push("Add a terminal step for release.");
  else if (releaseId && !releaseBlock)
    issues.push("Select a valid release step.");
  if (
    new Set(exits.map((e) => e.id)).size !== exits.length ||
    exits.some((e) => e.id.length > 600)
  )
    issues.push(
      "The release outputs cannot be identified uniquely. Use a smaller group.",
    );
  if (
    seed !== undefined &&
    (!Number.isInteger(seed) || seed < 1 || seed > MAX_PROCESS_SEED)
  )
    issues.push("Use a whole seed from 1 to 2,147,483,647.");
  if (
    deliveryId !== undefined &&
    (binding.stage !== "receiving" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(deliveryId))
  )
    issues.push(
      "Use a receiving lot code of up to 64 letters, digits, dots, underscores or hyphens, starting with a letter or digit.",
    );
  const productId =
    route?.upper.product.id ??
    model.productId ??
    (model.routeId
      ? workflowProduct(model, weekRoutes(site).routes)
      : undefined);
  if (
    (model.routeId && !productId) ||
    (productId && !site.products.some((p) => p.id === productId))
  )
    issues.push("The product for this model is missing.");
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const senders = new Set(
    graph.blocks
      .filter((b) => b.kind === "message" || b.kind === "event")
      .map((b) => b.signal?.trim()),
  );
  for (const original of graph.blocks) {
    const block = effectiveBlock(graph, original);
    const asset = assets.get(block.assetId ?? "");
    if (
      asset &&
      isMachine(asset) &&
      (binding.stage !== "delivery" || asset.kind === "rewinder")
    ) {
      issues.push(
        block.name +
          " · Select an inspection group without production equipment. The route schedules machine work separately.",
      );
      break;
    }
    if (
      (block.kind === "transport"
        ? [block.from, block.to, block.assetId]
        : [block.assetId]
      ).some((id) => {
        const a = assets.get(id ?? "");
        return (
          a && (a.kind === "freezer" || a.kind === "cold" || a.place?.machineId)
        );
      })
    ) {
      issues.push(
        block.name +
          " · Cold storage and machine buffers are scheduled by the production route. Choose a group outside the cold chain.",
      );
      break;
    }
    const signals = [
      block.kind === "wait" ? block.signal : undefined,
      ...(block.states ?? []).map((s) => s.signal),
    ];
    for (const signal of signals)
      if (signal?.trim() && !senders.has(signal.trim()))
        issues.push(
          block.name + " · Missing weekly sender for " + signal.trim() + ".",
        );
  }
  return { graph, productId, issues, exits, releaseBlock };
}

// Reuse an incoming lot only when the rule and its physical bindings match.
// A shared definition has stable member keys even across different products.
function receiptKey(site: Site, b: ProcessBinding, checked: Inspection) {
  const model = site.workflows!.find((m) => m.id === b.modelId)!;
  const root = model.graph.groups.find((g) => g.id === b.groupId);
  const shared = root?.shared;
  const exit = shared?.members.find((m) => m.id === b.releaseId);
  const context = checked.graph?.blocks.some(
    (x) =>
      x.condition === "warm" ||
      x.condition === "product" ||
      x.states?.some(
        (s) => s.condition === "warm" || s.condition === "product",
      ),
  );
  const identity =
    shared && exit
      ? [
          shared.componentId,
          exit.key,
          (shared.bindings ?? [])
            .map((x) => [x.key, x.materialId, x.to])
            .sort(([a], [b]) => a!.localeCompare(b!)),
        ]
      : [b.modelId, b.groupId, b.releaseId];
  return JSON.stringify([
    identity,
    context ? checked.productId : undefined,
    b.seed ?? 1,
  ]);
}

export function processIssues(site: Site, plan: WeekPlan) {
  return compileProcesses(site, plan).issues;
}

export type ProcessSchedule = Map<
  WeekOrder,
  {
    graph: ProcessGraph;
    productId?: string;
    releaseBlock: string;
    materials: Set<string>;
  }
>;

export function compileProcesses(
  site: Site,
  plan: WeekPlan,
  choices?: ProductionRoute[],
) {
  const models: ProcessSchedule = new Map();
  if (!plan.orders.some((o) => o.process)) return { models, issues: [] };
  if (!choices) {
    const { routes, sales } = weekRoutes(site);
    choices = [...routes, ...sales];
  }
  const byRoute = new Map(choices.map((r) => [r.id, r]));
  const receipts = new Map<string, string>();
  const pools = new Map<string, number>();
  const problems = plan.orders.flatMap((order) => {
    const binding = order.process;
    if (!binding) return [];
    const route = byRoute.get(order.routeId);
    const checked = inspectProcess(site, binding, route);
    const { issues, graph } = checked;
    if (binding.stage !== "delivery" && !route)
      issues.push("Check the production route for this process.");
    const materials = new Set<string>();
    if (graph && binding.stage === "receiving" && route) {
      const ids = new Set(
        route.upper.mixRecipe.inputs.map((i) => i.materialId),
      );
      for (const b of graph.blocks) {
        const id = effectiveBlock(graph, b).materialId;
        if (!id) continue;
        if (!ids.has(id))
          issues.push(
            b.name + " · Select an incoming material used by this recipe.",
          );
        else materials.add(id);
      }
    }
    if (!binding.releaseId) issues.push("Choose which step releases the lot.");
    if (
      !["delivery", "receiving", "resin"].includes(binding.stage) ||
      (binding.stage === "delivery"
        ? !!order.routeId ||
          [
            order.target,
            order.tolerance,
            order.filmM,
            order.tapeM,
            order.commitmentId,
          ].some((v) => v !== undefined)
        : !order.routeId)
    )
      issues.push(
        "Choose a delivery or attach the inspection to a production route.",
      );
    for (const r of graph?.resources ?? []) {
      if (pools.has(r.id) && pools.get(r.id) !== r.capacity)
        issues.push(r.name + " · Conflicting capacities for one resource.");
      pools.set(r.id, r.capacity);
    }
    if (binding.deliveryId && !issues.length) {
      const covered = materials.size
        ? [...materials]
        : route!.upper.mixRecipe.inputs.map((i) => i.materialId);
      const key = JSON.stringify([
        receiptKey(site, binding, checked),
        [...new Set(covered)].sort(),
      ]);
      const other = receipts.get(binding.deliveryId);
      if (other && other !== key)
        issues.push(
          "Receiving lot " +
            binding.deliveryId +
            " needs the same process, materials, release and seed on every use.",
        );
      receipts.set(binding.deliveryId, key);
    }
    if (!issues.length && graph && checked.releaseBlock)
      models.set(order, {
        graph,
        productId: checked.productId,
        releaseBlock: checked.releaseBlock,
        materials,
      });
    return issues.map((message) => order.id + " · " + message);
  });
  return { models, issues: problems };
}
