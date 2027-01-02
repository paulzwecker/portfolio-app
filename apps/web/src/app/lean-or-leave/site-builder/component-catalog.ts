import {
  materialBlock,
  materialFlow,
  materialRoles,
  type MaterialRole,
} from "./material-flow";
import type { ArrivalVariant } from "./arrival-module";
import { laboratory } from "./process-ports";
import { coverageExample, dataSection } from "./process-data-palette";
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
  arrivals?: true | "one-slot" | Exclude<ArrivalVariant, boolean>;
  name: string;
  detail: string;
  icon: ProcessKind | "group" | "equipment" | "pattern" | "data";
  // Build just the selected subtree. A site may contain many overlapping groups.
  part: () => ProcessGraph;
};
export const arrivalExamples = [
  {
    name: "Truck arrivals",
    detail:
      "Example · 3 trucks, 2 docks, 5 storage slots · Adds sample materials, putaway and lab checks",
    arrivals: true,
  },
  {
    name: "One-slot receiving",
    detail:
      "Example · 3 pallets, 1 slot, 1 shared forklift · Adds sample materials and repeated trips",
    arrivals: "one-slot",
  },
  {
    name: "Receiving to production",
    detail:
      "Example · 2 deliveries, 1 dock, 2 slots · Supply a 1200 kg mixing order",
    arrivals: "demand",
  },
  {
    name: "Competing orders",
    detail:
      "Example · Two 800 kg orders share four pallets and two staging slots",
    arrivals: "competing",
  },
  {
    name: "Material preparation",
    detail:
      "Example · Preheat resin during inspection, weigh 405 kg and return 195 kg",
    arrivals: "preparation",
  },
  {
    name: "Staged mixing",
    detail:
      "Example · Weigh separately, share one operator between two mixers and test a corrective dose",
    arrivals: "mixing",
  },
] as const satisfies readonly Required<
  Pick<ComponentItem, "arrivals" | "name" | "detail">
>[];

// Both clicking a library item and dropping it on the canvas select the
// same example. A drop can also contain an unrelated or invalid payload.
export function arrivalVariant(item: unknown): ArrivalVariant | undefined {
  const key = arrivalExamples.find((e) => e.arrivals === item)?.arrivals;
  if (key === true) return false;
  if (key === "one-slot") return true;
  return key;
}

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
    inputRequired: kind === "transport" || undefined,
  });
}

// A review may replay an edit many times before commit. Its IDs must remain
// stable, including outcome IDs used by the decision downstream of the lab.
export function testingBlock(
  role: "sample" | "laboratory",
  site: Site,
  id?: string,
  idFor?: (name: string) => string,
): ProcessBlock {
  if (role === "sample")
    return {
      id: id ?? "sample",
      name: "Take sample",
      kind: "activity",
      inputRequired: true,
      owner: "Lab",
      people: 1,
      minutes: 5,
    };
  return {
    ...laboratory(id, idFor),
    assetId: site.assets.find((a) => a.kind === "lab")?.id,
  };
}

// This example uses the same editable outcomes, physical inputs and connections as
// a blank canvas. It adds no product-specific cases to the simulator.
function releaseExample(labId?: string): ProcessGraph {
  const test = laboratory();
  const [pass, fail, retest] = test.outcomes!;
  const lab = labId ?? "qc-bench";
  const blocks: ProcessBlock[] = [
    {
      id: "goods",
      name: "Goods receipt",
      kind: "activity",
      minutes: 5,
      people: 1,
      owner: "Warehouse",
      assetId: "qc-dock",
    },
    {
      id: "store",
      name: "Stage lot",
      kind: "transport",
      from: "qc-dock",
      to: "qc-rack",
      inputRequired: true,
      owner: "Warehouse",
      minutes: 10,
      people: 1,
    },
    {
      id: "sample",
      name: "Take sample",
      kind: "activity",
      inputRequired: true,
      owner: "Lab",
      minutes: 5,
      people: 1,
    },
    {
      id: "trip",
      name: "Deliver sample",
      kind: "transport",
      from: "qc-dock",
      to: lab,
      owner: "Warehouse",
      minutes: 5,
      people: 1,
      inputRequired: true,
    },
    { ...test, id: "test", assetId: lab },
    { id: "route", name: "Disposition", kind: "decision" },
    {
      id: "release",
      name: "Release stock",
      kind: "message",
      owner: "Quality",
      to: "Production",
      signal: "Stock released",
    },
    {
      id: "hold",
      name: "Quarantine lot",
      kind: "message",
      owner: "Quality",
      to: "Warehouse",
      signal: "Lot on hold",
      hold: true,
    },
  ];
  return {
    groups: [{ id: "check", name: "Sample release and retest" }],
    resources: [
      { id: "qc-dock", name: "Receipt dock", capacity: 1 },
      { id: "qc-rack", name: "Staging rack", capacity: 1 },
      ...(labId ? [] : [{ id: lab, name: "Test bench", capacity: 1 }]),
    ],
    blocks: blocks.map((b) => ({ ...b, groupId: "check" })),
    edges: [
      { from: "goods", to: "store", kind: "material" },
      { from: "goods", to: "sample", kind: "material" },
      { from: "sample", to: "trip", kind: "material" },
      { from: "trip", to: "test", kind: "material" },
      {
        from: "test",
        to: "route",
        kind: "information",
        name: "Review test report",
        minutes: 3,
        people: 1,
        owner: "Quality",
      },
      { from: "store", to: "release", kind: "material" },
      { from: "route", to: "release", kind: "information", when: pass.id },
      { from: "route", to: "hold", kind: "information", when: fail.id },
      {
        from: "route",
        to: "test",
        kind: "control",
        when: retest.id,
        retryLimit: 1,
      },
    ],
  };
}

function patterns(site: Site): ComponentItem[] {
  const lab = site.assets.find((a) => a.kind === "lab");
  return [
    {
      name: "Sample release and retest",
      detail: "Route a lab result · Released, quarantined or retested",
      icon: "pattern",
      part: () => releaseExample(lab?.id),
    },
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
            hold: true,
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
  const input = materialBlock("inventory", site, product).materialId;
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
        icon: block.read ? "data" : block.kind,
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
  function roleItems(...roles: MaterialRole[]): ComponentItem[] {
    return roles.map((role) => {
      const [name, icon, detail] = materialRoles[role];
      return {
        name,
        icon,
        detail,
        part: () => single(materialBlock(role, site, product)),
      };
    });
  }
  return [
    {
      name: "Material & testing",
      items: [
        ...roleItems("receipt"),
        {
          name: "Take sample",
          icon: "activity",
          detail: "Draw a sample from the lot",
          part: () => single(testingBlock("sample", site)),
        },
        {
          name: "Laboratory test",
          icon: "activity",
          detail: "Sample in · editable results and probabilities",
          part: () => single(testingBlock("laboratory", site)),
        },
        {
          name: "Put into storage",
          icon: "transport",
          detail: "Move a material to a storage location",
          part: () =>
            single({
              id: "store",
              name: "Put into storage",
              kind: "transport",
              inputRequired: true,
              owner: "Warehouse",
              people: 1,
              minutes: 10,
            }),
        },
        {
          name: "Material gate",
          icon: "event",
          detail: "Wait for one material input and all connected signals",
          part: () =>
            single({
              id: "gate",
              name: "Material gate",
              kind: "event",
              inputRequired: true,
            }),
        },
      ],
    },
    dataSection(input),
    {
      name: "Starter processes",
      hint: "Open the group to adjust the example times and signals.",
      items: [
        {
          name: "Material flow",
          detail: "Add a separate group, then review product connections",
          icon: "pattern",
          part: () => materialFlow(site, product),
        },
        {
          name: "Check material coverage",
          detail:
            "Compare stock and demand, then send a message. Leaves stock unchanged.",
          icon: "pattern",
          part: () => coverageExample(input),
        },
        ...patterns(site),
      ],
    },
    {
      name: "Planning & procurement",
      items: roleItems(
        "order",
        "demand",
        "available",
        "open",
        "purchase",
        "await",
      ),
    },
    {
      name: "Inventory & warehouse",
      hint: "Use Material flow in Starter processes for an editable example with no external links.",
      items: roleItems(
        "inventory",
        "quarantine",
        "release",
        "putaway",
        "reserve",
        "pick",
        "issue",
      ),
    },
    {
      name: "Events & conditions",
      items: roleItems("arrived", "released", "reorder", "ready"),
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
