import { canExchange, streamItems } from "./flows";
import {
  isMachine,
  names,
  type Endpoint,
  type Product,
  type Site,
} from "./model";
import { flowBlock, fragment, productGraph } from "./process-library";
import {
  isProcessGraph,
  type ProcessBlock,
  type ProcessGraph,
  type ProcessKind,
} from "./process-v7";
import { hierarchy } from "./v7-editor-layout";

export const COMPONENT_DRAG = "application/x-factory-twin-component";

export type ComponentItem = {
  sharedId?: string;
  name: string;
  detail: string;
  icon: ProcessKind | "group" | "equipment" | "pattern";
  // Build just the selected subtree. A site may contain many overlapping groups.
  part: () => ProcessGraph;
};
export type ComponentSection = {
  name: string;
  hint?: string;
  items: ComponentItem[];
};

function single(block: ProcessBlock): ProcessGraph {
  return { blocks: [block], groups: [], edges: [] };
}

export function basicBlock(kind: ProcessKind, name: string) {
  return single({
    id: kind,
    kind,
    name,
    condition: kind === "decision" ? "warm" : undefined,
  });
}

function patterns(site: Site): ComponentItem[] {
  const lab = site.assets.find((a) => a.kind === "lab");
  return [
    {
      name: "Inspect a batch",
      detail: "Test a sample, then issue a hold or release",
      icon: "pattern",
      part: () => ({
        groups: [{ id: "check", name: "Inspect a batch" }],
        blocks: [
          {
            id: "test",
            groupId: "check",
            name: "Test sample",
            kind: "activity",
            assetId: lab?.id,
            people: lab?.crew,
            minutes: 20,
          },
          {
            id: "result",
            groupId: "check",
            name: "Suspect result?",
            kind: "decision",
            condition: "suspect",
          },
          {
            id: "hold",
            groupId: "check",
            name: "Hold batch",
            kind: "message",
            from: lab?.id ?? "Lab",
            to: "Production",
            signal: "Batch on hold",
          },
          {
            id: "release",
            groupId: "check",
            name: "Release batch",
            kind: "message",
            from: lab?.id ?? "Lab",
            to: "Production",
            signal: "Batch released",
          },
        ],
        edges: [
          { from: "test", to: "result", kind: "information" },
          { from: "result", to: "hold", kind: "information", when: "yes" },
          { from: "result", to: "release", kind: "information", when: "no" },
        ],
      }),
    },
    {
      name: "Request material",
      detail: "Request, prepare and confirm a load",
      icon: "pattern",
      part: () => ({
        groups: [{ id: "supply", name: "Request material" }],
        blocks: [
          {
            id: "request",
            groupId: "supply",
            name: "Request load",
            kind: "message",
            from: "Production",
            to: "Stores",
            signal: "Load requested",
          },
          {
            id: "pick",
            groupId: "supply",
            name: "Prepare load",
            kind: "activity",
            minutes: 10,
            people: 1,
          },
          {
            id: "confirm",
            groupId: "supply",
            name: "Confirm pickup",
            kind: "message",
            from: "Stores",
            to: "Production",
            signal: "Load ready",
          },
        ],
        edges: [
          { from: "request", to: "pick", kind: "information" },
          { from: "pick", to: "confirm", kind: "information" },
        ],
      }),
    },
  ];
}

function equipment(
  site: Site,
  product: Product | undefined,
  model: ProcessGraph,
) {
  const items: ComponentItem[] = [];
  const locations: ComponentItem[] = [];
  for (const asset of site.assets.filter(canExchange)) {
    const { id, kind, crew } = asset;
    const name = isMachine(asset)
      ? asset.name + " · " + names[kind]
      : asset.name;
    const people = crew + (crew === 1 ? " person" : " people");
    const steps = product?.steps.filter((s) => s.machines.includes(id));
    let configured = false;
    if (product && steps?.length) {
      for (const step of steps) {
        const part = productGraph(
          site,
          { ...product, steps: [step], links: [] },
          new Map([[step.id, id]]),
        );
        part.blocks[0].name = (asset.name + " · " + step.name).slice(0, 240);
        // Very large recipes may exceed the individual state machine limit.
        if (!isProcessGraph(part)) continue;
        configured = true;
        items.push({
          name,
          icon: "equipment",
          detail: step.name + " · " + people,
          part: () => part,
        });
      }
    }
    if (!configured) {
      const target = isMachine(asset) || kind === "lab" ? items : locations;
      target.push({
        name,
        icon: "equipment",
        detail: (isMachine(asset) ? people : names[kind]) + " · Set duration",
        part: () =>
          single({
            id: "work",
            name: name.slice(0, 240),
            kind: "activity",
            assetId: id,
            people: crew,
          }),
      });
    }
  }
  const seen = new Set<string>();
  for (const graph of [model, ...(site.workflows ?? []).map((w) => w.graph)]) {
    for (const resource of graph.resources ?? []) {
      const key = JSON.stringify([
        resource.id,
        resource.name,
        resource.capacity,
      ]);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        name: resource.name,
        icon: "equipment",
        detail: "Capacity " + resource.capacity + " · Set duration",
        part: () => ({
          ...single({
            id: "work",
            kind: "activity",
            name: resource.name,
            assetId: resource.id,
          }),
          resources: [resource],
        }),
      });
    }
  }
  return [...items, ...locations];
}

// A nested group or block can travel by itself. Only the outer reference
// points outside the fragment, and the receiving canvas assigns a new parent.
function detached(source: ProcessGraph, key: string) {
  const part = fragment(source, key);
  part.groups = part.groups.map((g) =>
    "g:" + g.id === key ? { ...g, parentId: undefined } : g,
  );
  part.blocks = part.blocks.map((b) =>
    "b:" + b.id === key ? { ...b, groupId: undefined } : b,
  );
  return part;
}

export function componentCatalog(
  site: Site,
  product: Product | undefined,
  model: ProcessGraph,
): ComponentSection[] {
  const groups: ComponentItem[] = [];
  const blocks: ComponentItem[] = [];
  const sources = [
    { graph: model, name: "This canvas" },
    ...(site.workflows ?? []).filter((w) => w.graph !== model),
  ];
  for (const { graph, name } of sources) {
    const tree = hierarchy(graph);
    const counts = new Map<string, number>();
    for (const block of graph.blocks) {
      for (const group of tree.path(block.groupId))
        counts.set(group.id, (counts.get(group.id) ?? 0) + 1);
      blocks.push({
        name: block.name,
        icon: block.kind,
        detail: block.groupId ? name + " · " + tree.label(block.groupId) : name,
        part: () => detached(graph, "b:" + block.id),
      });
    }
    for (const group of graph.groups) {
      const count = counts.get(group.id);
      if (!count || group.shared) continue;
      groups.push({
        name: group.name,
        icon: "group",
        detail:
          count +
          (count === 1 ? " block · " : " blocks · ") +
          name +
          (group.parentId ? " · " + tree.label(group.parentId) : ""),
        part: () => detached(graph, "g:" + group.id),
      });
    }
  }
  const endpoint = (e: Endpoint) =>
    "role" in e
      ? e.role
      : (site.assets.find((a) => a.id === e.assetId)?.name ?? e.assetId);
  const flows = product
    ? streamItems(product, site).map(
        ({ flow, sampleStepId }): ComponentItem => {
          const step = product.steps.find((s) => s.id === sampleStepId);
          return {
            icon: flow.kind === "material" ? "transport" : "message",
            name: flow.name,
            detail:
              (flow.kind === "material" ? "Material · " : "Information · ") +
              endpoint(flow.from) +
              " → " +
              endpoint(flow.to) +
              (step ? " · " + step.name : ""),
            part: () => single(flowBlock(flow)),
          };
        },
      )
    : [];
  return [
    {
      name: "Starter processes",
      hint: "Open the group to adjust the example times and signals.",
      items: patterns(site),
    },
    {
      name: "Equipment & locations",
      hint: "Machines copy the times of their product step. Set a duration for other activities.",
      items: equipment(site, product, model),
    },
    {
      name: "Reusable groups",
      hint: "These are independent copies. Open a group and choose Make shared to link its uses.",
      items: groups,
    },
    { name: "Product flows", items: flows },
    { name: "Existing blocks", items: blocks },
  ];
}
