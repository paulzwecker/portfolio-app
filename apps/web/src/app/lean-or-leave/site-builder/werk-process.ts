import { handoffs, sourceId } from "./storage-uses";
import { matchingHandoff } from "./places";
import type { Site, Asset, Recipe, Step } from "./model";
import type {
  ProcessGraph,
  ProcessBlock,
  ProcessEdge,
  ProcessState,
} from "./process-v7";
import { inspectionSteps } from "./lab-protocol";
import { activeProductionSample } from "./sample-plan";
import { supportSettings } from "./support";
import type { WeekRoute } from "./week-model";
import { weekRoutes } from "./week-routes";

export type Workflow = {
  id: string;
  name: string;
  graph: ProcessGraph;
  routeId?: string;
  productId?: string;
};

export function workflowProduct(
  model: Workflow | undefined,
  routes: WeekRoute[],
) {
  return (
    model?.productId ??
    (model?.routeId
      ? routes.find((r) => r.id === model.routeId)?.upper.product.id
      : undefined)
  );
}

export function linkedBlocks(graph: ProcessGraph, id: string) {
  return graph.blocks.filter(
    (b) =>
      [b.assetId, b.skillId, b.from, b.to].includes(id) ||
      b.alternatives?.includes(id),
  );
}

export function productionModel(site: Site, route: WeekRoute): ProcessGraph {
  const b = route.upper,
    m = b.mixer,
    f = b.film,
    t = route.tape,
    s = route.slitter;
  const { oven, supply, creel } = supportSettings(site);
  const blocks: ProcessBlock[] = [],
    edges: ProcessEdge[] = [];
  const groups: ProcessGraph["groups"] = [];
  function group(id: string, name: string, parentId?: string) {
    groups.push({ id, name, parentId });
  }
  group("resin", "Resin production");
  group("prep", "Preparation", "resin");
  group("temper", "Preheating", "prep");
  group("charge", "Batching and filling", "resin");
  group("cold", "Cold chain");
  group("coating", "Film production");
  group("pair", "Film pair", "coating");
  group("analysis", "Sampling and lab", "coating");
  group("delivery", "Supply", "coating");
  group("finish", "Tape and shipping");
  group("press", "Impregnate", "finish");
  group("cut", "Slitting and testing", "finish");
  function add(
    groupId: string,
    id: string,
    name: string,
    kind: ProcessBlock["kind"],
    attrs: Partial<ProcessBlock> = {},
  ) {
    blocks.push({ id, groupId, name, kind, ...attrs });
  }
  function connect(
    from: string,
    to: string,
    kind: ProcessEdge["kind"] = "control",
    when?: ProcessEdge["when"],
    name?: string,
  ) {
    edges.push({ from, to, kind, when, name });
  }
  function path(...ids: string[]) {
    for (let i = 1; i < ids.length; i++) connect(ids[i - 1], ids[i]);
  }
  function move(
    group: string,
    id: string,
    name: string,
    from: string,
    to: string,
    minutes: number,
    materialId?: string,
    assetId?: string,
    skillId?: string,
  ) {
    add(group, id, name, "transport", {
      from,
      to,
      minutes: Math.ceil(minutes),
      materialId,
      assetId,
      people: 1,
      skillId,
    });
  }
  function production(
    group: string,
    id: string,
    name: string,
    a: Asset,
    recipe: Recipe,
  ) {
    const states: ProcessState[] = recipe.phases.map((p, i, all) => ({
      id: "phase" + i,
      name: p.name,
      minutes: Math.ceil(p.minutes),
      next: i + 1 < all.length ? "phase" + (i + 1) : undefined,
    }));
    add(group, id, name, "activity", { assetId: a.id, people: a.crew, states });
  }

  const warmMaterial = site.materials?.find(
    (item) =>
      item.warm > 0 && b.mixRecipe.inputs.some((i) => i.materialId === item.id),
  );
  const physical = new Set(site.assets.map((a) => a.id));
  function local(id: string) {
    while (physical.has(id)) id = "_" + id;
    return id;
  }
  const stock =
    site.assets.find((x) => x.id === "stock")?.id ?? local("warehouse");
  const lab =
    b.lab?.id ??
    site.assets.find((a) => a.kind === "lab")?.id ??
    local("test-bench");
  const pickups = handoffs(site).filter((a) => a.kind === "outbound");
  blocks.push(
    {
      id: "planned",
      name: "Order scheduled",
      kind: "event",
      owner: "Planning",
      signal: "Order scheduled",
    },
    { id: "order", name: "Order released", kind: "event", owner: "Planning" },
  );
  connect("planned", "order", "information", undefined, "Production slot");
  add("prep", "fork", "Start preparation", "split");
  add("prep", "request", "Request raw material", "message", {
    minutes: 5,
    signal: "Request",
  });
  add("temper", "warm", "Preheating needed?", "decision", {
    condition: "warm",
  });
  move(
    "temper",
    "load",
    "Load oven",
    stock,
    local("oven"),
    oven.load,
    warmMaterial?.id,
    local("forklift"),
  );
  add("temper", "heat", "Hold temperature", "activity", {
    assetId: local("oven"),
    minutes: Math.ceil((warmMaterial?.warm ?? 0) * 60),
  });
  move(
    "temper",
    "unload",
    "Unload oven",
    local("oven"),
    m.id,
    oven.unload + supply.travel,
    warmMaterial?.id,
    local("forklift"),
  );
  move(
    "temper",
    "direct",
    "Stage directly",
    stock,
    m.id,
    supply.travel,
    warmMaterial?.id,
    local("forklift"),
  );
  add("prep", "clean", "Prepare mixer", "activity", {
    assetId: m.id,
    times: [
      { people: 2, minutes: 25 },
      { people: 3, minutes: 19 },
    ],
  });
  add("prep", "ready", "Mixer and material ready", "join");
  path("order", "fork", "clean", "ready");
  connect("fork", "request");
  connect("request", "warm", "information");
  connect("warm", "load", "control", "yes");
  connect("warm", "direct", "control", "no");
  path("load", "heat", "unload");
  connect("unload", "ready", "material");
  connect("direct", "ready", "material");
  production("charge", "mix", "Make resin", m, b.mixRecipe);
  add("charge", "collect", "Announce pickup", "message", {
    minutes: 3,
    signal: "Pickup order",
  });
  move(
    "charge",
    "crate",
    "Drop off containers",
    m.id,
    sourceId(b.outbound.id),
    b.unload,
    b.material.id,
    undefined,
    m.id,
  );
  path("ready", "mix", "crate", "collect");
  move(
    "cold",
    "store",
    "Put away",
    sourceId(b.outbound.id),
    b.freezer.id,
    b.inbound,
    b.material.id,
    local("forklift"),
  );
  move(
    "cold",
    "retrieve",
    "Retrieve",
    b.freezer.id,
    b.thaw.id,
    b.outboundMinutes,
    b.material.id,
    local("forklift"),
  );
  add("cold", "thaw", "Thaw", "wait", {
    minutes: Math.ceil((b.material.thaw ?? 0) * 60),
    assetId: b.thaw.id,
  });
  move(
    "cold",
    "feed",
    "Resin to film line",
    b.thaw.id,
    f.id,
    b.feed,
    b.material.id,
    local("forklift"),
  );
  connect("collect", "store", "information");
  connect("crate", "store", "material");
  path("store", "retrieve", "thaw", "feed");

  production("pair", "upper", "Coat top film", f, b.filmRecipe);
  connect("feed", "upper", "material");
  const matrix = f.changeEvents?.times
    .filter(
      (x) =>
        x.activity === "paper" &&
        x.from === route.resin &&
        x.to === route.resin,
    )
    .map(({ people, minutes }) => ({ people, minutes }));
  add("pair", "paper", "Change paper", "activity", {
    assetId: f.id,
    people: f.crew,
    minutes: 12,
    priority: 3,
    times: matrix,
  });
  production("pair", "lower", "Coat bottom film", f, route.lower.filmRecipe);
  function qc(
    group: string,
    key: string,
    source: string,
    step: Step,
    asset: Asset,
    material: string,
  ) {
    const p = activeProductionSample(site, step);
    if (!p) return source;
    const label =
      key === "top"
        ? "Top film"
        : key === "bottom"
          ? "Bottom film"
          : asset.name;
    const target = p.labId ?? lab;
    add(group, key + "Sample", label + " · Collect sample", "activity", {
      skillId: asset.id,
      minutes: p.sampling,
      people: p.people,
      priority: 2,
    });
    move(
      group,
      key + "Move",
      label + " · Deliver sample",
      asset.id,
      target,
      p.transport,
      material,
      local("courier"),
    );
    add(group, key + "Notice", label + " · Notify lab", "message", {
      minutes: p.notification,
      signal: key + "-notification",
    });
    add(group, key + "Schedule", label + " · Schedule test", "activity", {
      owner: "Lab",
      assetId: local("lab-team"),
      minutes: p.scheduling,
    });
    const protocol = inspectionSteps(
      target,
      p.labWork,
      p.measurement,
      "Measure",
    );
    const id = (name: string) =>
      key +
      (name === "inspect"
        ? "Test"
        : name === "lab-prep"
          ? "Prepare"
          : "Review");
    for (const block of protocol.blocks)
      blocks.push({
        ...block,
        groupId: group,
        id: id(block.id),
        name: label + " · " + block.name,
      });
    add(group, key + "Report", label + " · Report result", "message", {
      owner: "Lab",
      minutes: p.feedback,
      signal: key + "-result",
    });
    connect(source, key + "Sample");
    connect(key + "Sample", key + "Move", "material");
    connect(key + "Sample", key + "Notice", "information");
    connect(key + "Notice", key + "Schedule", "information");
    connect(key + "Move", key + "Schedule", "material");
    connect(key + "Schedule", id(protocol.start));
    for (const edge of protocol.edges)
      connect(id(edge.from), id(edge.to), edge.kind);
    connect(id(protocol.release), key + "Report", "information");
    return key + "Report";
  }
  const rqc = qc("charge", "resinQc", "mix", b.mixStep, m, b.material.id);
  connect(rqc, "retrieve", "information");
  function handoff(
    key: string,
    source: string,
    step: Step,
    material: string,
    label: string,
  ) {
    const output = site.materials?.find((m) => m.id === material);
    const pickup = output && matchingHandoff(site, pickups, f.id, output);
    const pick = pickup && sourceId(pickup.id);
    const off = key + "Off";
    if (pick) {
      move(
        "pair",
        off,
        label + " drop-off",
        f.id,
        pick,
        3,
        material,
        undefined,
        f.id,
      );
      connect(source, off, "material");
    }
    const start = pick ? off : source;
    const checked = qc("analysis", key, start, step, f, material);
    add("delivery", key + "Order", label + " call-off", "message", {
      signal: key + "-trip",
      minutes: 3,
    });
    connect(start, key + "Order", "information");
    move(
      "delivery",
      key + "Roll",
      label + " to tape line",
      pick ?? f.id,
      t.id,
      route.filmMove,
      material,
      local("forklift"),
    );
    connect(key + "Order", key + "Roll", "information");
    if (start !== checked) connect(checked, key + "Roll", "information");
    connect(start, key + "Roll", "material");
    return start;
  }
  const top = handoff(
    "top",
    "upper",
    b.filmStep,
    route.upperMaterial.id,
    "Top film",
  );
  path(top, "paper", "lower");
  handoff(
    "bottom",
    "lower",
    route.lower.filmStep,
    route.lowerMaterial.id,
    "Bottom film",
  );
  add("delivery", "creel", "Prepare fibres", "activity", {
    assetId: local("creel"),
    minutes: creel.minutes,
    people: creel.operators,
    skillId: t.id,
  });
  connect("upper", "creel");
  add("delivery", "match", "Film pair and fibres ready", "join");
  for (const key of ["topRoll", "bottomRoll", "creel"])
    connect(key, "match", "material");
  production("press", "tape", "Produce tape", t, route.tapeRecipe);
  connect("match", "tape", "material");
  const release = qc(
    "press",
    "masterQc",
    "tape",
    route.tapeStep,
    t,
    route.rollMaterial.id,
  );
  move(
    "press",
    "master",
    "Master roll to slitter",
    t.id,
    s.id,
    route.rollMove,
    route.rollMaterial.id,
    local("forklift"),
  );
  connect(release, "master", "material");
  production("cut", "slit", "Slit master roll", s, route.slitRecipe);
  connect("master", "slit", "material");
  const check = qc(
    "cut",
    "slitQc",
    "slit",
    route.slitStep,
    s,
    route.slitMaterial.id,
  );
  add(
    "cut",
    "decision",
    check === "slit" ? "Suspect roll?" : "Suspect after testing?",
    "decision",
    {
      condition: "suspect",
    },
  );
  add("finish", "hold", "Hold roll and notify QA", "message", {
    signal: "On hold",
    hold: true,
    minutes: 5,
  });
  add("finish", "pack", "Pack", "activity", {
    people: 1,
    minutes: 15,
    skillId: s.id,
  });
  move(
    "finish",
    "send",
    "Hand over to shipping",
    s.id,
    site.assets.find((x) => x.id === "ship")?.id ?? local("shipping-dock"),
    60,
    route.slitMaterial.id,
    local("forklift"),
  );
  connect(check, "decision", "information");
  connect("decision", "hold", "control", "yes");
  connect("decision", "pack", "control", "no");
  connect("pack", "send", "material");
  const resources = [
    { id: local("oven"), name: "Oven", capacity: oven.slots },
    {
      id: local("forklift"),
      name: "Transport service",
      capacity: supply.vehicles,
    },
    { id: local("creel"), name: "Creel", capacity: creel.slots },
    { id: local("courier"), name: "Sample courier", capacity: 1 },
    { id: local("lab-team"), name: "Test scheduling", capacity: 1 },
    ...(stock === local("warehouse")
      ? [{ id: stock, name: "Warehouse", capacity: 1 }]
      : []),
    ...(lab === local("test-bench")
      ? [{ id: lab, name: "Test station", capacity: 1 }]
      : []),
    ...(!site.assets.some((x) => x.id === "ship")
      ? [{ id: local("shipping-dock"), name: "Shipping", capacity: 1 }]
      : []),
  ];
  return { groups, blocks, edges, resources };
}

// Split only the old factory template, never a custom entry event or a
// frozen study. Retain the release ID and references from existing bindings.
export function planningEvents(site: Site): Site {
  let changed = false;
  const workflows = site.workflows?.map((workflow) => {
    const { graph } = workflow;
    const entry = graph.blocks.find((block) => block.id === "order");
    if (
      !workflow.routeId ||
      !entry ||
      entry.kind !== "event" ||
      entry.name !== "Schedule order" ||
      entry.groupId !== "prep" ||
      Object.keys(entry).some(
        (k) => !["id", "kind", "groupId", "name", "position"].includes(k),
      ) ||
      !graph.groups.some(
        (g) => g.id === "prep" && g.parentId === "resin" && !g.shared,
      ) ||
      graph.groups.some((g) =>
        g.shared?.members.some((m) => m.id === "order"),
      ) ||
      graph.blocks.some((b) => b.id === "planned") ||
      graph.edges.some(
        (e) => e.to === entry.id || (e.from === entry.id && e.to !== "fork"),
      ) ||
      !graph.edges.some(
        (e) => e.from === entry.id && e.to === "fork" && e.kind === "control",
      ) ||
      graph.blocks.length >= 512 ||
      graph.edges.length >= 1024
    )
      return workflow;
    const blocks: ProcessBlock[] = graph.blocks.flatMap((b): ProcessBlock[] =>
      b === entry
        ? [
            {
              id: "planned",
              name: "Order scheduled",
              kind: "event",
              owner: "Planning",
              signal: "Order scheduled",
            },
            {
              id: "order",
              name: "Order released",
              kind: "event",
              owner: "Planning",
            },
          ]
        : [b],
    );
    const edges: ProcessEdge[] = [
      {
        from: "planned",
        to: "order",
        kind: "information",
        name: "Production slot",
      },
      ...graph.edges,
    ];
    changed = true;
    return { ...workflow, graph: { ...graph, blocks, edges } };
  });
  return changed ? { ...site, workflows } : site;
}

export function fromRoute(site: Site, r: WeekRoute, id: string): Workflow {
  return {
    id,
    name: [
      r.upper.product.name,
      r.upper.mixer.name,
      r.upper.film.name,
      r.tape.name,
      r.slitter.name,
    ].join(" · "),
    routeId: r.id,
    graph: productionModel(site, r),
  };
}

export function werkModels(site: Site) {
  const routes = weekRoutes(site).routes;
  const models = [
    ["h2-a-c", "M2", "F2"],
    ["h1-a-g", "M1", "F1"],
  ].flatMap(([p, m, f], i) => {
    const r = routes.find(
      (x) =>
        x.upper.product.id === p &&
        x.upper.mixer.id === m &&
        x.upper.film.id === f,
    );
    return r ? [fromRoute(site, r, "line" + (2 - i))] : [];
  });
  return [...models, trainingModel()];
}

// Training assumption only. Show product- and team-dependent paths on the
// same small graph without changing any input or order in the reference week.
function trainingModel(): Workflow {
  return {
    id: "training",
    name: "Exercise · Oven or direct route",
    graph: {
      groups: [],
      resources: [{ id: "training-oven", name: "Training oven", capacity: 1 }],
      blocks: [
        {
          id: "product",
          name: "Was H1-A glass delivered preheated?",
          kind: "decision",
          condition: "product",
          value: "h1-a-g",
        },
        {
          id: "direct",
          name: "Stage directly",
          kind: "activity",
          minutes: 10,
          people: 1,
        },
        {
          id: "load",
          name: "Load oven",
          kind: "activity",
          times: [
            { people: 1, minutes: 20 },
            { people: 2, minutes: 10 },
          ],
        },
        {
          id: "heat",
          name: "Preheating",
          kind: "activity",
          assetId: "training-oven",
          minutes: 480,
        },
        {
          id: "unload",
          name: "Unload oven",
          kind: "activity",
          times: [
            { people: 1, minutes: 20 },
            { people: 2, minutes: 10 },
          ],
        },
        { id: "ready", name: "Material ready", kind: "join" },
        {
          id: "notify",
          name: "Notify mixing team",
          kind: "message",
          signal: "Ready",
          minutes: 5,
        },
      ],
      edges: [
        { from: "product", to: "direct", kind: "control", when: "yes" },
        { from: "product", to: "load", kind: "control", when: "no" },
        { from: "load", to: "heat", kind: "material" },
        { from: "heat", to: "unload", kind: "material" },
        { from: "unload", to: "ready", kind: "material" },
        { from: "direct", to: "ready", kind: "material" },
        { from: "ready", to: "notify", kind: "information" },
      ],
    },
  };
}
