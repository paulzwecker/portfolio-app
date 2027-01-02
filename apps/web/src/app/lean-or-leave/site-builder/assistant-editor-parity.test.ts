import { expect, it } from "vitest";
import {
  fieldsByEditor,
  type Editor,
} from "@/app/api/lean-or-leave/assistant-contract";
import type {
  Asset,
  Changeover,
  Inspection,
  Material,
  MaterialCarrier,
  MaterialPack,
  Part,
  Person,
  Place,
  Recipe,
  RoomGate,
  Site,
  StorageSettings,
  WebReference,
} from "./model";
import type { ChangeEvents } from "./changeovers";
import type { LabDevice, TransportVehicle } from "./resources";
import type { Duty, ShiftModel } from "./shift-model";
import type { BreakWindow, ShiftPolicy } from "./shift-policy";
import { assistantTargets } from "./assistant-model";
import { werkSite } from "./werk-v7";

// The starting point is the manual model, *independent* of the assistant.
// Typecheck requires an explicit route for every new property, even optional
// ones. Runtime tests bind those routes to real, exercised contract fields.
// Local identifiers and personal names must never become writable model input.
const routes: [Editor, string][] = [];
const local = "$local",
  derived = "$derived",
  selected = "$selected",
  outside = "$outsideV21",
  numeric = "$numeric";
function editor<Model>(name: Editor, fields: Record<keyof Model, string>) {
  for (const field of Object.values<string>(fields)) routes.push([name, field]);
}
const pack = {
  container: "container",
  quantity: "quantity",
  massKg: "massKg",
  spoolLengthM: "spoolLengthM",
  twoSigmaPct: "twoSigmaPct",
  containersPerSlot: "containersPerSlot",
  carrier: "carrierType",
} satisfies Record<keyof MaterialPack, string>;
editor<Material>("material", {
  ...pack,
  id: local,
  name: "name",
  unit: "unit",
  storage: "storage",
  hazards: "hazards",
  materialType: "materialType",
  thaw: "thaw",
  warm: "warm",
  outtime: "outtime",
  packVariants: "pack",
  minTemperatureC: "minTemperatureC",
  maxTemperatureC: "maxTemperatureC",
  deliveryLeadDays: "deliveryLeadDays",
  supplierLeadHours: "supplierLeadHours",
  purchaseReviewHours: "purchaseReviewHours",
  minRest: "minRest",
  minRestUnit: "minRestUnit",
  resinSystem: "resinSystem",
  inspection: "testMethod",
  provenance: local,
});
editor<MaterialCarrier>("material", {
  kind: "carrierType",
  widthMm: "widthMm",
  depthMm: "depthMm",
  heightMm: "heightMm",
  tareKg: "tareKg",
  grossKg: "grossKg",
});
editor<Inspection>("material", {
  uncertainty: selected,
  trigger: "testTriggers",
  triggers: "testTriggers",
  method: "testMethod",
  quantity: "sampleQuantity",
  unit: "sampleUnit",
  frequency: "testFrequency",
  interval: "testInterval",
  intervalUnit: "testIntervalUnit",
  people: "samplePeople",
  sampling: "samplingMinutes",
  measurement: "labMinutes",
  shelfLifeDays: "shelfLifeDays",
  agePercent: "agePercent",
});
editor<Asset>("equipment", {
  name: "name",
  kind: "kind",
  crew: "crew",
  capacity: "capacity",
  width: "width",
  height: "height",
  x: "x",
  y: "y",
  parts: "component",
  changeovers: "changeMinutes",
  changeEvents: "activity",
  recipes: "recipe",
  uncertainty: selected,
  id: local,
  provenance: local,
  groupId: local,
  ports: derived,
  gates: "location.gate",
  storage: "location.scope",
  place: "location.usage",
});
editor<RoomGate>("location", {
  id: local,
  name: "gateName",
  side: "gateWall",
  offset: "gatePositionM",
  widthM: "gateWidthM",
});
editor<StorageSettings>("location", {
  parentId: "parent",
  heightM: "heightM",
  mode: "usage",
  uses: "scope",
  layout: "bays",
  overrides: "scope",
  floorSlots: derived,
  temperatureC: "temperatureC",
  allowed: "allowed",
});
editor<NonNullable<StorageSettings["layout"]>>("location", {
  bays: "bays",
  levels: "levels",
  slots: "slotsPerLevel",
});
editor<Place>("location", {
  machineId: "machine",
  materialId: "material",
  materialIds: "material",
  material: derived,
  occupied: "occupied",
  incoming: "incoming",
  reorderAt: "reorderAt",
  replenishment: "replenishment",
});
editor<NonNullable<Place["replenishment"]>>("location", {
  unitsPerSlot: "unitsPerSlot",
  leadMinutes: "leadMinutes",
});
editor<Part>("equipment", {
  name: "component",
  hours: "intervalHours",
  maintenance: "scheduleService",
  uncertainty: selected,
});
editor<NonNullable<Part["maintenance"]>>("equipment", {
  duration: "serviceMinutes",
  elapsed: "elapsedHours",
  scheduled: "scheduleService",
  lastService: "lastService",
  staff: "serviceStaff",
  requiresStop: "stopRequired",
  requiresCleaning: "cleanFirst",
});
editor<Changeover>("equipment", {
  from: "changeFrom",
  to: "changeTo",
  people: "changePeople",
  setup: "changeMinutes",
  cleaning: "changeMinutes",
});
editor<ChangeEvents>("equipment", {
  times: "changeMinutes",
  mode: "timing",
  afterIdleMinutes: "afterIdleMinutes",
  resinCleaningCrew: numeric,
});
editor<Recipe>("equipment", {
  productId: local,
  stepId: local,
  alsoFor: "recipeSource",
  name: "recipeName",
  inputs: "ingredient",
  phases: "phase",
  speedMPerMinute: "webSpeed",
  startupScrapM: "startupScrapM",
  changeoverScrapM: "changeoverScrapM",
  startupScrapKg: "startupScrapKg",
  changeoverScrapKg: "changeoverScrapKg",
  web: "runLength",
  bottomPaperId: "bottomPaper",
  uncertainty: selected,
  packaging: "material.pack",
  filling: "minutesPerContainer",
});
editor<NonNullable<Recipe["filling"]>>("equipment", {
  container: "fillPack",
  minutesPerContainer: "minutesPerContainer",
  minutesPerSlot: "minutesPerSlot",
});
editor<Recipe["inputs"][number]>("equipment", {
  materialId: "ingredient",
  name: derived,
  unit: derived,
  basis: "basis",
  amount: "amount",
});
editor<Recipe["phases"][number]>("equipment", {
  name: "phaseName",
  minutes: "phaseMinutes",
  attendance: "phaseMode",
  people: "phasePeople",
  charge: "phaseCharge",
  check: "phaseCheck",
});
editor<NonNullable<Recipe["phases"][number]["check"]>>("equipment", {
  materialId: "phaseCheck",
  shortfall: "shortfall",
  topUpMinutes: "topUpMinutes",
});
editor<WebReference>("equipment", {
  lengthM: "runLength",
  widthM: "rollWidth",
  minM: "minLength",
  maxM: "maxLength",
  rolls: "rolls",
});
for (const team of ["operator", "warehouse", "labstaff"] as const) {
  editor<Person>(team, {
    id: local,
    name: local,
    skills: "skills",
    training: "training",
    shift: "shift",
    rotation: "shift",
    absence: "absencePct",
    assignment: "assignment",
  });
}
editor<LabDevice>("device", {
  id: local,
  name: "name",
  status: "status",
  labId: "lab",
});
editor<TransportVehicle>("vehicle", {
  id: local,
  name: "name",
  status: "status",
  type: "vehicleType",
  slots: "slots",
  speedKmh: "speedKmh",
  refrigerated: "refrigerated",
  payloadKg: "payloadKg",
});
editor<ShiftModel>("rotation", {
  id: local,
  name: "name",
  teams: "teams",
  cadence: "cadence",
  offset: "offset",
  reverse: "reverse",
  sundayNight: "sundayNight",
  duties: "duty1",
  absence: "absencePct",
});
editor<Duty>("rotation", { start: "duty1", end: "duty1", days: "duty1" });
editor<ShiftPolicy>("breaks", {
  enabled: "enabled",
  mode: "mode",
  regular: "regularDuration",
  flexible: "flexibleDuration",
  walkMinutes: "walkMinutes",
  handoverMinutes: "handoverMinutes",
  relief: "relief",
  interruptSetup: "interruptSetup",
  autonomousMixing: "autonomousMixing",
  seed: "seed",
});
editor<BreakWindow>("breaks", {
  earliest: "regularEarliest",
  latest: "regularLatest",
  duration: "regularDuration",
});

// Keep the boundary of V21 explicit when new plant collections are added.
editor<Site>("location", {
  assets: "kind",
  people: "operator.shift",
  teams: "warehouse.shift",
  vehicles: "vehicle.vehicleType",
  labDevices: "device.lab",
  materials: "material.unit",
  shiftModels: "rotation.template",
  shiftPolicy: "breaks.enabled",
  departmentStaff: numeric,
  name: outside,
  width: outside,
  height: outside,
  recipeVersion: local,
  uncertainty: selected,
  weekProfile: local,
  products: "equipment.recipe",
  inventory: outside,
  planner: outside,
  support: outside,
  processComponents: "$process",
  workflows: "$process",
});
it("routes editable model properties through named, tested fields", () => {
  const targets = assistantTargets(werkSite());
  for (const [name, path] of routes) {
    if (path === derived || path === local || path === outside) continue;
    if (path === selected) {
      expect(fieldsByEditor.control).toContain("value");
      continue;
    }
    if (path === "$process") {
      expect(targets.some((t) => t.kind === "process")).toBe(true);
      continue;
    }
    if (path === numeric) {
      expect(
        targets.some(
          (t) =>
            t.field ===
            (name === "equipment" ? "resinCleaningCrew" : "department"),
        ),
      ).toBe(true);
      continue;
    }
    const [scope, field] = path.includes(".") ? path.split(".") : [name, path];
    expect(fieldsByEditor[scope as Editor], scope + "." + field).toContain(
      field,
    );
  }
  for (const role of ["operator", "warehouse", "labstaff"] as const) {
    expect(fieldsByEditor[role]).not.toContain("name");
  }
});
