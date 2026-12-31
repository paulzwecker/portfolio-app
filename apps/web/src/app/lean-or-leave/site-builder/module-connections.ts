import type { Site } from "./model";
import type { ModulePort, ProcessGraph, ProcessGroup } from "./process-v7";
import { linkBlocks, outputs } from "./process-ports";
import { hierarchy } from "./v7-editor-layout";
import { linkIssue } from "./shared-process";
import { visitLabels } from "./process-visits";

type Endpoint = { id: string; name: string; when?: string };

// An outside step can be an ordinary block or another module's compatible
// port. Only the inner member IDs are persisted, so renaming a port is safe.
export function portTargets(
  site: Site,
  model: ProcessGraph,
  root: ProcessGroup,
  port: ModulePort,
) {
  const input = port.direction === "in";
  const id = root.shared!.members.find((m) => m.key === port.key)!.id;
  const blocked = new Set(root.shared!.members.map((m) => m.id));
  const taken = new Map<string, Set<string | undefined>>();
  const neighbours = new Map<string, string[]>();
  for (const e of model.edges) {
    if (!taken.has(e.from)) taken.set(e.from, new Set());
    taken.get(e.from)!.add(e.when);
    const from = input ? e.from : e.to,
      to = input ? e.to : e.from;
    if (to === id) blocked.add(from);
    if (!e.retryLimit) {
      if (!neighbours.has(from)) neighbours.set(from, []);
      neighbours.get(from)!.push(to);
    }
  }
  // Adding a new interface edge must not create an unbounded loop.
  const downstream = new Set([id]);
  for (const x of downstream)
    for (const b of neighbours.get(x) ?? []) downstream.add(b);
  if (!input && port.when && taken.get(id)?.has(port.when)) return [];
  const tree = hierarchy(model);
  const names = visitLabels(site, model);
  const groups = new Map<
    string,
    { key: string; ports: ModulePort[]; name: string }
  >();
  model.groups.forEach((g, i) => {
    const link = g.shared;
    if (!link) return;
    const def = site.processComponents?.find((d) => d.id === link.componentId);
    if (!def?.ports) return;
    for (const m of link.members)
      groups.set(m.id, {
        key: m.key,
        ports: def.ports,
        name: names.get(g.id) ?? g.name + " · Group " + (i + 1),
      });
  });
  const result: Endpoint[] = [];
  for (const b of model.blocks) {
    if (blocked.has(b.id) || downstream.has(b.id)) continue;
    const group = groups.get(b.id);
    if (group) {
      for (const p of group.ports) {
        if (
          p.key !== group.key ||
          p.kind !== port.kind ||
          p.direction === port.direction ||
          (p.when && taken.get(b.id)?.has(p.when))
        )
          continue;
        result.push({
          id: b.id,
          name: group.name + " › " + p.name,
          when: p.when,
        });
      }
      continue;
    }
    const name = [tree.label(b.groupId), b.name].filter(Boolean).join(" › ");
    if (input && b.kind === "decision") {
      if (port.kind !== "material")
        for (const o of outputs(model, b))
          if (!taken.get(b.id)?.has(o.id))
            result.push({ id: b.id, name: name + " › " + o.name, when: o.id });
    } else {
      if (
        input &&
        port.kind === "material" &&
        outputs(model, b).every((o) => o.kind === "information")
      )
        continue;
      if (
        !input &&
        b.inputRequired &&
        b.kind !== "event" &&
        port.kind !== "material"
      )
        continue;
      result.push({ id: b.id, name });
    }
  }
  return result;
}

export function wirePort(
  site: Site,
  model: ProcessGraph,
  root: ProcessGroup,
  port: ModulePort,
  target: Endpoint,
) {
  const input = port.direction === "in";
  const id = root.shared!.members.find((m) => m.key === port.key)!.id;
  if (
    !portTargets(site, model, root, port).some(
      (t) => t.id === target.id && t.when === target.when,
    )
  )
    return "Choose an unused compatible connection outside this module.";
  const from = model.blocks.find((b) => b.id === (input ? target.id : id))!;
  const linked = linkBlocks(
    model,
    from,
    input ? id : target.id,
    input ? target.when : port.when,
    port.kind,
  );
  if (typeof linked === "string") return linked;
  const edge = linked.edges.at(-1)!;
  if (
    port.kind === "material" &&
    (from.kind === "decision" ||
      outputs(model, from).every((o) => o.kind === "information"))
  )
    return "A signal or decision cannot deliver material.";
  if (edge.retryLimit || (edge.kind === "material" && port.kind !== "material"))
    return "Choose a compatible input and output.";
  edge.kind = port.kind;
  return linkIssue(linked, site.processComponents ?? []) ?? linked;
}
