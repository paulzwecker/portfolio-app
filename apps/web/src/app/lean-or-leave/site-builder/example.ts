import { defaultPlace, isPlace } from "./places";
import { exampleSample } from "./sample-plan";
import {
  type Asset,
  type Material,
  type Flow,
  type Site,
  type Kind,
  type Product,
  type Step,
  type Person,
  type Shift,
  uid,
  isMachine,
} from "./model";

type Template = [
  width: number,
  height: number,
  capacity: number,
  crew: number,
  prefix: string,
];
const templates: Record<Kind, Template> = {
  hall: [130, 85, 0, 0, "Halle"],
  wall: [24, 0.5, 0, 0, "Wand"],
  road: [40, 6, 0, 0, "Weg"],
  mixer: [10, 11, 500, 2, "M"],
  film: [20, 11, 35, 2, "F"],
  tape: [28, 11, 12, 3, "T"],
  slitter: [15, 11, 25, 2, "S"],
  rewinder: [13, 11, 20, 2, "U"],
  freezer: [19, 13, 18, 0, "TK"],
  cold: [14, 13, 6, 0, "K"],
  room: [17, 13, 8, 0, "RT"],
  rack: [7, 11, 8, 0, "R"],
  buffer: [7, 11, 6, 0, "P"],
  inbound: [12, 7, 4, 0, "AN"],
  outbound: [12, 7, 4, 0, "AB"],
  kanban: [10, 7, 4, 0, "KB"],
  lab: [14, 13, 3, 0, "Labor"],
};
export function createAsset(kind: Kind, assets: Asset[], id = uid()): Asset {
  const [width, height, capacity, crew, prefix] = templates[kind];
  let n = 1;
  const label = () => prefix + (prefix.length > 2 ? " " : "") + n;
  while (assets.some((a) => a.name === label())) n++;
  const asset: Asset = {
    name: label(),
    id,
    kind,
    width,
    height,
    x: 0,
    y: 0,
    capacity,
    crew,
    parts: [],
    ports: [],
  };
  if (isPlace(kind)) asset.place = defaultPlace(kind);
  if (isMachine(asset)) {
    asset.parts = [
      {
        name:
          kind === "mixer"
            ? "Rührwerk"
            : kind === "slitter"
              ? "Messersatz"
              : "Andruckwalze",
        hours: kind === "slitter" ? 180 : 500,
      },
      { name: "Antrieb", hours: 1500 },
    ];
    asset.ports = [
      { name: "Anlieferung", type: "in", side: "W", offset: 50 },
      { name: "Abholung", type: "out", side: "E", offset: 50 },
    ];
  }
  return asset;
}

function product(special: boolean): Product {
  const resin = special ? "H2" : "H1";
  const mixers = special ? ["M2", "M3"] : ["M1", "M2", "M3"];
  const films = special ? ["F2"] : ["F1", "F2"];
  const tapes = special ? ["T2"] : ["T1", "T2"];
  const slitters = special ? ["S2"] : ["S1", "S2"];
  const input = (name: string, amount: number, unit = "kg") => ({
    name,
    amount,
    unit,
  });
  const phases = (minutes: number, clean: number) => [
    { name: "Rüsten", minutes: 15 },
    { name: "Produktion", minutes },
    { name: "Reinigung", minutes: clean },
  ];
  const film = (id: string, name: string): Step => ({
    id,
    name,
    kind: "film",
    machines: films,
    inputs: [
      input("Harz " + resin, special ? 48 : 40),
      input("Trägerpapier", 1000, "m"),
      input("Wickelkern", 1, "Stk"),
    ],
    phases: phases(special ? 40 : 30, 10),
    rework: ["U1"],
  });
  const steps: Step[] = [
    {
      id: "resin",
      name: "Harz " + resin + " mischen",
      kind: "mixer",
      machines: mixers,
      inputs: special
        ? [input("Basisharz B", 390), input("Zuschlag B", 110)]
        : [
            input("Basisharz A", 405),
            input("Zuschlag A", 80),
            input("Zusatz C", 15),
          ],
      phases: [
        { name: "Dosieren", minutes: 30 },
        { name: "Produktion", minutes: special ? 525 : 345 },
        { name: "Entleeren", minutes: 15 },
        { name: "Reinigung", minutes: 30 },
      ],
      rework: [],
    },
    film("upper", "Oberfilm"),
    film("lower", "Unterfilm"),
    {
      id: "impreg",
      name: "Imprägnieren",
      kind: "tape",
      machines: tapes,
      inputs: [
        input("Oberfilm", 1000, "m"),
        input("Unterfilm", 1000, "m"),
        input(special ? "Fasern B" : "Fasern A", special ? 180 : 150),
        input("Wickelkern", 2, "Stk"),
      ],
      phases: phases(special ? 115 : 84, 20),
      rework: ["U1", "U2"],
    },
    {
      id: "cut",
      name: "Slit Tapes schneiden",
      kind: "slitter",
      machines: slitters,
      inputs: [input("Mutterrolle", 500, "m"), input("Schmalkern", 155, "Stk")],
      phases: phases(20, 5),
      rework: ["U2"],
    },
  ];
  const pairs = (a: string[], b: string[]): [string, string][] =>
    a.flatMap((x) => b.map((y): [string, string] => [x, y]));
  return {
    id: special ? "b" : "a",
    name: special ? "Boreal · H2" : "Comet · H1",
    steps,
    links: [
      ...["upper", "lower"].map((to) => ({
        from: "resin",
        to,
        pairs: pairs(mixers, films).filter(
          ([a, b]) => special || a !== "M3" || b !== "F2",
        ),
      })),
      ...["upper", "lower"].map((from) => ({
        from,
        to: "impreg",
        pairs: pairs(films, tapes),
      })),
      { from: "impreg", to: "cut", pairs: pairs(tapes, slitters) },
    ],
  };
}

export function exampleSite(): Site {
  const assets: Asset[] = [];
  const add = (
    id: string,
    kind: Kind,
    x: number,
    y: number,
    width?: number,
    height?: number,
    name?: string,
  ) => {
    const asset = createAsset(kind, assets, id);
    Object.assign(asset, {
      x,
      y,
      width: width ?? asset.width,
      height: height ?? asset.height,
      name: name ?? id,
    });
    assets.push(asset);
    return asset;
  };
  add("prod", "hall", 290, 186, 136, 90, "01 · Prepreg");
  add("log", "hall", 119, 188, 128, 88, "02 · Logistik");
  add("shop", "hall", 476, 185, 118, 92, "03 · Technik");
  add("supply", "hall", 290, 60, 136, 82, "04 · Rohstoffe");
  add("shipping", "hall", 291, 322, 135, 85, "05 · Versand");
  add("west", "road", 263, 35, 10, 416, "Weststraße");
  add("east", "road", 446, 35, 10, 416, "Oststraße");
  add("north", "road", 52, 157, 690, 9, "Nordstraße");
  add("south", "road", 52, 296, 690, 9, "Südstraße");
  add("lab", "lab", 498, 202, 34, 25, "Labor");
  add("stock", "room", 139, 204, 82, 48, "Wareneingang");
  add("res", "room", 303, 85, 78, 36, "Fasern & Papier");
  add("ship", "freezer", 303, 340, 68, 49, "Fertigwaren");
  const inner = (
    id: string,
    kind: Kind,
    x: number,
    y: number,
    w?: number,
    h?: number,
    label?: string,
  ) => add(id, kind, x + 290, y + 186, w, h, label);
  inner("way1", "road", 1, 28, 134, 6, "Hauptgang");
  inner("way2", "road", 1, 53, 134, 5, "Mittelgang");
  inner("way3", "road", 1, 78, 134, 5, "Südgang");
  inner("wall1", "wall", 51, 1, 0.7, 23, "Trennwand 1");
  inner("wall2", "wall", 114, 1, 0.7, 23, "Trennwand 2");
  inner("M1", "mixer", 6, 12).capacity = 250;
  inner("M2", "mixer", 21, 12).capacity = 350;
  inner("M3", "mixer", 36, 11, 11, 12).changeovers = [
    { from: "H1", to: "H2", people: 2, setup: 20, cleaning: 40 },
    { from: "H2", to: "H1", people: 2, setup: 25, cleaning: 50 },
    { from: "H1", to: "H2", people: 3, setup: 15, cleaning: 30 },
    { from: "H1", to: "H1", people: 2, setup: 5, cleaning: 10 },
  ];
  inner("AN1", "inbound", 19, 2).place = {
    machineId: "M3",
    material: "Basisharz A",
    materialId: "base",
    occupied: 1,
    incoming: 3,
  };
  inner("AB1", "outbound", 35, 2).place = {
    machineId: "M3",
    material: "Harz H1",
    materialId: "h1",
    occupied: 0,
    incoming: 5,
  };
  inner("TK", "freezer", 56, 10, 19, 14, "Freezer");
  inner("RT", "room", 80, 10, 16, 14, "Auftauen");
  inner("K", "cold", 101, 10, 9, 14, "4 °C");
  inner("KB", "kanban", 119, 10, 12, 14, "Kanban").place = {
    machineId: "T1",
    material: "Fasern A",
    materialId: "fiber",
    occupied: 1,
    incoming: 3,
    reorderAt: 1,
  };
  for (const [index, y] of [38, 63].entries()) {
    const number = index + 1;
    inner("F" + number, "film", 6, y);
    inner("R" + number, "rack", 32, y);
    inner("T" + number, "tape", 45, y, 29);
    inner("P" + number, "buffer", 80, y);
    inner("S" + number, "slitter", 93, y, 17);
    inner("U" + number, "rewinder", 116, y, 14);
  }
  const people: Person[] = [];
  for (const shift of ["Früh", "Spät", "Nacht"] as Shift[]) {
    let n = 1;
    for (const asset of assets.filter(isMachine)) {
      for (let i = 0; i < asset.crew; i++) {
        const code = shift[0] + String(n++).padStart(2, "0");
        const extra =
          asset.kind === "film"
            ? ["F1", "F2"]
            : asset.kind === "tape"
              ? ["S1", "S2"]
              : asset.kind === "mixer"
                ? ["M1", "M2"]
                : [];
        const skills = Array.from(new Set([asset.id, ...extra]));
        people.push({
          id: code,
          name: "Team " + code,
          shift,
          skills:
            asset.id === "M3" && i === 1 && shift === "Früh"
              ? ["M1", "M2"]
              : skills,
        });
      }
    }
  }
  function material(
    id: string,
    name: string,
    container: string,
    quantity: number,
    unit: string,
    storage: string,
    resinBearing = false,
  ): Material {
    return {
      id,
      name,
      container,
      quantity,
      unit,
      storage,
      hazards: [],
      thaw: resinBearing ? 18 : 0,
      warm: 0,
      ...(resinBearing ? { outtime: 100 } : {}),
    };
  }
  const materials = [
    material("base", "Basisharz A", "Fass", 150, "kg", "Rohstofflager"),
    material("h1", "Harz H1", "Fass", 100, "kg", "Freezer", true),
    material("h2", "Harz H2", "Fass", 100, "kg", "Freezer", true),
    material("fiber", "Fasern A", "Spule", 5, "kg", "Faserlager"),
    material("paper", "Trägerpapier", "Rolle", 1000, "m", "Papierlager"),
    material("base-b", "Basisharz B", "Fass", 150, "kg", "Rohstofflager"),
    material("add-a", "Zuschlag A", "Sack", 20, "kg", "Rohstofflager"),
    material("add-b", "Zuschlag B", "Sack", 20, "kg", "Rohstofflager"),
    material("add-c", "Zusatz C", "Eimer", 15, "kg", "Rohstofflager"),
    material("fiber-b", "Fasern B", "Spule", 5, "kg", "Faserlager"),
    material("core", "Wickelkern", "Palette", 20, "Stk", "Regal"),
    material("narrow-core", "Schmalkern", "Karton", 155, "Stk", "Regal"),
    material(
      "upper",
      "Oberfilm",
      "Rolle",
      1000,
      "m",
      "Direkt oder Freezer",
      true,
    ),
    material(
      "lower",
      "Unterfilm",
      "Rolle",
      1000,
      "m",
      "Direkt oder Freezer",
      true,
    ),
    material(
      "roll",
      "Mutterrolle",
      "Rolle",
      500,
      "m",
      "Direkt oder Freezer",
      true,
    ),
    material("slit", "Slit Tapes", "Rolle", 500, "m", "Freezer", true),
  ];
  const products = [product(false), product(true)];
  const move = (
    id: string,
    from: string,
    to: string,
    materialId: string,
    name: string,
    method: "direct" | "jit" | "kanban" = "direct",
  ): Flow => ({
    id,
    kind: "material",
    from: { assetId: from },
    to: { assetId: to },
    name,
    materialId,
    method,
  });
  products[0].flows = [
    move("supply", "AN1", "M3", "base", "Dosieren"),
    move("unload", "M3", "AB1", "h1", "Abfüllen"),
    {
      ...move("freeze", "AB1", "TK", "h1", "Einlagern"),
      minutes: 60,
      people: 1,
    },
    move("thaw", "TK", "RT", "h1", "Zum Auftauen"),
    move("order", "RT", "F1", "h1", "Harz bereitstellen", "jit"),
    move("paper", "res", "F1", "paper", "Papier bereitstellen"),
    move("top", "F1", "T1", "upper", "Oberfilm zuführen"),
    move("bottom", "F1", "T1", "lower", "Unterfilm zuführen"),
    move("fibers", "KB", "T1", "fiber", "Fasern nachfüllen", "kanban"),
    move("slit", "T1", "S1", "roll", "Zum Schneiden"),
    move("store", "S1", "ship", "slit", "Fertigware einlagern"),
    {
      id: "call",
      kind: "information",
      from: { assetId: "F1" },
      to: { role: "Logistik" },
      name: "Harz anfordern",
      channel: "analog",
      minutes: 5,
      people: 1,
    },
    {
      id: "request",
      kind: "information",
      from: { assetId: "M3" },
      to: { role: "Logistik" },
      name: "Abholung anmelden",
      channel: "analog",
      minutes: 5,
      people: 1,
    },
  ];
  products[0].steps[0].sample = exampleSample("lab");
  for (const p of products)
    for (const s of p.steps)
      for (const item of s.inputs) {
        const material = materials.find((m) => m.name === item.name);
        if (material) item.materialId = material.id;
      }
  return {
    name: "Werk 07",
    width: 800,
    height: 500,
    assets,
    people,
    materials,
    products,
  };
}
export function emptySite(): Site {
  return {
    recipeVersion: 6,
    name: "Neues Werk",
    width: 800,
    height: 500,
    assets: [],
    people: [],
    products: [],
  };
}
