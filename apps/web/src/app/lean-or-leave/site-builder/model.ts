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
export type Asset = Box & {
  id: string;
  name: string;
  kind: Kind;
  crew: number;
  capacity: number;
  parts: Part[];
  ports: Port[];
};
export type Step = {
  id: string;
  name: string;
  kind: MachineKind;
  machines: string[];
  inputs: { name: string; amount: number; unit: string }[];
  phases: { name: string; minutes: number }[];
  rework: string[];
  position?: Point;
};
export type Product = {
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
    assets: site.assets.filter((a) => a.id !== id),
    products: site.products.map((p) => ({
      ...p,
      steps: p.steps.map((s) => ({
        ...s,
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
