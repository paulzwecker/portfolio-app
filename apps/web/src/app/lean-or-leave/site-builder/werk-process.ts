import type { Site, Asset, Recipe, Step } from "./model";
import type {
  ProcessGraph,
  ProcessBlock,
  ProcessEdge,
  ProcessState,
} from "./process-v7";
import { resolvedSample } from "./sample-plan";
import { supportSettings } from "./support";
import type { WeekRoute } from "./week-model";
import { weekRoutes } from "./week-routes";

export type Workflow = {
  id: string;
  name: string;
  graph: ProcessGraph;
  routeId?: string;
};

export function linkedBlocks(graph: ProcessGraph, id: string) {
  return graph.blocks.filter((b) =>
    [b.assetId, b.skillId, b.from, b.to].includes(id),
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
  group("resin", "Harzherstellung");
  group("prep", "Vorbereitung", "resin");
  group("temper", "Temperieren", "prep");
  group("charge", "Chargieren und Abfüllen", "resin");
  group("cold", "Kühlkette");
  group("coating", "Filmherstellung");
  group("pair", "Filmpaar", "coating");
  group("analysis", "Proben und Labor", "coating");
  group("delivery", "Bereitstellung", "coating");
  group("finish", "Tape und Versand");
  group("press", "Imprägnieren", "finish");
  group("cut", "Schneiden und Prüfen", "finish");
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
  const pick = site.assets.find(
    (a) => a.place?.machineId === f.id && a.kind === "outbound",
  )?.id;
  add("prep", "order", "Auftrag einplanen", "event");
  add("prep", "fork", "Vorbereitung starten", "split");
  add("prep", "request", "Rohstoff anfordern", "message", {
    minutes: 5,
    signal: "Anforderung",
  });
  add("temper", "warm", "Vorwärmen nötig?", "decision", { condition: "warm" });
  move(
    "temper",
    "load",
    "Ofen beladen",
    stock,
    local("oven"),
    oven.load,
    warmMaterial?.id,
    local("forklift"),
  );
  add("temper", "heat", "Temperatur halten", "activity", {
    assetId: local("oven"),
    minutes: Math.ceil((warmMaterial?.warm ?? 0) * 60),
  });
  move(
    "temper",
    "unload",
    "Ofen entladen",
    local("oven"),
    m.id,
    oven.unload + supply.travel,
    warmMaterial?.id,
    local("forklift"),
  );
  move(
    "temper",
    "direct",
    "Direkt bereitstellen",
    stock,
    m.id,
    supply.travel,
    warmMaterial?.id,
    local("forklift"),
  );
  add("prep", "clean", "Mischer vorbereiten", "activity", {
    assetId: m.id,
    times: [
      { people: 2, minutes: 25 },
      { people: 3, minutes: 19 },
    ],
  });
  add("prep", "ready", "Mischer und Material bereit", "join");
  path("order", "fork", "clean", "ready");
  connect("fork", "request");
  connect("request", "warm", "information");
  connect("warm", "load", "control", "yes");
  connect("warm", "direct", "control", "no");
  path("load", "heat", "unload");
  connect("unload", "ready", "material");
  connect("direct", "ready", "material");
  production("charge", "mix", "Harz herstellen", m, b.mixRecipe);
  add("charge", "collect", "Abholung melden", "message", {
    minutes: 3,
    signal: "Abholauftrag",
  });
  move(
    "charge",
    "crate",
    "Gebinde abstellen",
    m.id,
    b.outbound.id,
    b.unload,
    b.material.id,
    undefined,
    m.id,
  );
  path("ready", "mix", "crate", "collect");
  move(
    "cold",
    "store",
    "Einlagern",
    b.outbound.id,
    b.freezer.id,
    b.inbound,
    b.material.id,
    local("forklift"),
  );
  move(
    "cold",
    "retrieve",
    "Auslagern",
    b.freezer.id,
    b.thaw.id,
    b.outboundMinutes,
    b.material.id,
    local("forklift"),
  );
  add("cold", "thaw", "Auftauen", "wait", {
    minutes: Math.ceil((b.material.thaw ?? 0) * 60),
    assetId: b.thaw.id,
  });
  move(
    "cold",
    "feed",
    "Harz zur Filmline",
    b.thaw.id,
    f.id,
    b.feed,
    b.material.id,
    local("forklift"),
  );
  connect("collect", "store", "information");
  connect("crate", "store", "material");
  path("store", "retrieve", "thaw", "feed");

  production("pair", "upper", "Oberfilm beschichten", f, b.filmRecipe);
  connect("feed", "upper", "material");
  const matrix = f.changeEvents?.times
    .filter(
      (x) =>
        x.activity === "paper" &&
        x.from === route.resin &&
        x.to === route.resin,
    )
    .map(({ people, minutes }) => ({ people, minutes }));
  add("pair", "paper", "Papier wechseln", "activity", {
    assetId: f.id,
    people: f.crew,
    minutes: 12,
    priority: 3,
    times: matrix,
  });
  production(
    "pair",
    "lower",
    "Unterfilm beschichten",
    f,
    route.lower.filmRecipe,
  );
  function qc(
    group: string,
    key: string,
    source: string,
    step: Step,
    asset: Asset,
    material: string,
  ) {
    const p = resolvedSample(site, step);
    if (!p) return source;
    const label =
      key === "top" ? "Oberfilm" : key === "bottom" ? "Unterfilm" : asset.name;
    const target = p.labId ?? lab;
    add(group, key + "Sample", label + " · Probe nehmen", "activity", {
      skillId: asset.id,
      minutes: p.sampling,
      people: p.people,
      priority: 2,
    });
    move(
      group,
      key + "Move",
      label + " · Probe bringen",
      asset.id,
      target,
      p.transport,
      material,
      local("courier"),
    );
    add(group, key + "Notice", label + " · Labor informieren", "message", {
      minutes: p.notification,
      signal: key + "-Meldung",
    });
    add(group, key + "Schedule", label + " · Prüfung planen", "activity", {
      assetId: local("lab-team"),
      minutes: p.scheduling,
    });
    add(group, key + "Test", label + " · Messen", "activity", {
      assetId: target,
      minutes: p.measurement,
    });
    add(group, key + "Report", label + " · Befund melden", "message", {
      minutes: p.feedback,
      signal: key + "-Befund",
    });
    connect(source, key + "Sample");
    connect(key + "Sample", key + "Move", "material");
    connect(key + "Sample", key + "Notice", "information");
    connect(key + "Notice", key + "Schedule", "information");
    connect(key + "Move", key + "Schedule", "material");
    connect(key + "Schedule", key + "Test");
    connect(key + "Test", key + "Report", "information");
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
    const off = key + "Off";
    if (pick) {
      move(
        "pair",
        off,
        label + " ablegen",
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
    add("delivery", key + "Order", label + " abrufen", "message", {
      signal: key + "-Fahrt",
      minutes: 3,
    });
    connect(start, key + "Order", "information");
    move(
      "delivery",
      key + "Roll",
      label + " zur Tapeline",
      pick ?? f.id,
      t.id,
      route.filmMove,
      material,
      local("forklift"),
    );
    connect(key + "Order", key + "Roll", "information");
    connect(checked, key + "Roll", "information");
    if (start !== checked) connect(start, key + "Roll", "material");
    return start;
  }
  const top = handoff(
    "top",
    "upper",
    b.filmStep,
    route.upperMaterial.id,
    "Oberfilm",
  );
  path(top, "paper", "lower");
  handoff(
    "bottom",
    "lower",
    route.lower.filmStep,
    route.lowerMaterial.id,
    "Unterfilm",
  );
  add("delivery", "creel", "Fasern vorbereiten", "activity", {
    assetId: local("creel"),
    minutes: creel.minutes,
    people: creel.operators,
    skillId: t.id,
  });
  connect("upper", "creel");
  add("delivery", "match", "Filmpaar und Fasern bereit", "join");
  for (const key of ["topRoll", "bottomRoll", "creel"])
    connect(key, "match", "material");
  production("press", "tape", "Tape herstellen", t, route.tapeRecipe);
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
    "Masterrolle zum Slitter",
    t.id,
    s.id,
    route.rollMove,
    route.rollMaterial.id,
    local("forklift"),
  );
  connect(release, "master", "material");
  production("cut", "slit", "Masterrolle schneiden", s, route.slitRecipe);
  connect("master", "slit", "material");
  const check = qc(
    "cut",
    "slitQc",
    "slit",
    route.slitStep,
    s,
    route.slitMaterial.id,
  );
  add("cut", "decision", "Verdacht nach Prüfung?", "decision", {
    condition: "suspect",
  });
  add("finish", "hold", "Rolle sperren und QS informieren", "message", {
    signal: "Gesperrt",
    minutes: 5,
  });
  add("finish", "pack", "Verpacken", "activity", {
    people: 1,
    minutes: 15,
    skillId: s.id,
  });
  move(
    "finish",
    "send",
    "An Versand übergeben",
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
    { id: local("oven"), name: "Ofen", capacity: oven.slots },
    { id: local("forklift"), name: "Fahrdienst", capacity: supply.vehicles },
    { id: local("creel"), name: "Creel", capacity: creel.slots },
    { id: local("courier"), name: "Probendienst", capacity: 1 },
    { id: local("lab-team"), name: "Prüfplanung", capacity: 1 },
    ...(stock === local("warehouse")
      ? [{ id: stock, name: "Lager", capacity: 1 }]
      : []),
    ...(lab === local("test-bench")
      ? [{ id: lab, name: "Prüfplatz", capacity: 1 }]
      : []),
    ...(!site.assets.some((x) => x.id === "ship")
      ? [{ id: local("shipping-dock"), name: "Versand", capacity: 1 }]
      : []),
  ];
  return { groups, blocks, edges, resources };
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
    name: "Übung · Ofen oder Direktweg",
    graph: {
      groups: [],
      resources: [{ id: "training-oven", name: "Übungsofen", capacity: 1 }],
      blocks: [
        {
          id: "product",
          name: "H1-A Glas vorgewärmt geliefert?",
          kind: "decision",
          condition: "product",
          value: "h1-a-g",
        },
        {
          id: "direct",
          name: "Direkt bereitstellen",
          kind: "activity",
          minutes: 10,
          people: 1,
        },
        {
          id: "load",
          name: "Ofen beladen",
          kind: "activity",
          times: [
            { people: 1, minutes: 20 },
            { people: 2, minutes: 10 },
          ],
        },
        {
          id: "heat",
          name: "Temperieren",
          kind: "activity",
          assetId: "training-oven",
          minutes: 480,
        },
        {
          id: "unload",
          name: "Ofen entladen",
          kind: "activity",
          times: [
            { people: 1, minutes: 20 },
            { people: 2, minutes: 10 },
          ],
        },
        { id: "ready", name: "Material bereit", kind: "join" },
        {
          id: "notify",
          name: "Mischerei informieren",
          kind: "message",
          signal: "Bereit",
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
