import { describeCargo, processReferences } from "./assistant-cargo";
import { editProcess, graphLocks } from "./assistant-graph";
import { moduleCatalogue } from "./assistant-modules";
import type { ModelTarget } from "./assistant-model";
import {
  targetId,
  type GraphOperation,
  type ProcessChange,
} from "./assistant-types";
import { isMachine, type Site } from "./model";
import {
  projectedProcess,
  projectionId,
  putWorkflow,
  refreshRouteDefaults,
} from "./process-board";
import { outputs } from "./process-ports";
import { visitLabels } from "./process-visits";
import type { ProcessGraph } from "./process-v7";
import { validateProject } from "./storage";
import { weekRoutes } from "./week-routes";
import { workflowProduct, type Workflow } from "./werk-process";

export type ProcessFocus = { modelId: string; blockId?: string };
export type ProcessDraft = ReturnType<typeof editProcess> & {
  model: Workflow;
  operations: GraphOperation[];
};

export const processId = (id: string) => targetId("process", id);

// Projection IDs have the same meaning as in the Processes editor. Opening
// or describing one never creates a saved variant.
// Keep the backlog selector lightweight. Projection graphs are materialized
// only when a specific product is checked or opened for review.
export function processChoices(site: Site, wanted?: Set<string>) {
  const saved = site.workflows ?? [];
  const relevant = (id: string) => !wanted || wanted.has(processId(id));
  const result = saved
    .filter((w) => relevant(w.id))
    .map((w) => ({ id: w.id, name: w.name, load: (): Workflow => w }));
  const products = site.products.filter((p) =>
    relevant(projectionId(site, p.id)),
  );
  if (products.length && saved.length < 64) {
    const routes = weekRoutes(site).routes;
    const owners = new Set(saved.map((w) => workflowProduct(w, routes)));
    for (const product of products)
      if (!owners.has(product.id)) {
        result.push({
          id: projectionId(site, product.id),
          name: product.name,
          load: () => projectedProcess(site, product, routes),
        });
      }
  }
  return result;
}

export function processModels(site: Site, wanted?: Set<string>) {
  return processChoices(site, wanted).map((p) => p.load());
}

// Only share explicitly selected modelling fields. In particular VSM sources,
// evidence, employee names and free-form scenario notes stay on this device.
function describe(site: Site, graph: ProcessGraph, links: Set<string>) {
  const blocks = new Map(graph.blocks.map((b, i) => [b.id, "b" + (i + 1)]));
  const groups = new Map(graph.groups.map((g, i) => [g.id, "g" + (i + 1)]));
  const locks = graphLocks(graph);
  const visits = visitLabels(site, graph);
  const assets = new Map(
    site.assets.map((a) => [
      a.id,
      targetId(isMachine(a) ? "equipment" : "location", a.id),
    ]),
  );
  const processResources = new Map(
    graph.resources?.map((resource, i) => [resource.id, "a" + (i + 1)]),
  );
  const locals = new Map<string, Map<string, string>>();
  for (const g of graph.groups) {
    if (!g.shared) continue;
    const def = site.processComponents?.find(
      (c) => c.id === g.shared!.componentId,
    );
    if (!def?.graph.resources?.length) continue;
    const refs = new Map(
      def.graph.resources.map((r, i) => [r.id, "r" + (i + 1)]),
    );
    for (const member of g.shared.members) locals.set(member.id, refs);
  }
  function reference(id?: string) {
    if (id) links.add(id);
    return id;
  }
  const context = {
    ...(processResources.size && {
      resources: graph.resources?.map((r) => [
        processResources.get(r.id),
        r.name,
      ]),
    }),
    groups: graph.groups.map((g, i) => {
      const ref = "g" + (i + 1);
      const visit = visits.get(g.id);
      return [
        ref,
        visit ? visit + " · " + g.name : g.name,
        groups.get(g.parentId ?? ""),
        !!locks.get(ref),
      ];
    }),
    blocks: graph.blocks.map((b, i) => {
      const ref = "b" + (i + 1);
      const resource = (id?: string) =>
        id
          ? (locals.get(b.id)?.get(id) ??
            processResources.get(id) ??
            reference(assets.get(id)))
          : undefined;
      const cargo = b.cargo && describeCargo(b.cargo);
      cargo?.forEach((unit) => links.add(unit.materialId));
      return [
        ref,
        b.name,
        b.kind,
        groups.get(b.groupId ?? ""),
        {
          minutes: b.minutes,
          cargo,
          cargoAction: b.cargoAction,
          cargoSource: b.cargoSource ? blocks.get(b.cargoSource) : undefined,
          releasePercent:
            b.cargoAction === "inspect"
              ? b.outcomes?.find((o) => o.id === "released")?.probability
              : undefined,
          maxMinutes: b.maxMinutes,
          people: b.people,
          owner: b.owner,
          role: b.flowRole,
          inputRequired: b.inputRequired,
          asset: resource(b.assetId),
          alternatives: b.alternatives?.map(resource).filter(Boolean),
          holdUntil: b.holdUntil ? blocks.get(b.holdUntil) : undefined,
          skill: reference(assets.get(b.skillId ?? "")),
          material: b.materialId
            ? reference(targetId("material", b.materialId))
            : undefined,
          from: resource(b.from),
          to: resource(b.to),
          signal: b.signal,
          condition: b.condition,
          value: b.value,
          ports:
            b.kind === "decision"
              ? outputs(graph, b).map((o) => o.id)
              : undefined,
          locked: locks.get(ref) || undefined,
          phases: b.states?.length || b.times?.length ? true : undefined,
        },
      ];
    }),
    edges: graph.edges.map((e, i) => {
      const ref = "e" + (i + 1);
      return [
        ref,
        blocks.get(e.from),
        blocks.get(e.to),
        e.kind ?? "control",
        e.when,
        {
          name: e.name,
          owner: e.owner,
          minutes: e.minutes,
          people: e.people,
          locked: locks.get(ref) || undefined,
        },
      ];
    }),
  };
  const modules = moduleCatalogue(site, graph);
  if (!modules?.length) return JSON.stringify(context);
  const visible = [];
  // Keep space for the active block's focus handle even with a full library.
  let remaining = 47964 - JSON.stringify(context).length - 13;
  for (const entry of modules.toSorted(
    (a, b) => Object.keys(b.uses).length - Object.keys(a.uses).length,
  )) {
    const size = JSON.stringify(entry).length + 1;
    if (size > remaining) continue;
    remaining -= size;
    visible.push(entry);
    for (const [, , , value] of entry.parameters)
      if (value) for (const token of processReferences(value)) links.add(token);
  }
  return JSON.stringify({
    ...context,
    ...(visible.length && { modules: visible }),
  });
}

export function graphSize(graph: ProcessGraph) {
  return (
    graph.blocks.length +
    " blocks · " +
    graph.edges.length +
    " connections · " +
    graph.groups.length +
    " groups"
  );
}
export function processTargets(
  site: Site,
  wanted?: Set<string>,
): ModelTarget[] {
  if (wanted?.size === 0) return [];
  return processModels(site, wanted).flatMap((model) => {
    const id = processId(model.id),
      label = "Process · " + model.name;
    if (id.length > 180 || label.length > 240) return [];
    const links = new Set<string>();
    const current = describe(site, model.graph, links);
    if (
      current.length > 48000 ||
      [...links].some((ref) => ref.startsWith("material:") && ref.length > 180)
    )
      return [];
    return [
      {
        id,
        label,
        current,
        unit: "",
        kind: "process",
        field: "process",
        modelId: model.id,
        productId: model.productId,
        configured: true,
        processBlocks: model.graph.blocks.map((b) => b.id),
        links: [...links],
        impact:
          graphSize(model.graph) +
          ". Changes stay together. This edits the process canvas. Weekly orders use only their linked processes.",
        // Order and IDs are significant when resolving scoped b/g/e references.
        fingerprint: JSON.stringify([model, site.processComponents], (k, v) =>
          k === "mapSource" || k === "note" || k === "source" ? undefined : v,
        ),
      },
    ];
  });
}

export function graphReferences(operations: GraphOperation[]) {
  return [
    ...new Set(
      operations.flatMap((op) => {
        if (op.op !== "module" && op.op !== "block" && op.op !== "insert")
          return [];
        const fields =
          op.op === "module"
            ? op.fields
            : op.fields.filter((f) =>
                [
                  "asset",
                  "alternatives",
                  "cargo",
                  "skill",
                  "material",
                  "from",
                  "to",
                ].includes(f.key),
              );
        return fields.flatMap((f) => processReferences(f.value));
      }),
    ),
  ];
}

export function stageProcesses(
  site: Site,
  next: Site,
  changes: ProcessChange[],
) {
  const processes = new Map<string, ProcessDraft>();
  if (changes.length) {
    // Resolve references against the same snapshot used for review. A change to
    // routing defaults must not shift a block reference onto another operation.
    next = refreshRouteDefaults(site, next);
    const ids = new Set(changes.map((c) => c.id));
    const selected = processModels(next, ids);
    const before = processModels(site, ids);
    for (const change of changes) {
      const model = selected.find((m) => processId(m.id) === change.id);
      const original = before.find((m) => processId(m.id) === change.id);
      if (!model || !original || processes.has(change.id))
        throw Error("Choose one editable process per proposal.");
      if (JSON.stringify(model.graph) !== JSON.stringify(original.graph))
        throw Error(
          "The equipment edit also changes this route. Review it first, then request the process again.",
        );
      if (JSON.stringify(change.operations).length > 32000)
        throw Error("Split the proposal into smaller process changes.");
      const patch = editProcess(
        next,
        model,
        change.operations,
        change.assumption,
      );
      next = putWorkflow(next, { ...model, graph: patch.graph });
      processes.set(change.id, {
        ...patch,
        model,
        operations: change.operations,
      });
    }
    validateProject(next);
  }
  return { site: next, processes };
}
