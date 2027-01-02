import { syncStorage } from "./storage-layout";
import { scaledQualifications } from "./recipe-scaling";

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
export type Uncertainty = Record<string, import("./distribution").Distribution>;
export type Part = {
  uncertainty?: Uncertainty;
  name: string;
  hours: number;
  // Elapsed operating hours at the start of the plan, service time in minutes.
  maintenance?: {
    duration: number;
    elapsed: number;
    scheduled?: boolean;
    lastService?: string;
    staff?: number;
    requiresStop?: boolean;
    requiresCleaning?: boolean;
  };
};
export type Port = {
  name: string;
  type: "in" | "out";
  side: "N" | "E" | "S" | "W";
  offset: number;
};
// Gate centres use the same wall-relative percentage as equipment ports.
// Width is physical, in metres. Gate IDs are scoped to their room.
export type RoomGate = Pick<Port, "name" | "side" | "offset"> & {
  id: string;
  widthM: number;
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
export type LabWork = {
  people: number;
  preparation: number;
  attended: boolean;
  review: number;
};
export type SamplePlan = {
  // Without a protocol the sample uses a bench only, as in older plants.
  labWork?: LabWork;
  uncertainty?: Uncertainty;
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
type SampleValues = Pick<SamplePlan, "people" | "sampling" | "measurement">;
// Only process-specific deviations are stored next to the transport and messages.
export type SampleWorkflow = Omit<SamplePlan, keyof SampleValues> &
  Partial<SampleValues>;
export type InspectionTrigger = "receipt" | "production" | "dispatch" | "age";
export type Inspection = SampleValues & {
  uncertainty?: Uncertainty;
  // A legacy single-event plan and an event set are mutually exclusive.
  trigger?: "receipt" | "production";
  triggers?: InspectionTrigger[];
  shelfLifeDays?: number;
  agePercent?: number;
  method: string;
  quantity: number;
  unit: string;
  frequency: "lot" | "order" | "roll" | "amount" | "lotOrAmount";
  interval?: number;
  intervalUnit?: string;
};
// Dimensions and gross mass refer to a complete loaded unit. Material.quantity
// remains the contents of one container, including on a multi-drum pallet.
export type MaterialCarrier = {
  kind: "ibc" | "euro-pallet" | "custom";
  widthMm: number;
  depthMm: number;
  heightMm: number;
  // Older loads have only a measured gross weight. With tare it is derived.
  grossKg: number;
  tareKg?: number;
};
export type MaterialPack = {
  container: string;
  quantity: number;
  // Quantity already holds the nominal mass for kg and length for m.
  massKg?: number;
  spoolLengthM?: number;
  // Normal variation around the nominal contents. Omitted means fixed.
  twoSigmaPct?: number;
  containersPerSlot?: number;
  carrier?: MaterialCarrier;
};
// The existing top-level pack remains the default for plans and simulations.
export type Material = MaterialPack & {
  materialType?: "raw" | "wip" | "finished" | "consumable";
  packVariants?: MaterialPack[];
  minTemperatureC?: number;
  maxTemperatureC?: number;
  // Receipt buffer before consumption, then two separate offsets upstream.
  deliveryLeadDays?: number;
  supplierLeadHours?: number;
  purchaseReviewHours?: number;
  minRest?: number;
  minRestUnit?: string;
  resinSystem?: string;
  inspection?: Inspection;
  provenance?: import("./intake-provenance").Provenance;
  id: string;
  name: string;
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
  replenishment?: { unitsPerSlot: number; leadMinutes: number };
};
export type Packaging =
  | { kind: "drums"; kgPerDrum: number; drumsPerPallet: number }
  | { kind: "moulds"; kgPerBox: number };
export type WebReference = {
  lengthM: number;
  widthM: number;
  minM: number;
  maxM: number;
  rolls: number;
};
export type BomBasis = "m" | "m2" | "roll";
export type RecipeUse = { productId: string; stepId: string };
export type Recipe = {
  uncertainty?: Uncertainty;
  bottomPaperId?: string;
  alsoFor?: RecipeUse[];
  web?: WebReference;
  // Fixed losses before and after the usable output of a production run.
  startupScrapM?: number;
  changeoverScrapM?: number;
  startupScrapKg?: number;
  changeoverScrapKg?: number;
  speedMPerMinute?: number;
  packaging?: Packaging;
  // The chosen output pack lives in Materials. Omission follows its default.
  filling?: {
    container?: string;
    minutesPerContainer: number;
    minutesPerSlot: number;
  };
  productId: string;
  stepId: string;
  name: string;
  inputs: Step["inputs"];
  phases: Step["phases"];
};
export type StorageRole = "random" | "inbound" | "outbound" | "kanban";
// A level without a bay covers the whole row. Slots always identify one bay and level.
export type UseScope = { bay?: number; level?: number; slot?: number };
export type StorageUse = UseScope & { role: StorageRole; place: Place };
export type StorageCondition = {
  temperatureC?: number;
  allowed?: string[];
};
export type StorageSettings = StorageCondition & {
  parentId?: string;
  heightM?: number;
  mode?: StorageRole;
  uses?: StorageUse[];
  layout?: { bays: number; levels: number; slots: number };
  overrides?: (UseScope & StorageCondition)[];
  // Retain a standalone room's original floor capacity when shelving is added.
  floorSlots?: number;
};

export type Asset = Box & {
  gates?: RoomGate[];
  storage?: StorageSettings;
  uncertainty?: Uncertainty;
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
  changeEvents?: import("./changeovers").ChangeEvents;
  recipes?: Recipe[];
  ports: Port[];
};
export type PhaseAttendance = "automatic" | "manual" | "continuous";
export function validAttendance(value: unknown, people?: number) {
  if (
    people !== undefined &&
    (!Number.isInteger(people) ||
      people < 0 ||
      people > 30 ||
      (value !== undefined && (value === "automatic") !== (people === 0)))
  )
    return false;
  return (
    value === undefined ||
    value === "automatic" ||
    value === "manual" ||
    value === "continuous"
  );
}
export type Step = {
  bottom?: boolean;
  outputMaterialId?: string;
  id: string;
  name: string;
  kind: MachineKind;
  machines: string[];
  inputs: {
    materialId?: string;
    name: string;
    amount: number;
    unit: string;
    basis?: BomBasis;
  }[];
  phases: {
    name: string;
    minutes: number;
    attendance?: PhaseAttendance;
    // Material ID of the weighed BOM portion assigned to this mixer phase.
    charge?: string;
    check?: { materialId: string; shortfall: number; topUpMinutes: number };
    // Unspecified manual staffing follows the machine crew.
    people?: number;
  }[];
  rework: string[];
  position?: Point;
  sample?: SampleWorkflow;
};
export type Endpoint = { assetId: string } | { role: string };
export const flowOwners = [
  "Planning",
  "Purchasing",
  "Warehouse",
  "Lab",
  "Quality",
  "Production",
  "Maintenance",
] as const;
export type FlowOwner = (typeof flowOwners)[number];
export type Flow = {
  owner?: FlowOwner;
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
// These keys also identify shifts in previously saved projects.
export type Shift = "Früh" | "Spät" | "Nacht";
export const shiftName: Record<Shift, string> = {
  Früh: "Early",
  Spät: "Late",
  Nacht: "Night",
};
export type Person = {
  id: string;
  name: string;
  shift: Shift;
  rotation?: { modelId: string; team: number };
  skills: string[];
  training?: string[];
  absence?: import("./distribution").Distribution;
  assignment?: string;
};
// A single plant policy governs all orders. Derived schedules and observed
// disruptions belong to a run and must never become inputs on reload.
export type ProductionPlanner = {
  sequence: "due" | "priority";
  minutes: number;
  recovery: "fixed" | "review";
  reviewMinutes: number;
};

export function validPlanner(
  value: unknown,
): value is ProductionPlanner | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const policy = value as Record<string, unknown>;
  const duration = (v: unknown) =>
    typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 1440;
  return (
    Object.keys(policy).length === 4 &&
    ["sequence", "minutes", "recovery", "reviewMinutes"].every((key) =>
      Object.hasOwn(policy, key),
    ) &&
    (policy.sequence === "due" || policy.sequence === "priority") &&
    (policy.recovery === "fixed" || policy.recovery === "review") &&
    duration(policy.minutes) &&
    duration(policy.reviewMinutes)
  );
}

export type Site = {
  shiftModels?: import("./shift-model").ShiftModel[];
  teams?: Partial<Record<import("./resources").TeamKind, Person[]>>;
  vehicles?: import("./resources").TransportVehicle[];
  labDevices?: import("./resources").LabDevice[];
  planner?: ProductionPlanner;
  departmentStaff?: import("./department-staff").DepartmentStaff;
  inventory?: import("./inventory-policy").InventoryPolicy[];
  uncertainty?: Uncertainty;
  shiftPolicy?: import("./shift-policy").ShiftPolicy;
  weekProfile?: "v7";
  processComponents?: import("./process-v7").ProcessComponent[];
  workflows?: import("./werk-process").Workflow[];
  support?: import("./support").SupportSettings;
  recipeVersion?: 6;
  name: string;
  width: number;
  height: number;
  assets: Asset[];
  materials?: Material[];
  products: Product[];
  people: Person[];
};
export const names: Record<Kind, string> = {
  mixer: "Mixer",
  film: "Film Line",
  tape: "Tape Line",
  slitter: "Slitter",
  rewinder: "Rewinder",
  hall: "Building",
  wall: "Wall",
  road: "Road",
  freezer: "Freezer",
  cold: "Cold room",
  room: "Room",
  rack: "Rack",
  buffer: "Buffer",
  lab: "Lab",
  inbound: "Delivery point",
  outbound: "Pickup point",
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
  freezer: "slots",
  cold: "slots",
  room: "slots",
  rack: "slots",
  buffer: "slots",
  lab: "Test stations",
  inbound: "slots",
  outbound: "slots",
  kanban: "slots",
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
  return syncStorage({
    ...site,
    ...(site.labDevices?.some((d) => d.labId === id)
      ? {
          labDevices: site.labDevices.map((d) =>
            d.labId === id ? { ...d, labId: undefined } : d,
          ),
        }
      : {}),
    assets: site.assets
      .filter((a) => a.id !== id)
      .map((a) =>
        a.storage?.uses?.some((u) => u.place.machineId === id)
          ? {
              ...a,
              storage: {
                ...a.storage,
                uses: a.storage.uses.map((u) =>
                  u.place.machineId === id
                    ? {
                        ...u,
                        place: {
                          ...u.place,
                          machineId: undefined,
                          replenishment: undefined,
                        },
                      }
                    : u,
                ),
              },
            }
          : a,
      )
      .map((a) =>
        a.storage?.parentId === id
          ? { ...a, storage: { ...a.storage, parentId: undefined } }
          : a.place?.machineId === id
            ? {
                ...a,
                place: {
                  ...a.place,
                  machineId: undefined,
                  replenishment: undefined,
                },
              }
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
      ...(p.assignment === id ? { assignment: undefined } : {}),
      skills: p.skills.filter((m) => m !== id),
      ...(p.training && { training: p.training.filter((m) => m !== id) }),
    })),
  });
}

export function recipeUses(r: Recipe): RecipeUse[] {
  return [{ productId: r.productId, stepId: r.stepId }, ...(r.alsoFor ?? [])];
}

export function bindRecipe(
  recipe: Recipe,
  [first, ...others]: RecipeUse[],
): Recipe {
  const next = { ...recipe, ...first };
  if (others.length) next.alsoFor = others;
  else delete next.alsoFor;
  return next;
}

// Keep the shared definition while any qualified consumer remains. A changed
// output gets a separate recipe, even when it used to be the primary reference.
export function setProducts(site: Site, products: Product[]): Site {
  const find = (list: Product[], use: RecipeUse) =>
    list
      .find((p) => p.id === use.productId)
      ?.steps.find((s) => s.id === use.stepId);
  const assets = site.assets.map((a) => {
    if (!a.recipes?.length) return a;
    let changed = false;
    const recipes = a.recipes.flatMap((r) => {
      const kept: RecipeUse[] = [];
      const split: Recipe[] = [];
      for (const use of recipeUses(r)) {
        const step = find(products, use);
        if (!step?.machines.includes(a.id)) {
          changed = true;
          continue;
        }
        if (
          r.alsoFor?.length &&
          find(site.products, use)?.outputMaterialId !== step.outputMaterialId
        ) {
          split.push(bindRecipe(r, [use]));
          changed = true;
        } else kept.push(use);
      }
      return kept.length ? [bindRecipe(r, kept), ...split] : split;
    });
    return changed ? { ...a, recipes } : a;
  });
  return scaledQualifications(site, { ...site, products, assets });
}

// Earlier documents stored these phase names as the key for speed calculations.
// Preserve the saved spelling, including when recalculating a timed recipe.
export function isProductionPhase(phase: { name: string }) {
  return phase.name === "Production" || phase.name === "Produktion";
}

// Older recipes identify routine cleaning by name. It follows the mixing
// cycle and is independent of any additional resin-change cleaning.
export function isRoutineCleaning(phase: { name: string }) {
  return /^(cleaning|reinigen|reinigung)$/i.test(phase.name.trim());
}
