import { upgradeSite } from "./recipe-upgrade";
import { campusProgram } from "./campus-products";
import { createAsset } from "./example";
import {
  isMachine,
  type Asset,
  type Kind,
  type MachineKind,
  type Person,
  type Site,
} from "./model";

// Minutes in addition to the routine phases of each batch or roll.
// Deep cleaning depends on what the previous run left in the equipment.
function changeovers(machine: Asset & { kind: MachineKind }) {
  const systems = ["H1", "H2", "H3"];
  if (machine.id === "M3") systems.push("H4");
  const [setup, clean] = {
    mixer: machine.id === "M3" ? [40, 100] : [25, 70],
    film: [20, 45],
    tape: [25, 55],
    slitter: [15, 20],
    rewinder: [10, 15],
  }[machine.kind];
  return systems.flatMap((from, i) =>
    systems.flatMap((to) =>
      [machine.crew, machine.crew + 1].map((people) => {
        const factor = people === machine.crew ? 1 : 0.75;
        return {
          from,
          to,
          people,
          setup: Math.round((from === to ? 5 : setup) * factor),
          cleaning: Math.round((from === to ? 5 : clean + i * 5) * factor),
        };
      }),
    ),
  );
}

function operators(machines: Asset[]) {
  const people: Person[] = [];
  for (const shift of ["Früh", "Spät", "Nacht"] as const) {
    for (const a of machines) {
      const pool =
        a.kind === "mixer"
          ? ["M1", "M2", "M3"]
          : a.kind === "film"
            ? ["F1", "F2"]
            : a.kind === "rewinder"
              ? ["U1", "U2"]
              : ["T1", "T2", "S1", "S2"];
      for (let i = 0; i < a.crew; i++) {
        const id = "P" + String(people.length + 1).padStart(3, "0");
        people.push({ id, name: id, shift, skills: [...pool] });
      }
    }
  }
  return people;
}

export function campusSite(): Site {
  return upgradeSite(legacyCampus());
}

export function legacyCampus(): Site {
  const assets: Asset[] = [];
  function add(
    id: string,
    kind: Kind,
    x: number,
    y: number,
    width: number,
    height: number,
    name = id,
    capacity = 0,
  ) {
    const asset = {
      ...createAsset(kind, assets, id),
      name,
      x,
      y,
      width,
      height,
      capacity,
    };
    assets.push(asset);
    return asset;
  }
  add("p1", "hall", 20, 40, 140, 100, "01 · Großmischer");
  add("p2", "hall", 190, 40, 200, 100, "02 · Mischerei");
  add("p3", "hall", 270, 195, 345, 110, "03 · Linie 1");
  add("p4", "hall", 270, 360, 345, 110, "04 · Linie 2");
  add("p5", "hall", 420, 40, 195, 100, "05 · Umspulen");
  add("quality", "hall", 645, 40, 135, 100, "06 · Labor");
  add("frozen", "hall", 20, 195, 220, 110, "07 · Freezer");
  add("dry", "hall", 20, 360, 220, 110, "08 · Trockenlager");
  add("dry-small", "hall", 645, 195, 135, 110, "09 · Trockenlager");
  add("shipping", "hall", 645, 360, 135, 110, "10 · Versand");

  add("north", "road", 5, 151, 790, 10, "Nordstraße");
  add("south", "road", 5, 316, 790, 10, "Südstraße");
  add("mix", "road", 170, 15, 10, 136, "Mischerzufahrt");
  add("rewind", "road", 400, 15, 10, 136, "Umspulzufahrt");
  add("west", "road", 250, 161, 10, 324, "Weststraße");
  add("east", "road", 625, 15, 10, 470, "Oststraße");

  add("lab", "lab", 662, 57, 101, 66, "Prüflabor", 3);
  add("TK", "freezer", 32, 209, 129, 82, "Freezer", 120);
  add("RT", "room", 173, 209, 55, 82, "Auftauen", 18);
  add("stock", "room", 32, 374, 94, 35, "Rohstoffe", 80);
  add("K", "cold", 32, 421, 94, 35, "4 °C", 16);
  add("fibres", "rack", 138, 374, 90, 35, "Fasern", 48);
  add("paper-store", "rack", 138, 421, 90, 35, "Papier", 32);
  add("cores", "rack", 662, 209, 101, 82, "Kerne", 24);
  add("ship", "room", 662, 374, 101, 82, "Versand", 36);

  function machine(
    id: string,
    kind: MachineKind,
    center: number,
    y: number,
    width: number,
    capacity: number,
  ) {
    add(id, kind, center - width / 2, y, width, 40, id, capacity);
  }
  machine("M1", "mixer", 242, 54, 34, 280);
  machine("M2", "mixer", 338, 54, 34, 300);
  machine("M3", "mixer", 90, 54, 56, 1000);
  for (const n of [1, 2]) {
    const y = n === 1 ? 214 : 379;
    machine("F" + n, "film", 325, y, 44, n === 1 ? 25 : 24);
    machine("T" + n, "tape", 443, y, 62, 12);
    machine("S" + n, "slitter", 562, y, 40, n === 1 ? 28 : 27);
    machine("U" + n, "rewinder", n === 1 ? 470 : 565, 54, 34, 20);
  }

  const { products, materials } = campusProgram(assets);
  const machines = assets.filter(isMachine);
  const ids = (suffix: string) =>
    materials.filter((m) => m.id.endsWith(suffix)).map((m) => m.id);
  const resins = ["h1", "h2", "h3"];
  const films = [...ids("-upper"), ...ids("-lower")];
  const rolls = ids("-roll");
  const finished = ids("-slit");
  for (const a of machines) {
    a.changeovers = changeovers(a);
    const key = a.kind === "mixer" ? a.id[1] : a.id;
    function place(
      kind: "inbound" | "outbound" | "kanban",
      allowed: string[],
      capacity: number,
    ) {
      const supply = kind === "kanban";
      const code = supply ? "KB" : kind === "inbound" ? "AN" : "AB";
      const x = supply
        ? a.x + a.width / 2 - 17
        : kind === "inbound"
          ? a.x - 26
          : a.x + a.width + 5;
      const slot = add(
        code + key,
        kind,
        x,
        a.y + (supply ? 48 : 9),
        supply ? 34 : 21,
        22,
        code + key,
        capacity,
      );
      const materialId = allowed[0];
      slot.place = {
        machineId: a.id,
        materialId,
        material: materials.find((m) => m.id === materialId)!.name,
        ...(allowed.length > 1 ? { materialIds: [...allowed] } : {}),
        occupied: supply ? 2 : 0,
        incoming: 0,
        ...(supply ? { reorderAt: 1 } : {}),
      };
    }
    const rework = a.id === "U1" ? films : [...rolls, ...finished];
    const [input, output, kanban] = {
      mixer: [["base"], a.id === "M3" ? [...resins, "h4"] : resins, ["add"]],
      film: [resins, films, ["paper"]],
      tape: [films, rolls, ["core"]],
      slitter: [rolls, finished, ["narrow"]],
      rewinder: [rework, rework, ["core"]],
    }[a.kind];
    place("inbound", input, a.id === "M3" ? 6 : 4);
    place("outbound", output, a.id === "M3" ? 8 : 4);
    place("kanban", kanban, 4);
  }
  return {
    name: "Prepreg-Campus 07",
    width: 800,
    height: 500,
    assets,
    materials,
    products,
    people: operators(machines),
  };
}
