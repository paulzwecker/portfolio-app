import { stagedCharges, type StagedCharges } from "./staged-charges";
import { downstreamSteps, upstreamSteps } from "./process-reservations";
import { DemandTotal, demandReached } from "./demand-quantity";
import { isPreparation, preparationSupply, supplyLinks } from "./cargo-stock";
import {
  MAX_PROCESS_SEED,
  orderProcesses,
  processStages,
  productionProcessStages,
} from "./week-model";
import { isPlace, transferLocation } from "./places";
import { isMachine, type Site } from "./model";
import { effectiveBlock } from "./process-v7-validation";
import type {
  WeekPlan,
  ProcessBinding,
  WeekOrder,
  ProcessStage,
  ProductionRoute,
} from "./week-model";
import { holdsLot } from "./process-ports";
import { groupTrial, gateBoundaryIssue } from "./group-trial";
import { validateProcess, type ProcessGraph } from "./process-v7";
import { workflowProduct } from "./werk-process";
import { weekRoutes } from "./week-routes";

type Preparation = {
  charges?: StagedCharges;
  required: string[];
  heated: ReadonlySet<string>;
};

type Inspection = {
  graph?: ProcessGraph;
  productId?: string;
  releaseBlock?: string;
  requestIds?: string[];
  preparation?: Preparation;
  issues: string[];
  exits: { id: string; name: string; hold: boolean }[];
};

// A weekly binding represents one lot. Disconnected visits must not share
// completion or quarantine. Sequential modules in the same flow are fine.
function independentVisits(site: Site, graph: ProcessGraph) {
  const visits = new Set(
    site.processComponents?.filter((d) => d.visit).map((d) => d.id),
  );
  const roots = graph.groups.flatMap((g) =>
    g.shared && visits.has(g.shared.componentId)
      ? [g.shared.members[0]?.id]
      : [],
  );
  if (roots.length < 2) return false;
  const neighbours = new Map<string, string[]>();
  for (const { from, to } of [...graph.edges, ...supplyLinks(graph)]) {
    if (!neighbours.has(from)) neighbours.set(from, []);
    if (!neighbours.has(to)) neighbours.set(to, []);
    neighbours.get(from)!.push(to);
    neighbours.get(to)!.push(from);
  }
  const connected = new Set([roots[0]]);
  for (const node of connected)
    for (const neighbour of neighbours.get(node) ?? [])
      connected.add(neighbour);
  return roots.some((id) => !connected.has(id));
}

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
  // A manifest by itself cannot credit a purchase or authorise mixing.
  // A dedicated call-off is scoped to one batch and the physical withdrawals
  // are matched to recipe inputs at compilation below.
  const calls = graph.blocks.filter((b) => b.cargoAction === "supply");
  if (
    binding.stage !== "delivery" &&
    graph.blocks.some((b) => b.cargo) &&
    (binding.stage !== "receiving" ||
      !calls.length ||
      (deliveryId !== undefined && calls.length < 2))
  )
    issues.push(
      "Schedule cargo as a standalone delivery or use a material demand for a single receiving order without a shared delivery ID.",
    );
  if (independentVisits(site, graph))
    issues.push(
      "Select a single visit group per order. Use each order’s release time for its arrival.",
    );
  const boundary = new Map<string, string>();
  if (part) {
    const issue = gateBoundaryIssue(part);
    if (issue) issues.push(issue);
    const inside = new Set(graph.blocks.map((b) => b.id));
    if (
      binding.stage === "receiving" &&
      model.graph.blocks.some(
        (b) =>
          b.cargoAction === "supply" &&
          !inside.has(b.id) &&
          downstreamSteps(model.graph, b.id).some((step) =>
            inside.has(step.id),
          ),
      )
    ) {
      issues.push(
        "Include the upstream material demand in the receiving group. A boundary input cannot deliver stock.",
      );
    }
    if (
      binding.stage === "receiving" &&
      model.graph.blocks.some((b) => {
        if (!isPreparation(b.cargoAction) || inside.has(b.id)) return false;
        const supply = preparationSupply(model.graph, b);
        return supply && inside.has(supply.id);
      })
    )
      issues.push(
        "Keep each demand, its preparation and its return together in the receiving group.",
      );
    if (
      model.graph.edges.some(
        (e) => e.minutes && inside.has(e.from) !== inside.has(e.to),
      )
    )
      issues.push(
        "Move the timed handover inside the selected process group to schedule it once.",
      );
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
  // An ingredient may synchronise another order on a control edge. That
  // instruction never assigns the ingredient or its remainder to that order.
  const operations = graph.blocks.filter((b) => isPreparation(b.cargoAction));
  const returns = new Set(
    operations.filter((b) => b.cargoAction === "return").map((b) => b.id),
  );
  const handovers =
    binding.stage === "receiving" && operations.length
      ? {
          ...graph,
          edges: graph.edges.filter(
            (e) => e.kind === "material" && !returns.has(e.from),
          ),
        }
      : graph;
  const terminals = graph.blocks.filter((b) => {
    if (graph.edges.some((e) => e.from === b.id)) return false;
    if (!calls.length || holdsLot(b)) return true;
    if (binding.stage === "receiving" && returns.has(b.id)) return false;
    // A dock handover cannot be used in place of the production output.
    const prior = new Set([
      b.id,
      ...upstreamSteps(handovers, b.id).map((x) => x.id),
    ]);
    return calls.some((c) => prior.has(c.id));
  });
  const exits = terminals.map((b) => ({
    id: boundary.get(b.id) ?? b.id,
    name: b.name,
    hold: holdsLot(b),
  }));
  const selected = terminals[exits.findIndex((e) => e.id === releaseId)];
  const releaseBlock =
    selected && !holdsLot(selected) ? selected.id : undefined;
  // A shared physical receipt is one graph with disjoint, named outputs.
  // A release may only claim requests actually feeding that output.
  const path =
    releaseBlock &&
    new Set([
      releaseBlock,
      ...upstreamSteps(handovers, releaseBlock).map((b) => b.id),
    ]);
  const requestIds = path
    ? calls.filter((b) => path.has(b.id)).map((b) => b.id)
    : [];
  let preparation: Preparation | undefined;
  if (binding.stage === "receiving" && path && calls.length) {
    // Distinct weighed portions of a single batch can reach separate
    // phases. The recipe and the selected output must agree on the first.
    const charges =
      !deliveryId && requestIds.length === 1 && calls.length > 1
        ? stagedCharges(graph)
        : undefined;
    if (charges) {
      const sequence = route?.upper.mixRecipe.phases.flatMap((p) =>
        p.charge ? [p.charge] : [],
      );
      if (sequence && [...charges.keys()].some((id) => !sequence.includes(id)))
        issues.push(
          "Assign each separately weighed ingredient to a mixer recipe phase.",
        );
      else if (sequence && charges.get(sequence[0])?.exit !== releaseBlock)
        issues.push("Select the release step for the first recipe addition.");
      for (const port of charges.values()) {
        path.add(port.exit);
        for (const b of upstreamSteps(handovers, port.exit)) path.add(b.id);
      }
      requestIds.splice(0, requestIds.length, ...calls.map((b) => b.id));
    }
    const required = operations.filter(
      (b) => path.has(b.id) && !returns.has(b.id),
    );
    if (required.length) {
      const heated = new Set<string>();
      for (const step of required) {
        if (step.cargoAction !== "preheat") continue;
        const material = preparationSupply(graph, step)?.materialId;
        if (material) heated.add(material);
      }
      preparation = {
        required: required.map((b) => b.id),
        heated,
        ...(charges && { charges }),
      };
    }
    for (const call of calls) {
      if (!call.to || !path.has(call.id)) continue;
      const consumer = graph.edges.find(
        (e) => e.from === call.id && e.kind === "material",
      )?.to;
      if (!consumer || !path.has(consumer))
        issues.push(
          call.name +
            " · Choose the material handover or an exit after it. A parallel notification cannot release the order.",
        );
    }
    if (requestIds.length < calls.length && !deliveryId)
      issues.push(
        "Set a shared delivery ID and assign each material output to a different production order.",
      );
    if (deliveryId && requestIds.length === calls.length && calls.length > 1)
      issues.push(
        "A shared delivery needs separate production outputs. Choose an exit for just this order.",
      );
  }
  if (selected && !releaseBlock)
    issues.push(
      selected.name + " puts the lot on hold. Choose a different release step.",
    );
  else if (!exits.some((x) => !x.hold))
    issues.push("Add a terminal step that can release the lot.");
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
    const stations = [block.assetId, ...(block.alternatives ?? [])];
    const stores =
      block.cargoAction === "store" || block.cargoAction === "return";
    if (stores && block.to) {
      // The purchase ledger accounts in material units and has no per-carrier
      // address. Counting that space again here could overbook an entire rack.
      const place = assets.get(block.to);
      if (
        place &&
        site.inventory?.some(
          ({ locationId }) =>
            locationId === place.id ||
            (place.kind === "rack" && place.storage?.parentId === locationId) ||
            (assets.get(locationId)?.kind === "rack" &&
              assets.get(locationId)?.storage?.parentId === place.id),
        )
      ) {
        issues.push(
          block.name +
            " · This location already holds a managed inventory balance. Choose separate receiving storage for identified cargo.",
        );
        break;
      }
    }
    if (
      stations.some((id) => {
        const asset = assets.get(id ?? "");
        return (
          asset &&
          isMachine(asset) &&
          (binding.stage !== "delivery" || asset.kind === "rewinder")
        );
      })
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
        : stores
          ? [...stations, block.to]
          : stations
      ).some((id) => {
        const a = assets.get(id ?? "");
        if (!a) return false;
        // A shared handoff is already scheduled by production, too. Resolve
        // the actual endpoint so another area of a mixed rack stays usable.
        const location =
          block.kind === "transport" && (id === block.from || id === block.to)
            ? transferLocation(
                site,
                a,
                id === block.to ? block.from : block.to,
                block.materialId,
                id === block.to,
              )
            : a;
        return (
          !!location &&
          (location.kind === "freezer" ||
            location.kind === "cold" ||
            isPlace(location.kind) ||
            !!location.place?.machineId)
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
  return {
    graph,
    productId,
    issues,
    exits,
    releaseBlock,
    requestIds,
    preparation,
  };
}

function usesProduct(checked: Inspection) {
  return checked.graph?.blocks.some(
    (x) =>
      x.condition === "warm" ||
      x.condition === "product" ||
      x.states?.some(
        (s) => s.condition === "warm" || s.condition === "product",
      ),
  );
}

// Reuse an incoming lot only when the rule and its physical bindings match.
// A shared definition has stable member keys even across different products.
function receiptKey(site: Site, b: ProcessBinding, checked: Inspection) {
  const model = site.workflows!.find((m) => m.id === b.modelId)!;
  const root = model.graph.groups.find((g) => g.id === b.groupId);
  const shared = root?.shared;
  const exit = shared?.members.find((m) => m.id === b.releaseId);
  const identity =
    shared && exit
      ? [
          shared.componentId,
          exit.key,
          (shared.bindings ?? [])
            .map(
              (x) =>
                [
                  x.key,
                  x.materialId,
                  x.to,
                  x.from,
                  x.assetId,
                  x.minutes,
                  x.repeatCount,
                  x.carriersPerTrip,
                  x.demandQuantity,
                  x.alternatives,
                  x.cargo,
                ] as const,
            )
            .sort(([a], [b]) => a!.localeCompare(b!)),
        ]
      : [b.modelId, b.groupId, b.releaseId];
  return JSON.stringify([
    identity,
    usesProduct(checked) ? checked.productId : undefined,
    b.seed ?? 1,
  ]);
}

export function processIssues(site: Site, plan: WeekPlan) {
  return compileProcesses(site, plan).issues;
}

export type ScheduledProcess = {
  binding: ProcessBinding;
  graph: ProcessGraph;
  productId?: string;
  releaseBlock: string;
  materials: Set<string>;
  physicalDemand?: ReadonlyMap<string, number>;
  requestIds?: string[];
  preparation?: Preparation;
  order?: Pick<WeekOrder, "release" | "due">;
};
export type ProcessSchedule = Map<
  WeekOrder,
  Map<ProcessStage, ScheduledProcess>
>;

// A plain timestamp can follow a prebooked hand-off, even before week start.
// Any resource, dependency, branching or result needs the live calendar.
export function isInstantRecord({ graph }: ScheduledProcess) {
  if (graph.blocks.length !== 1 || graph.edges.length) return false;
  const [b] = graph.blocks;
  return (
    (b.kind === "event" || b.kind === "activity") &&
    !b.minutes &&
    !b.maxMinutes &&
    !b.times?.length &&
    !b.people &&
    !b.skillId &&
    !b.assetId &&
    !b.from &&
    !b.to &&
    !b.materialId &&
    !b.inputRequired &&
    !b.signal &&
    !b.states?.length &&
    !b.condition &&
    !b.outcomes?.length &&
    !b.read &&
    !b.predicate &&
    !b.measurement &&
    !b.compare
  );
}

export function usesRollingPreparation(
  site: Site,
  plan: WeekPlan,
  models = compileProcesses(site, plan).models,
) {
  for (const stages of models.values()) {
    const prep = stages.get("preparation");
    if (stages.has("receiving") || (prep && !isInstantRecord(prep)))
      return true;
  }
  return false;
}

export function compileProcesses(
  site: Site,
  plan: WeekPlan,
  choices?: ProductionRoute[],
) {
  const models: ProcessSchedule = new Map();
  if (
    !plan.orders.some((o) => o.process || o.additionalProcesses !== undefined)
  )
    return { models, issues: [] };
  if (!choices) {
    const { routes, sales } = weekRoutes(site);
    choices = [...routes, ...sales];
  }
  const byRoute = new Map(choices.map((r) => [r.id, r]));
  const receipts = new Map<string, string>();
  const assignments = new Map<
    string,
    { all: Set<string>; used: Set<string> }
  >();
  const pools = new Map<string, number>();
  const problems = plan.orders.flatMap((order) => {
    const extra = order.additionalProcesses;
    if (
      extra !== undefined &&
      (!order.process ||
        !Array.isArray(extra) ||
        extra.length > processStages.length - 2)
    )
      return [
        order.id +
          " · Keep a first process and at most one check per production stage.",
      ];
    const bindings = orderProcesses(order);
    if (!bindings.length) return [];
    if (bindings.some((b) => !b || !processStages.includes(b.stage)))
      return [order.id + " · Select an available process stage."];
    if (bindings.length > 1 && bindings.some((b) => b.stage === "delivery"))
      return [
        order.id + " · A standalone delivery cannot include production checks.",
      ];
    if (new Set(bindings.map((b) => b.stage)).size !== bindings.length)
      return [order.id + " · Use only one process per stage."];
    const route = byRoute.get(order.routeId);
    const stages = new Map<ProcessStage, ScheduledProcess>();
    models.set(order, stages);
    return bindings.flatMap((binding) => {
      const checked = inspectProcess(site, binding, route);
      const { issues, graph } = checked;
      if (binding.stage !== "delivery") {
        if (!route) issues.push("Check the production route for this process.");
        else if (!productionProcessStages(route).includes(binding.stage))
          issues.push(
            "Direct resin sales do not include film, tape or slitting.",
          );
      }
      const materials = new Set<string>();
      const physicalDemand = new Map<string, number>();
      if (graph && binding.stage === "receiving" && route) {
        const recipe = route.upper.mixRecipe.inputs;
        const calls = graph.blocks.filter(
          (b) =>
            b.cargoAction === "supply" && checked.requestIds?.includes(b.id),
        );
        for (const call of calls) {
          const point = site.assets.find((a) => a.id === call.to);
          if (
            point?.place?.machineId &&
            point.place.machineId !== route.upper.mixer.id
          )
            issues.push(
              call.name + " · Select a delivery point serving this mixer.",
            );
        }
        if (calls.length && order.batches !== 1)
          issues.push(
            "Use one batch per order for identified cargo. A second batch needs a new arrival.",
          );
        for (const b of calls.length ? calls : graph.blocks) {
          const id = effectiveBlock(graph, b).materialId;
          if (!id) continue;
          const rows = recipe.filter((r) => r.materialId === id);
          if (!rows.length) {
            issues.push(
              b.name + " · Select an incoming material used by this recipe.",
            );
            continue;
          }
          if (calls.length) {
            if (materials.has(id))
              issues.push(
                b.name + " · Use one combined demand for this ingredient.",
              );
            const unit = site.materials?.find((m) => m.id === id)?.unit;
            const required = rows.reduce(
              (sum, row) => sum.plus(row.amount),
              DemandTotal.zero,
            ).value;
            physicalDemand.set(id, required);
            if (
              !unit ||
              rows.some(
                (r) =>
                  r.unit.trim().toLowerCase() !== unit.trim().toLowerCase(),
              ) ||
              !b.demandQuantity ||
              !demandReached(b.demandQuantity, required) ||
              !demandReached(required, b.demandQuantity)
            )
              issues.push(
                b.name +
                  " · Match the mixing recipe demand of " +
                  required +
                  " " +
                  rows[0].unit +
                  ".",
              );
            if (site.inventory?.some((p) => p.materialId === id))
              issues.push(
                b.name +
                  " · This ingredient already uses managed inventory. Choose only one source.",
              );
          }
          materials.add(id);
        }
      }
      if (graph?.blocks.some((b) => b.flowRole === "inventory"))
        issues.push(
          "Use the inventory link for delivery and issue work. Select a bounded process group here.",
        );
      for (const b of graph?.blocks ?? []) {
        if (!b.read) continue;
        if (
          ["supplierQualified", "inspectionDue", "deliveryNumber"].includes(
            b.read,
          )
        )
          issues.push(
            b.name + " · Read supplier data inside the linked receiving group.",
          );
        if (["inventory", "reserved", "demand"].includes(b.read)) {
          if (
            !b.materialId ||
            binding.stage === "delivery" ||
            binding.deliveryId
          )
            issues.push(
              b.name +
                " · Choose one material and one consuming order for this read.",
            );
          else if (
            b.read !== "demand" &&
            !site.inventory?.some((p) => p.materialId === b.materialId)
          )
            issues.push(
              b.name +
                " · Link inventory to track physical stock and reservations in the week.",
            );
        }
        if (
          b.read === "lotQuantity" &&
          (b.materialId || binding.stage === "delivery" || binding.deliveryId)
        )
          issues.push(
            b.name +
              " · Use the batch quantity without a raw material or select the linked receiving group.",
          );
      }
      if (
        binding.deliveryId &&
        graph?.blocks.some(
          (b) => b.read === "orderRelease" || b.read === "orderDue",
        )
      )
        issues.push(
          "A shared receipt has no single order. Read order dates from preparation.",
        );
      if (!binding.releaseId)
        issues.push("Choose which step releases the lot.");
      if (
        binding.stage === "delivery" &&
        (order.routeId !== "" ||
          [
            order.target,
            order.tolerance,
            order.filmM,
            order.tapeM,
            order.commitmentId,
          ].some((v) => v !== undefined))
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
        const physical = physicalDemand.size > 0;
        const key = physical
          ? JSON.stringify([
              "cargo",
              binding.modelId,
              binding.groupId,
              binding.seed ?? 1,
              usesProduct(checked) ? checked.productId : undefined,
            ])
          : JSON.stringify([
              receiptKey(site, binding, checked),
              [...new Set(covered)].sort(),
            ]);
        const other = receipts.get(binding.deliveryId);
        if (other && other !== key)
          issues.push(
            "Receiving lot " +
              binding.deliveryId +
              (physical
                ? " needs the same process, group, applicable product and seed on every use."
                : " needs the same process, materials, release and seed on every use."),
          );
        if (physical && graph) {
          const group = assignments.get(binding.deliveryId) ?? {
            all: new Set(
              graph.blocks
                .filter((b) => b.cargoAction === "supply")
                .map((b) => b.id),
            ),
            used: new Set<string>(),
          };
          for (const id of checked.requestIds ?? []) {
            if (group.used.has(id))
              issues.push(
                "This material request is already assigned. Choose a separate release step.",
              );
            group.used.add(id);
          }
          assignments.set(binding.deliveryId, group);
        }
        receipts.set(binding.deliveryId, key);
      }
      if (!issues.length && graph && checked.releaseBlock)
        stages.set(binding.stage, {
          binding,
          graph,
          productId: checked.productId,
          releaseBlock: checked.releaseBlock,
          materials,
          ...(physicalDemand.size && {
            physicalDemand,
            requestIds: checked.requestIds,
            preparation: checked.preparation,
          }),
          order,
        });
      return issues.map(
        (message) => order.id + " · " + binding.stage + " · " + message,
      );
    });
  });
  for (const [deliveryId, group] of assignments)
    if ([...group.all].some((id) => !group.used.has(id)))
      problems.push(
        "Receiving lot " +
          deliveryId +
          " · Assign each remaining material output to an order with the same shared delivery ID.",
      );
  return { models, issues: problems };
}
