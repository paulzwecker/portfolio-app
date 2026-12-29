import { weekRoutes } from "./week-routes";
import { deliveryLeadDays } from "./material-policy";
import type { Material, Product, Site } from "./model";
import { stockLocation } from "./inventory-policy";
import { acceptsMaterial, isStore } from "./places";
import { laboratory } from "./process-ports";
import type {
  ProcessBlock,
  ProcessGraph,
  ProcessEdge,
  ProcessGroup,
  ProcessKind,
} from "./process-v7";

// A role survives renaming, copying and insertion into a different product.
// Only the inventory block binds a material and location. The other steps
// inherit the nearest such binding and cannot silently diverge from it.
export const materialRoles = {
  order: ["Order planned", "event", "Start one material request"],
  demand: [
    "Calculate demand",
    "activity",
    "Read one batch from the bill of materials",
  ],
  inventory: [
    "Inventory",
    "activity",
    "Link material and storage to a receiving process",
  ],
  available: [
    "Material available?",
    "decision",
    "Compare released stock with demand",
  ],
  open: [
    "Open purchase covers shortage?",
    "decision",
    "Check confirmed deliveries first",
  ],
  purchase: [
    "Purchase order",
    "message",
    "Cover only the shortage in whole containers",
  ],
  await: [
    "Await delivery",
    "wait",
    "Wait for scheduled arrivals and inbound delay",
  ],
  receipt: ["Goods receipt", "activity", "Receive a material lot"],
  quarantine: ["Quarantine lot", "message", "Block use of a failed delivery"],
  release: ["Release stock", "message", "Approve the inspected lot"],
  putaway: [
    "Putaway",
    "activity",
    "Store the released lot at the linked location",
  ],
  reserve: [
    "Reserve material",
    "activity",
    "Allocate stock to the production order",
  ],
  pick: ["Pick material", "activity", "Prepare the reserved quantity"],
  issue: [
    "Issue material",
    "activity",
    "Hand over material to the production route",
  ],
  ready: [
    "All materials ready",
    "event",
    "Release downstream work once every input is ready",
  ],
  reorder: [
    "Stock below threshold?",
    "decision",
    "Check the location's reorder point",
  ],
  arrived: ["Delivery arrived", "event", "Notify the receiving team"],
  released: [
    "Call off reservation",
    "event",
    "Call off the reservation for production",
  ],
} as const satisfies Record<string, readonly [string, ProcessKind, string]>;
export type MaterialRole = keyof typeof materialRoles;

function defaultInput(site: Site, product?: Product) {
  const materials = (site.materials ?? []).filter(
    (m) => deliveryLeadDays(site, m) !== undefined,
  );
  const inputs = product?.steps.flatMap((s) => s.inputs) ?? [];
  for (const input of inputs) {
    const material = materials.find((m) => m.id === input.materialId);
    if (material) return material;
  }
  return materials[0];
}

function storeFor(
  site: Site,
  product: Product | undefined,
  material: Material,
) {
  const policy = site.inventory?.find((p) => p.materialId === material.id);
  if (policy)
    return site.assets.find(
      (a) => a.id === policy.locationId && stockLocation(a, material.id, site),
    )?.id;
  const flow = product?.flows?.find(
    (f) =>
      f.kind === "material" &&
      f.materialId === material.id &&
      "assetId" in f.from &&
      site.assets.some(
        (a) =>
          "assetId" in f.from &&
          a.id === f.from.assetId &&
          isStore(a.kind) &&
          stockLocation(a, material.id, site),
      ),
  );
  if (flow && "assetId" in flow.from) return flow.from.assetId;
  // Prefer a mapped store over the first generic room on the floor plan.
  const mapped = site.assets.find(
    (a) =>
      isStore(a.kind) &&
      (acceptsMaterial(a.place, material.id) ||
        a.storage?.uses?.some(
          (u) => u.role === "random" && acceptsMaterial(u.place, material.id),
        )) &&
      stockLocation(a, material.id, site),
  );
  return (
    mapped?.id ??
    site.assets.find((a) => stockLocation(a, material.id, site))?.id
  );
}

export function materialBlock(
  role: MaterialRole,
  site: Site,
  product?: Product,
): ProcessBlock {
  const [name, kind] = materialRoles[role];
  const base: ProcessBlock = { id: role, name, kind, flowRole: role };
  switch (role) {
    case "inventory": {
      const m = defaultInput(site, product);
      return {
        ...base,
        materialId: m?.id,
        to: m ? storeFor(site, product, m) : undefined,
      };
    }
    case "available":
    case "open":
    case "reorder":
      return { ...base, condition: "inventory" };
    case "quarantine":
      return {
        ...base,
        hold: true,
        owner: "Quality",
        signal: "lot-quarantined",
      };
    case "release":
      return { ...base, owner: "Quality", signal: "lot-released" };
    case "receipt":
    case "putaway":
    case "pick":
    case "issue":
      return {
        ...base,
        owner: "Warehouse",
        minutes: role === "receipt" || role === "pick" ? 5 : 10,
        people: 1,
      };
    case "demand":
      return { ...base, owner: "Planning" };
    case "purchase":
      return { ...base, owner: "Purchasing" };
    default:
      return base;
  }
}

export function materialFlow(site: Site, product?: Product): ProcessGraph {
  const groups = [
    { id: "flow", name: "Material flow" },
    { id: "receiving", name: "Receiving", parentId: "flow" },
    { id: "supply", name: "Material supply", parentId: "flow" },
  ];
  const block = (role: MaterialRole, groupId = "flow") => ({
    ...materialBlock(role, site, product),
    groupId,
  });
  const test = laboratory();
  const [pass, fail, retry] = test.outcomes!;
  const blocks: ProcessBlock[] = [
    block("order"),
    block("demand"),
    block("inventory"),
    block("available"),
    block("open"),
    block("purchase"),
    block("await"),
    block("arrived"),
    block("receipt", "receiving"),
    {
      id: "sample",
      name: "Take sample",
      groupId: "receiving",
      kind: "activity",
      owner: "Lab",
      people: 1,
      minutes: 5,
      inputRequired: true,
    },
    {
      ...test,
      id: "inspection",
      assetId: site.assets.find((a) => a.kind === "lab")?.id,
      groupId: "receiving",
    },
    {
      id: "disposition",
      name: "Inspection result",
      kind: "decision",
      groupId: "receiving",
    },
    block("quarantine", "receiving"),
    block("release", "receiving"),
    block("putaway", "receiving"),
    block("reserve", "supply"),
    block("released", "supply"),
    block("pick", "supply"),
    block("issue", "supply"),
    block("ready", "supply"),
  ];
  return {
    groups,
    blocks,
    edges: [
      { from: "order", to: "demand", kind: "information" },
      { from: "demand", to: "inventory", kind: "information" },
      { from: "inventory", to: "available", kind: "information" },
      { from: "available", when: "yes", to: "reserve", kind: "control" },
      { from: "available", when: "no", to: "open", kind: "control" },
      { from: "open", when: "yes", to: "await", kind: "control" },
      { from: "open", when: "no", to: "purchase", kind: "control" },
      { from: "purchase", to: "await", kind: "information" },
      { from: "await", to: "arrived", kind: "control" },
      { from: "arrived", to: "receipt", kind: "information" },
      { from: "receipt", to: "sample", kind: "material" },
      { from: "sample", to: "inspection", kind: "material" },
      { from: "inspection", to: "disposition", kind: "information" },
      { from: "disposition", to: "release", when: pass.id, kind: "control" },
      { from: "disposition", to: "quarantine", when: fail.id, kind: "control" },
      {
        from: "disposition",
        to: "inspection",
        when: retry.id,
        kind: "control",
        retryLimit: 1,
      },
      { from: "release", to: "putaway", kind: "information" },
      {
        from: "putaway",
        to: "reserve",
        kind: "material",
        name: "Stock available",
      },
      { from: "reserve", to: "released", kind: "information" },
      { from: "released", to: "pick", kind: "information" },
      { from: "pick", to: "issue", kind: "material" },
      { from: "issue", to: "ready", kind: "material" },
    ],
  };
}

type Chain = {
  order?: ProcessBlock;
  released?: ProcessBlock;
  inventory?: ProcessBlock;
  receiving?: ProcessGroup;
  release?: ProcessBlock;
  pick?: ProcessBlock;
  issue?: ProcessBlock;
  ready?: ProcessBlock;
};

// A block belongs to the nearest enclosing inventory, including when a
// complete workflow is nested inside a different flow. Never fall through
// from an ambiguous group to an unrelated store on the same canvas.
export function materialChains(graph: ProcessGraph) {
  const groups = new Map(graph.groups.map((g) => [g.id, g]));
  const scopes = new Map<string | undefined, ProcessBlock[]>();
  for (const b of graph.blocks)
    if (b.flowRole === "inventory") scopes.set(b.groupId, []);
  for (const b of graph.blocks) {
    if (!b.flowRole && !b.read && !b.predicate) continue;
    let id = b.groupId;
    for (let depth = 0; id && !scopes.has(id) && depth < groups.size; depth++)
      id = groups.get(id)?.parentId;
    scopes.get(id)?.push(b);
  }
  const chains = new Map<string, Chain>();
  for (const members of scopes.values()) {
    const one = (role: MaterialRole) => {
      const matches = members.filter((b) => b.flowRole === role);
      return matches.length === 1 ? matches[0] : undefined;
    };
    const id = one("receipt")?.groupId;
    const chain = {
      order: one("order"),
      released: one("released"),
      inventory: one("inventory"),
      receiving: id ? groups.get(id) : undefined,
      release: one("putaway"),
      pick: one("pick"),
      issue: one("issue"),
      ready: one("ready"),
    };
    for (const b of members) chains.set(b.id, chain);
  }
  return chains;
}

export function materialChain(graph: ProcessGraph, blockId: string): Chain {
  return materialChains(graph).get(blockId) ?? {};
}

export function materialRoute(
  graph: ProcessGraph,
  site: Site,
  productId?: string,
  modelId?: string,
) {
  const assets = new Map(graph.blocks.map((b) => [b.id, b.assetId]));
  if (!assets.get("mix") || !assets.get("upper")) return;
  const model = site.workflows?.find((w) => w.id === modelId);
  const target = productId ?? model?.productId;
  const route = weekRoutes(site).routes.find(
    (r) =>
      (!target || r.upper.product.id === target) &&
      (!model?.routeId || r.id === model.routeId) &&
      r.upper.mixer.id === assets.get("mix") &&
      r.upper.film.id === assets.get("upper") &&
      r.tape.id === assets.get("tape") &&
      r.slitter.id === assets.get("slit"),
  );
  if (!route) return;
  return {
    mix: route.upper.mixRecipe,
    upper: route.upper.filmRecipe,
    lower: route.lower.filmRecipe,
    tape: route.tapeRecipe,
    slit: route.slitRecipe,
  };
}

function supplyLinks(
  from: string,
  materialId?: string,
  route?: ReturnType<typeof materialRoute>,
): ProcessEdge[] {
  const step =
    route &&
    Object.entries(route).find(([, recipe]) =>
      recipe.inputs.some((i) => i.materialId === materialId),
    )?.[0];
  const required = (to: string): ProcessEdge => ({
    from,
    to,
    kind: "control",
    name: "Material required",
  });
  if (step && step !== "mix") {
    // When only the bottom film is held, the remaining top film cannot
    // release the tape-line join by itself.
    return step === "lower"
      ? [required(step), required("match")]
      : [required(step)];
  }
  return [
    { from, to: "request", kind: "information", name: "Material released" },
    required("ready"),
  ];
}

// Proposals are optional. Only the reviewed edge delta is applied by the
// editor. A custom route, hand-over, or delay always stays under manual control.
export function materialConnectionProposal(
  graph: ProcessGraph,
  site: Site,
  inventoryId: string,
  materialId: string,
  modelId?: string,
) {
  const { order, released, ready, inventory } = materialChain(
    graph,
    inventoryId,
  );
  if (!order || !ready || !inventory || !released) return;
  const byId = new Map(graph.blocks.map((b) => [b.id, b.kind]));
  const connected = (from: string, to: string) =>
    graph.edges.some((e) => e.from === from && e.to === to);
  const scheduled = byId.get("planned") === "event";
  if (
    byId.get("order") !== "event" ||
    byId.get("fork") !== "split" ||
    byId.get("request") !== "message" ||
    byId.get("ready") !== "join" ||
    (scheduled && !connected("planned", "order")) ||
    !connected("order", "fork") ||
    !connected("fork", "request")
  )
    return;
  const route = materialRoute(graph, site, undefined, modelId);
  if (
    !route ||
    !Object.values(route).some((r) =>
      r.inputs.some((i) => i.materialId === materialId),
    )
  )
    return;
  const trigger = scheduled ? "planned" : "order";
  const inputs = graph.edges.filter((e) => e.to === order.id);
  if (inputs.some((e) => e.from !== trigger)) return;
  const add: ProcessEdge[] = [];
  if (!inputs.length)
    add.push({
      from: trigger,
      to: order.id,
      kind: "information",
      name: "Start demand",
    });
  if (scheduled && !connected("order", released.id)) {
    const callOff = graph.edges.filter((e) => e.to === released.id);
    if (
      callOff.length !== 1 ||
      !graph.blocks.some(
        (b) => b.id === callOff[0].from && b.flowRole === "reserve",
      )
    )
      return;
    add.push({
      from: "order",
      to: released.id,
      kind: "information",
      name: "Release for picking",
    });
  }
  const current = graph.edges.filter((e) => e.from === ready.id);
  const proposed = supplyLinks(ready.id, materialId, route);
  if (!proposed.every((e) => byId.has(e.to))) return;
  // Never replace a hand-written edge, even if its target resembles a
  // default. Only exact, untimed sets from the route suggestions qualify.
  const same = (e: ProcessEdge, other: ProcessEdge) =>
    e.to === other.to &&
    e.kind === other.kind &&
    e.name === other.name &&
    e.owner == null &&
    e.minutes == null &&
    e.people == null &&
    e.when == null &&
    e.retryLimit == null;
  if (
    current.length &&
    !Object.values(route).some((r) =>
      r.inputs.some((i) => {
        const previous = supplyLinks(ready.id, i.materialId, route);
        return (
          previous.length === current.length &&
          previous.every((edge) => current.some((e) => same(e, edge)))
        );
      }),
    )
  )
    return;
  const remove = current.filter((e) => !proposed.some((p) => same(e, p)));
  add.push(...proposed.filter((p) => !current.some((e) => same(e, p))));
  if (!add.length && !remove.length) return;
  const edges = [...graph.edges.filter((e) => !remove.includes(e)), ...add];
  return { add, remove, edges, separateRelease: scheduled };
}
