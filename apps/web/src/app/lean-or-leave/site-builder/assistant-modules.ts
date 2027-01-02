import { hasStockDestination } from "./cargo-options";
import { proposedCargo } from "./assistant-cargo";
import {
  moduleIndex,
  type ModuleDescription,
} from "@/app/api/lean-or-leave/assistant-contract";
import { targetId, type GraphOperation } from "./assistant-types";
import { parameterFields } from "./module-interface";
import { isMachine, type Site } from "./model";
import type {
  Binding,
  ProcessComponent,
  ProcessGraph,
  ProcessGroup,
} from "./process-v7";
import { insertShared, projectInstance } from "./shared-process";

// A handle is scoped to the process request, including the displayed order of
// the definitions. Only exposed fields and public connection names cross the
// boundary. The local revision guard also covers the underlying definitions.
export function moduleParameters(def: ProcessComponent) {
  return (
    def.parameters ??
    def.graph.blocks.flatMap((b) =>
      parameterFields(def, b).map((field) => ({ key: b.id, field })),
    )
  );
}

export function moduleCatalogue(site: Site, graph: ProcessGraph) {
  const blockRefs = new Map(graph.blocks.map((b, i) => [b.id, "b" + (i + 1)]));
  const assets = new Map(
    site.assets.map((a) => [
      a.id,
      targetId(isMachine(a) ? "equipment" : "location", a.id),
    ]),
  );
  return site.processComponents?.map((def, index): ModuleDescription => {
    const params = moduleParameters(def);
    const blocks = new Map(def.graph.blocks.map((b) => [b.id, b]));
    const local = def.graph.resources ?? [];
    const resourceRef = (id: string) => {
      const index = local.findIndex((r) => r.id === id);
      return index >= 0 ? "r" + (index + 1) : assets.get(id);
    };
    const uses: ModuleDescription["uses"] = {};
    graph.groups.forEach((g, i) => {
      if (g.shared?.componentId !== def.id) return;
      const refs = new Map(
        g.shared.members.map((m) => [m.key, blockRefs.get(m.id)]),
      );
      uses["g" + (i + 1)] = params.map((p) => refs.get(p.key)!);
    });
    return {
      ref: "m" + (index + 1),
      name: def.name,
      parameters: params.map(({ key, field }, i) => {
        const block = blocks.get(key)!;
        // A library entry can be inserted into a blank canvas. Its lot IDs
        // are not part of this workflow until it has a linked occurrence.
        if (field === "cargo") return ["p" + (i + 1), block.name, field, null];
        const value = block[field];
        const initial = Array.isArray(value)
          ? value.map(resourceRef).filter(Boolean).join(",") || "empty"
          : value === undefined
            ? null
            : typeof value === "number"
              ? String(value)
              : field === "materialId"
                ? targetId("material", value)
                : (resourceRef(value) ?? null);
        // The catalogue is also available before the first use has any block refs.
        const display =
          field === "minutes" && block.maxMinutes !== undefined
            ? "minimum " +
              (initial ?? "0") +
              " min (maximum " +
              block.maxMinutes +
              " min)"
            : initial;
        return ["p" + (i + 1), block.name, field, display];
      }),
      ports: (def.ports ?? []).map((p, i) => [
        "v" + (i + 1),
        p.name,
        p.direction,
        p.kind,
        p.when ?? null,
      ]),
      resources: local.map((r, i) => ["r" + (i + 1), r.name]),
      uses,
    };
  });
}

export function moduleScope(
  site: Site,
  graph: ProcessGraph,
  locks: Map<string, boolean>,
) {
  return moduleIndex(moduleCatalogue(site, graph), locks);
}

// Definitions and edges inside the module stay read-only. Reuse the editor's
// projection to change only the selected use. An ordinary edit may reorder
// connections later; preserve the original e handles until that point.
export function stageModules(
  site: Site,
  before: ProcessGraph,
  operations: GraphOperation[],
  modules: ReturnType<typeof moduleScope>,
  groups: Map<string, string>,
  blocks: Map<string, string>,
  resources: Map<string, string>,
  taken: Set<string>,
) {
  const starts: string[] = [];
  const requiredInputs: Set<string>[] = [];
  let graph = before;
  for (const op of operations) {
    if (op.op !== "module") continue;
    const values = Object.fromEntries(
      op.fields.map(({ key, value }) => [key, value.trim()]),
    );
    const fresh = op.ref.startsWith("M");
    const entry = modules.get(fresh ? values.module : op.ref)!;
    const def = site.processComponents![Number(entry.ref.slice(1)) - 1];
    if (fresh) {
      // Preview, correction and accept all replay against the same snapshot.
      // Fresh random IDs would make a reviewed graph irreproducible.
      let n = 0;
      const result = insertShared(
        graph,
        def,
        groups.get(values.parent),
        undefined,
        () => {
          let id;
          do id = "assistant-" + op.ref + "-" + ++n;
          while (taken.has(id));
          taken.add(id);
          return id;
        },
      );
      if (typeof result === "string") throw Error(result);
      graph = result.graph;
      groups.set(op.ref, result.root);
    }
    const root = graph.groups.find((g) => g.id === groups.get(op.ref))!;
    if (values.start === "independent")
      starts.push(moduleMember(root, def.graph.blocks[0].id)!);
    else if (
      fresh &&
      before.blocks.length &&
      def.ports?.some((p) => p.direction === "in")
    )
      requiredInputs.push(new Set(root.shared!.members.map((m) => m.id)));
    const prior = root.shared?.bindings ?? [];
    const settings = new Map<string, Binding>(
      prior.map((b) => [b.key, { ...b }]),
    );
    moduleParameters(def).forEach(({ key, field }, i) => {
      const value = values["p" + (i + 1)];
      if (!value) return;
      const binding = settings.get(key) ?? { key };
      const resourceId = (token: string) => {
        const id = /^r[1-9]\d*$/.test(token)
          ? def.graph.resources?.[Number(token.slice(1)) - 1]?.id
          : resources.get(token);
        if (!id) throw Error("Choose a confirmed resource in this plant.");
        return id;
      };
      if (value === "none") delete binding[field];
      else if (
        field === "minutes" ||
        field === "repeatCount" ||
        field === "carriersPerTrip" ||
        field === "demandQuantity"
      )
        binding[field] = Number(value);
      else if (field === "cargo")
        binding.cargo = proposedCargo(value, resources);
      else if (field === "alternatives")
        binding.alternatives =
          value === "empty"
            ? []
            : value.split(",").map((v) => resourceId(v.trim()));
      else {
        if (
          field === "to" &&
          /^a[1-9]\d*$/.test(value) &&
          !hasStockDestination(
            def.graph.blocks.find((b) => b.id === key)?.cargoAction ?? "",
          )
        )
          throw Error(
            "Use a process-local destination for storage or production supply.",
          );
        binding[field] = resourceId(value);
      }
      if (Object.keys(binding).some((k) => k !== "key"))
        settings.set(key, binding);
      else settings.delete(key);
    });
    const projected = projectInstance(graph, root, def, [...settings.values()]);
    if (typeof projected === "string") throw Error(projected);
    graph = { ...projected, edges: graph.edges };
  }
  const ports = new Map<
    string,
    NonNullable<ProcessComponent["ports"]>[number]
  >();
  for (const [ref, id] of groups) {
    const link = graph.groups.find((g) => g.id === id)?.shared;
    if (!link) continue;
    const def = site.processComponents?.find((c) => c.id === link.componentId);
    def?.ports?.forEach((port, i) => {
      const handle = ref + ".v" + (i + 1);
      const member = link.members.find((m) => m.key === port.key)!;
      blocks.set(handle, member.id);
      ports.set(handle, port);
    });
  }
  return { graph, starts, ports, requiredInputs };
}

export function moduleMember(group: ProcessGroup, key: string) {
  return group.shared?.members.find((m) => m.key === key)?.id;
}
