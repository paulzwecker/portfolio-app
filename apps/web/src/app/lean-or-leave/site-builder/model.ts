export type MachineKind = "mixer" | "film" | "tape" | "slitter" | "rewinder";
export type Kind =
  | MachineKind
  | "hall"
  | "wall"
  | "road"
  | "freezer"
  | "cold"
  | "rack"
  | "buffer"
  | "lab"
  | "inbound"
  | "outbound"
  | "kanban"
  | "room";
export type Part = { name: string; hours: number };
export type Port = {
  name: string;
  type: "in" | "out";
  side: "N" | "E" | "S" | "W";
  offset: number;
};
export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };
export type Changeover = {
  from: string;
  to: string;
  people: number;
  setup: number;
  cleaning: number;
};
export type SamplePlan = {
  labId?: string;
  people: number;
  sampling: number;
  transport: number;
  notification: number;
  recipients: string;
  feedbackChannel?: "analog" | "digital";
  channel: "analog" | "digital";
  scheduling: number;
  measurement: number;
  feedback: number;
};
export type Material = {
  provenance?: import("./intake-provenance").Provenance;
  id: string;
  name: string;
  container: string;
  quantity: number;
  unit: string;
  storage: string;
  hazards: string[];
  thaw: number;
  warm: number;
  outtime?: number;
};
export type Place = {
  materialIds?: string[];
  materialId?: string;
  machineId?: string;
  material: string;
  occupied: number;
  incoming: number;
  reorderAt?: number;
};
export type Packaging =
  | { kind: "drums"; kgPerDrum: number; drumsPerPallet: number }
  | { kind: "moulds"; kgPerBox: number };
export type Recipe = {
  speedMPerMinute?: number;
  packaging?: Packaging;
  productId: string;
  stepId: string;
  name: string;
  inputs: Step["inputs"];
  phases: Step["phases"];
};
export type Asset = Box & {
  groupId?: string;
  provenance?: import("./intake-provenance").Provenance;
  id: string;
  name: string;
  kind: Kind;
  crew: number;
  capacity: number;
  parts: Part[];
  place?: Place;
  changeovers?: Changeover[];
  recipes?: Recipe[];
  ports: Port[];
};
export type Step = {
  id: string;
  name: string;
  kind: MachineKind;
  machines: string[];
  inputs: { materialId?: string; name: string; amount: number; unit: string }[];
  phases: { name: string; minutes: number }[];
  rework: string[];
  position?: Point;
  sample?: SamplePlan;
};
export type Endpoint = { assetId: string } | { role: string };
export type Flow = {
  id: string;
  name: string;
  from: Endpoint;
  to: Endpoint;
  minutes?: number;
  people?: number;
} & (
  | {
      kind: "material";
      materialId?: string;
      method: "direct" | "jit" | "kanban";
    }
  | { kind: "information"; channel: "analog" | "digital" }
);
export type Product = {
  shippingId?: string;
  flows?: Flow[];
  id: string;
  name: string;
  steps: Step[];
  links: { from: string; to: string; pairs: [string, string][] }[];
};
export type Shift = "Früh" | "Spät" | "Nacht";
export type Person = {
  id: string;
  name: string;
  shift: Shift;
  skills: string[];
};
export type Site = {
  name: string;
  width: number;
  height: number;
  assets: Asset[];
  materials?: Material[];
  products: Product[];
  people: Person[];
};
export const names: Record<Kind, string> = {
  mixer: "Mischer",
  film: "Film Line",
  tape: "Tape Line",
  slitter: "Slitter",
  rewinder: "Umspuler",
  hall: "Halle",
  wall: "Wand",
  road: "Fahrweg",
  freezer: "Freezer",
  cold: "Kühlraum",
  room: "Raumtemperatur",
  rack: "Regal",
  buffer: "Puffer",
  lab: "Labor",
  inbound: "Anlieferplatz",
  outbound: "Abholplatz",
  kanban: "Kanban",
};
export const units: Record<Kind, string> = {
  mixer: "kg",
  film: "m/min",
  tape: "m/min",
  slitter: "m/min",
  rewinder: "m/min",
  hall: "",
  wall: "",
  road: "",
  freezer: "Plätze",
  cold: "Plätze",
  room: "Plätze",
  rack: "Plätze",
  buffer: "Plätze",
  lab: "Prüfplätze",
  inbound: "Plätze",
  outbound: "Plätze",
  kanban: "Plätze",
};
export const machineKinds: MachineKind[] = [
  "mixer",
  "film",
  "tape",
  "slitter",
  "rewinder",
];
export function isMachine(a: Asset): a is Asset & { kind: MachineKind } {
  return machineKinds.some((k) => k === a.kind);
}
export function uid(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    Date.now().toString(36) + "-" + Math.random().toString(36).slice(2)
  );
}
export function withoutAsset(site: Site, id: string): Site {
  return {
    ...site,
    assets: site.assets
      .filter((a) => a.id !== id)
      .map((a) =>
        a.place?.machineId === id
          ? { ...a, place: { ...a.place, machineId: undefined } }
          : a,
      ),
    products: site.products.map((p) => ({
      ...p,
      ...(p.shippingId === id ? { shippingId: undefined } : {}),
      ...(p.flows
        ? {
            flows: p.flows.filter(
              (f) =>
                ![f.from, f.to].some((e) => "assetId" in e && e.assetId === id),
            ),
          }
        : {}),
      steps: p.steps.map((s) => ({
        ...s,
        ...(s.sample?.labId === id
          ? { sample: { ...s.sample, labId: undefined } }
          : {}),
        machines: s.machines.filter((m) => m !== id),
        rework: s.rework.filter((m) => m !== id),
      })),
      links: p.links.map((l) => ({
        ...l,
        pairs: l.pairs.filter((pair) => !pair.includes(id)),
      })),
    })),
    people: site.people.map((p) => ({
      ...p,
      skills: p.skills.filter((m) => m !== id),
    })),
  };
}

// A recipe override has no meaning once the corresponding machine approval is removed.
export function setProducts(site: Site, products: Product[]): Site {
  const assets = site.assets.map((a) => {
    if (!a.recipes?.length) return a;
    const recipes = a.recipes.filter((r) =>
      products
        .find((p) => p.id === r.productId)
        ?.steps.some((s) => s.id === r.stepId && s.machines.includes(a.id)),
    );
    return recipes.length === a.recipes.length ? a : { ...a, recipes };
  });
  return { ...site, products, assets };
}
