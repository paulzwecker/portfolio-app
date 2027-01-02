import {
  dataNames,
  comparisonSymbols,
  readMaterial,
  type DataKey,
} from "@/app/lean-or-leave/site-builder/process-data";
import {
  validWorkflowValue,
  workflowSettings,
} from "@/app/lean-or-leave/site-builder/workflow-fields";
import { containerLimit } from "@/app/lean-or-leave/site-builder/material-policy";
import { maxCycles } from "@/app/lean-or-leave/site-builder/process-repeat";
import {
  isCargoAction,
  validDemand,
} from "@/app/lean-or-leave/site-builder/cargo-stock";
import {
  hasStockDestination,
  usesManifest,
} from "@/app/lean-or-leave/site-builder/cargo-options";
import { isCargo } from "@/app/lean-or-leave/site-builder/process-cargo";
import {
  checkOperation,
  destructiveField,
  matrixFields,
  recipeFields,
} from "./operation-contract";
import { validLookup } from "./lookup-contract";
import { serviceDate } from "@/app/lean-or-leave/site-builder/maintenance-policy";
import type { components } from "@portfolio/contracts";

type Input = Omit<components["schemas"]["TwinChatRequest"], "allowLookup"> & {
  allowLookup?: boolean;
};
type Target = components["schemas"]["TwinChatTarget"];
type Output = components["schemas"]["TwinChatResponse"];

// Validate parsed JSON on both sides of the proxy. The browser also checks the
// answer against the exact selection sent, before resolving any live plant IDs.
function only(v: unknown, ...keys: string[]): v is Record<string, unknown> {
  return (
    typeof v === "object" &&
    !!v &&
    !Array.isArray(v) &&
    Object.keys(v).every((key) => keys.includes(key))
  );
}

function text(v: unknown, max: number, allowEmpty = false): v is string {
  return typeof v === "string" && v.length <= max && (allowEmpty || !!v.trim());
}

export function validInlineImage(image: unknown): image is string {
  return (
    typeof image === "string" &&
    image.length <= 2800000 &&
    /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
  );
}

// Keep references tied to the exact approved catalogue. A creation slot is
// referenceable only after an object has actually been proposed for it.
const layout = [
  "name",
  "kind",
  "width",
  "height",
  "x",
  "y",
  "hall",
  "capacity",
];
const breakFlags = ["enabled", "relief", "interruptSetup", "autonomousMixing"];
const breakMinutes = [
  "regularEarliest",
  "regularLatest",
  "flexibleEarliest",
  "flexibleLatest",
  "walkMinutes",
  "handoverMinutes",
];
const breakDurations = ["regularDuration", "flexibleDuration"];
const packFields = [
  "pack",
  "packRemove",
  "packDefault",
  "container",
  "quantity",
  "containersPerSlot",
  "carrierType",
  "widthMm",
  "depthMm",
  "heightMm",
  "grossKg",
  "tareKg",
  "massKg",
  "twoSigmaPct",
  "spoolLengthM",
];
const serviceFields = [
  "component",
  "intervalHours",
  "serviceMinutes",
  "elapsedHours",
  "scheduleService",
  "lastService",
  "serviceStaff",
  "stopRequired",
  "cleanFirst",
  "removeComponent",
];
const absenceFields = ["absenceShift", "absenceTeam", "absencePct"];
export const fieldsByEditor = {
  rotation: [
    "template",
    "name",
    "teams",
    "cadence",
    "offset",
    "reverse",
    "sundayNight",
    "duty1",
    "duty2",
    "duty3",
    "absenceTeam",
    "absencePct",
  ],
  breaks: [
    ...breakFlags,
    ...breakMinutes,
    ...breakDurations,
    "seed",
    "mode",
    ...absenceFields,
  ],
  equipment: [
    ...layout,
    "crew",
    ...serviceFields,
    ...recipeFields,
    ...matrixFields,
  ],
  location: [
    ...layout,
    "machine",
    "material",
    "occupied",
    "incoming",
    "reorderAt",
    "replenishment",
    "unitsPerSlot",
    "leadMinutes",
    "scope",
    "usage",
    "temperatureC",
    "allowed",
    "gate",
    "gateName",
    "gateWall",
    "gatePositionM",
    "gateWidthM",
    "gateRemove",
    "bays",
    "levels",
    "slotsPerLevel",
    "heightM",
    "parent",
  ],
  operator: ["shift", "skills", "training", "assignment", "absencePct"],
  warehouse: ["shift", "skills", "training", "assignment", "absencePct"],
  labstaff: ["shift", "skills", "training", "assignment", "absencePct"],
  vehicle: [
    "name",
    "vehicleType",
    "status",
    "slots",
    "payloadKg",
    "speedKmh",
    "refrigerated",
  ],
  device: ["name", "status", "lab"],
  material: [
    "name",
    "materialType",
    "resinSystem",
    "unit",
    "storage",
    "deliveryLeadDays",
    "supplierLeadHours",
    "purchaseReviewHours",
    "minRest",
    "thaw",
    "warm",
    "outtime",
    "minRestUnit",
    ...packFields,
    "testMethod",
    "sampleUnit",
    "sampleQuantity",
    "testFrequency",
    "testInterval",
    "testIntervalUnit",
    "samplePeople",
    "samplingMinutes",
    "labMinutes",
    "testRemove",
    "testTriggers",
    "shelfLifeDays",
    "agePercent",
    "minTemperatureC",
    "maxTemperatureC",
    "hazards",
  ],
  control: ["value"],
};
export type Editor = keyof typeof fieldsByEditor;
const required: Record<Editor, string[]> = {
  equipment: ["name", "kind"],
  location: ["name", "kind"],
  operator: ["shift"],
  warehouse: ["shift"],
  labstaff: ["shift"],
  vehicle: ["name", "vehicleType", "status", "slots"],
  device: ["name", "status"],
  material: ["name", "container", "quantity", "unit"],
  control: [],
  rotation: ["template", "name"],
  breaks: [],
};
const links = {
  recipeOutput: "material",
  ingredient: "material",
  phaseCharge: "material",
  phaseCheck: "material",
  bottomPaper: "material",
  recipeSource: "equipment",
  material: "material",
  hall: "location",
  machine: "equipment",
  lab: "location",
  parent: "location",
};
const peopleCodes = {
  operator: /^P[0-9]{3,8}$/,
  warehouse: /^W[0-9]{3,8}$/,
  labstaff: /^L[0-9]{3,8}$/,
};
const qualifications = {
  operator: "equipment",
  warehouse: "vehicle",
  labstaff: "device",
};
const removable = new Set([
  "rotation",
  "operator",
  "warehouse",
  "labstaff",
  "vehicle",
  "device",
  "location",
  "equipment",
  "material",
]);

function objectEditor(id: string): Editor | undefined {
  const create = id.startsWith("create:");
  const parts = (create ? id.slice(7) : id).split(":");
  const [editor, key] = parts;
  if (
    parts.length !== 2 ||
    !Object.hasOwn(fieldsByEditor, editor) ||
    !key.trim()
  )
    return;
  if ((editor === "vehicle" || editor === "device") && key.includes(","))
    return;
  if (editor === "rotation")
    return (create ? key === "1" : /^[a-zA-Z0-9_-]{1,60}$/.test(key))
      ? editor
      : undefined;
  if (editor === "breaks") return id === "breaks:policy" ? editor : undefined;
  if (editor === "control")
    return !create && /^C[1-9][0-9]{0,7}$/.test(key) ? editor : undefined;
  if (
    create
      ? !/^[1-6]$/.test(key)
      : Object.hasOwn(peopleCodes, editor) &&
        !peopleCodes[editor as keyof typeof peopleCodes].test(key)
  )
    return;
  return editor as Editor;
}

function checkResource(values: Map<string, string>) {
  const name = values.get("name"),
    status = values.get("status"),
    type = values.get("vehicleType"),
    refrigerated = values.get("refrigerated"),
    slots = values.get("slots");
  if (
    (name && name.length > 60) ||
    (status && !["available", "maintenance", "unavailable"].includes(status)) ||
    (type &&
      ![
        "walkieStacker",
        "van",
        "forklift",
        "palletTruck",
        "tugger",
        "truck",
        "agv",
        "other",
      ].includes(type)) ||
    (refrigerated && !["yes", "no"].includes(refrigerated)) ||
    (slots &&
      (!/^\d+$/.test(slots) || Number(slots) < 1 || Number(slots) > 200))
  )
    throw Error();
  for (const [field, upper] of [
    ["speedKmh", 200],
    ["payloadKg", 1_000_000],
  ] as const) {
    const raw = values.get(field);
    if (!raw || raw === "none") continue;
    const value = Number(raw.replace(",", "."));
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(raw) || value < 0.01 || value > upper)
      throw Error();
  }
}

function decimal(raw: string) {
  if (!/^-?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(raw))
    throw Error();
  const n = Number(raw.replace(",", "."));
  if (!Number.isFinite(n)) throw Error();
  return n;
}

function checkMaintenance(values: Map<string, string>, creating: boolean) {
  if (!serviceFields.some((k) => values.has(k))) return;
  const name = values.get("component");
  if (!name || name.length > 160) throw Error();
  if (values.has("removeComponent")) {
    if (
      creating ||
      values.size !== 2 ||
      values.get("removeComponent") !== "yes"
    )
      throw Error();
    return;
  }
  const interval = values.get("intervalHours");
  if (interval && !(decimal(interval) >= 1 && decimal(interval) <= 1000000))
    throw Error();
  const elapsed = values.get("elapsedHours"),
    duration = values.get("serviceMinutes");
  if (elapsed && (!/^\d+$/.test(elapsed) || Number(elapsed) > 1000000))
    throw Error();
  if (
    duration &&
    duration !== "none" &&
    (!/^\d+$/.test(duration) ||
      Number(duration) < 1 ||
      Number(duration) > 10080)
  )
    throw Error();
  const last = values.get("lastService");
  const staff = values.get("serviceStaff");
  if (last && last !== "none" && !serviceDate(last)) throw Error();
  if (staff && !/^[1-9]\d?$/.test(staff)) throw Error();
  for (const key of ["stopRequired", "cleanFirst", "scheduleService"]) {
    if (values.has(key) && !["yes", "no"].includes(values.get(key)!))
      throw Error();
  }
  if (
    duration === "none" &&
    (elapsed ||
      last ||
      staff ||
      values.has("scheduleService") ||
      values.has("stopRequired") ||
      values.has("cleanFirst"))
  )
    throw Error();
}

function checkBreaks(values: Map<string, string>) {
  if (
    absenceFields.some((k) => values.has(k)) &&
    (!["early", "late", "night"].includes(values.get("absenceShift") ?? "") ||
      !["all", "Production", "Warehouse", "Lab"].includes(
        values.get("absenceTeam") ?? "",
      ) ||
      !values.has("absencePct"))
  )
    throw Error();
  for (const [key, raw] of values) {
    if (absenceFields.includes(key)) continue;
    if (key === "mode") {
      if (!["fixed", "staggered", "random", "adaptive"].includes(raw))
        throw Error();
    } else if (breakFlags.includes(key)) {
      if (raw !== "yes" && raw !== "no") throw Error();
    } else {
      const min = breakMinutes.includes(key) ? 0 : 1;
      const max = key === "seed" ? 2_147_483_647 : 480;
      if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max)
        throw Error();
    }
  }
}

function checkMaterial(values: Map<string, string>, creating: boolean) {
  const pack = values.get("pack");
  if (
    pack &&
    (creating ||
      values.size < 2 ||
      [...values.keys()].some((key) => !packFields.includes(key)) ||
      (pack === "new"
        ? !values.has("quantity")
        : !/^P(?:[2-9]|[1-9]\d|10[01])$/.test(pack)))
  )
    throw Error();
  for (const key of ["packDefault", "packRemove"]) {
    if (
      values.has(key) &&
      (!pack ||
        pack === "new" ||
        values.get(key) !== "yes" ||
        values.size !== 2)
    )
      throw Error();
  }
  if (
    values.has("testRemove") &&
    (creating || values.size !== 1 || values.get("testRemove") !== "yes")
  )
    throw Error();
  const frequency = values.get("testFrequency");
  if (
    frequency &&
    !["lot", "order", "roll", "amount", "lotOrAmount"].includes(frequency)
  )
    throw Error();
  for (const key of [
    "samplePeople",
    "samplingMinutes",
    "labMinutes",
    "sampleQuantity",
    "testInterval",
  ]) {
    const raw = values.get(key);
    if (!raw) continue;
    if (
      key !== "sampleQuantity" &&
      key !== "testInterval" &&
      !/^\d+$/.test(raw)
    )
      throw Error();
    if (!(
      decimal(raw) > 0 &&
      decimal(raw) <= (key === "samplePeople" ? 30 : 1000000)
    ))
      throw Error();
  }
  const carrier = values.get("carrierType");
  for (const key of ["supplierLeadHours", "purchaseReviewHours"]) {
    const hours = values.get(key);
    if (
      hours !== undefined &&
      (!/^\d+$/.test(hours) ||
        Number(hours) > 8760 ||
        ["wip", "finished"].includes(values.get("materialType") ?? ""))
    )
      throw Error();
  }
  const count = values.get("containersPerSlot");
  // The full editor also checks an existing carrier when the patch omits it.
  if (
    count !== undefined &&
    (!/^\d+$/.test(count) ||
      Number(count) < 1 ||
      Number(count) > containerLimit(carrier))
  )
    throw Error();
  const dimensions = ["widthMm", "depthMm", "heightMm", "grossKg"];
  if (
    (carrier && !["ibc", "euro-pallet", "custom", "none"].includes(carrier)) ||
    (carrier === "none" && dimensions.some((key) => values.has(key)))
  )
    throw Error();
  if (values.has("tareKg")) {
    const n = decimal(values.get("tareKg")!);
    if (carrier === "none" || values.has("grossKg") || n < 0 || n > 1e9)
      throw Error();
  }
  const spread = values.get("twoSigmaPct");
  if (
    spread &&
    spread !== "none" &&
    !(decimal(spread) > 0 && decimal(spread) < 100)
  )
    throw Error();
  const events = values
    .get("testTriggers")
    ?.split(",")
    .map((key) => key.trim());
  if (
    events &&
    (new Set(events).size !== events.length ||
      events.some(
        (e) => !["receipt", "production", "dispatch", "age"].includes(e),
      ))
  )
    throw Error();
  const age = values.get("agePercent");
  if (age && !(decimal(age) > 0 && decimal(age) <= 100)) throw Error();
  for (const key of [
    ...dimensions,
    "quantity",
    "spoolLengthM",
    "shelfLifeDays",
    "massKg",
  ]) {
    const raw = values.get(key);
    if (!raw || (key === "spoolLengthM" && raw === "none")) continue;
    const value = decimal(raw);
    if (value <= 0 || value > (key === "grossKg" ? 1_000_000_000 : 1_000_000))
      throw Error();
  }
  const lower = values.get("minTemperatureC");
  const upper = values.get("maxTemperatureC");
  const min = !lower || lower === "none" ? -273.15 : decimal(lower);
  const max = !upper || upper === "none" ? 1000 : decimal(upper);
  if (min < -273.15 || max > 1000 || min > max) throw Error();
  const hazards = values.get("hazards");
  if (hazards && hazards !== "none") {
    const entries = hazards.split(",").map((h) => h.trim().toLowerCase());
    if (
      entries.some((h) => !h || h === "none") ||
      new Set(entries).size !== entries.length
    )
      throw Error();
  }
}

function checkRackSize(values: Map<string, string>) {
  let size = 1;
  for (const key of ["bays", "levels", "slotsPerLevel"]) {
    const raw = values.get(key) ?? "1";
    const limit = key === "slotsPerLevel" ? 1_000_000 : 1000;
    if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > limit)
      throw Error();
    size *= Number(raw);
  }
  const height = decimal(values.get("heightM") ?? "1");
  if (size > 1_000_000 || height < 0.1 || height > 1000) throw Error();
}

// Keep one proposal and one revision check per object. Only the nested rows
// may repeat. Suffixes are consecutive and independent of wire order.
export function objectFieldGroups(keys: ReadonlyMap<string, string>) {
  const rows = new Map<number, Map<string, string>>();
  for (const [key, value] of keys) {
    const match = /^([^#]+)(?:#([1-9]\d?))?$/.exec(key);
    if (!match || match[2] === "1") throw Error();
    const n = Number(match[2] ?? 1);
    if (!rows.has(n)) rows.set(n, new Map());
    rows.get(n)!.set(match[1], value);
  }
  return Array.from({ length: rows.size }, (_, i) => {
    const row = rows.get(i + 1);
    if (!row) throw Error();
    return row;
  });
}

export function checkObjectChange(
  id: string,
  fields: unknown,
  references: ReadonlyMap<string, Editor>,
) {
  const editor = references.get(id);
  if (!editor || !Array.isArray(fields) || !fields.length || fields.length > 30)
    throw Error();
  const keys = new Map<string, string>();
  for (const f of fields) {
    if (
      !only(f, "key", "value") ||
      !text(f.key, 40) ||
      !text(f.value, 360) ||
      keys.has(f.key)
    )
      throw Error();
    keys.set(f.key, f.value.trim());
  }
  const groups = objectFieldGroups(keys);
  if (groups.length > 1) {
    const key =
      editor === "equipment"
        ? "component"
        : editor === "location"
          ? "gate"
          : editor === "material"
            ? "pack"
            : undefined;
    if (!key) throw Error();
    const seen = new Set<string>();
    for (const [i, row] of groups.entries()) {
      const ref = row.get(key)?.normalize("NFC").toLowerCase();
      if (
        !ref ||
        seen.has(ref) ||
        ["gateRemove", "packRemove", "packDefault", "removeComponent"].some(
          (field) => row.has(field),
        )
      )
        throw Error();
      if (ref !== "new" || key === "component") seen.add(ref);
      if (
        i &&
        [...row.keys()].some((field) =>
          key === "gate"
            ? !field.startsWith("gate")
            : !(key === "pack" ? packFields : serviceFields).includes(field),
        )
      )
        throw Error();
    }
  }
  for (const [index, row] of groups.entries())
    checkObjectEntry(
      id,
      editor,
      row,
      references,
      index === 0 && id.startsWith("create:"),
    );
}

function checkObjectEntry(
  id: string,
  editor: Editor,
  keys: Map<string, string>,
  references: ReadonlyMap<string, Editor>,
  creating: boolean,
) {
  if (
    keys.size === 1 &&
    keys.get("remove") === "yes" &&
    removable.has(editor) &&
    !id.startsWith("create:")
  )
    return;
  if (
    keys.size === 1 &&
    keys.get("profiles") === "yes" &&
    (id === "create:warehouse:1" || id === "create:labstaff:1")
  )
    return;
  if ([...keys.keys()].some((k) => !fieldsByEditor[editor].includes(k)))
    throw Error();
  if (creating ? required[editor].some((k) => !keys.has(k)) : keys.has("kind"))
    throw Error();
  const kind = keys.get("kind"),
    type = keys.get("materialType"),
    shift = keys.get("shift");
  if (kind) {
    const kinds =
      editor === "equipment"
        ? ["mixer", "film", "tape", "slitter", "rewinder"]
        : [
            "hall",
            "wall",
            "road",
            "freezer",
            "cold",
            "rack",
            "buffer",
            "lab",
            "inbound",
            "outbound",
            "kanban",
            "room",
          ];
    if (!kinds.includes(kind)) throw Error();
  }
  if (type && !["raw", "wip", "finished", "consumable"].includes(type))
    throw Error();
  if (
    shift &&
    !["early", "late", "night"].includes(shift) &&
    !(
      /^(?:rotation:[a-zA-Z0-9_-]{1,60}|create:rotation:1)[/][A-D]$/.test(
        shift,
      ) && references.get(shift.split("/")[0]) === "rotation"
    )
  )
    throw Error();
  if (editor === "rotation") {
    if (
      keys.has("template") !== id.startsWith("create:") ||
      keys.has("absenceTeam") !== keys.has("absencePct")
    )
      throw Error();
    const patterns: Record<string, RegExp> = {
      template: /^(24\/5\.5|24\/7|16\/5|8\/5)$/,
      teams: /^[1-4]$/,
      cadence: /^(fixed|weekly|blocks)$/,
      offset: /^[0-3]$/,
      reverse: /^(yes|no)$/,
      sundayNight: /^(yes|no)$/,
      absenceTeam: /^(Production|Warehouse|Lab)$/,
      name: /^.{1,60}$/,
    };
    for (const [k, v] of keys) {
      if (patterns[k] && !patterns[k].test(v)) throw Error();
      if (
        k.startsWith("duty") &&
        !/^(?:none|(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d [-ROX]{7})$/.test(
          v,
        )
      )
        throw Error();
    }
  }
  if (editor === "breaks") {
    if (id !== "breaks:policy") throw Error();
    checkBreaks(keys);
  }
  if (editor === "material") checkMaterial(keys, creating);
  if (editor === "equipment") {
    checkMaintenance(keys, creating);
    checkOperation(keys, creating);
  }
  if (
    keys.has("resinSystem") &&
    (creating || keys.get("resinSystem")!.length > 70)
  )
    throw Error();
  if (editor === "location") {
    checkRackSize(keys);
    const scope = keys.get("scope");
    const usage = keys.get("usage");
    const supply = keys.get("replenishment");
    const quantity = keys.get("unitsPerSlot");
    const minutes = keys.get("leadMinutes");
    const reorder = keys.get("reorderAt");
    const kanban = supply || quantity || minutes;
    if (
      (kanban && !scope) ||
      ((kanban || reorder) && usage && usage !== "kanban") ||
      (supply && !["yes", "no"].includes(supply)) ||
      (supply === "no" && (quantity || minutes)) ||
      (quantity &&
        (decimal(quantity) < 0.01 || decimal(quantity) > 1_000_000_000)) ||
      (minutes &&
        (!/^\d+$/.test(minutes) ||
          Number(minutes) < 1 ||
          Number(minutes) > 10080)) ||
      (reorder && (!/^\d+$/.test(reorder) || Number(reorder) >= 1_000_000)) ||
      (usage === "inherit" && (!scope || scope === "rack" || keys.size !== 2))
    )
      throw Error();
    const gate = keys.get("gate");
    const gates = [...keys.keys()].filter((k) => k.startsWith("gate"));
    if (
      (scope &&
        (!/^(?:selected|rack|L[1-9]\d*|B[1-9]\d*(?:L[1-9]\d*(?:S[1-9]\d*)?)?)$/.test(
          scope,
        ) ||
          (!kanban &&
            !reorder &&
            !["usage", "machine", "material", "temperatureC", "allowed"].some(
              (k) => keys.has(k),
            )) ||
          ["occupied", "incoming"].some((k) => keys.has(k)))) ||
      (usage &&
        !["random", "inbound", "outbound", "kanban", "inherit"].includes(usage))
    )
      throw Error();
    if (
      gates.length &&
      (!gate ||
        !/^(?:new|G[1-9]\d{0,2})$/.test(gate) ||
        (keys.get("gateName")?.length ?? 0) > 60 ||
        decimal(keys.get("gateWidthM") ?? "1") < 0.1 ||
        decimal(keys.get("gatePositionM") ?? "1") <= 0 ||
        !["N", "E", "S", "W"].includes(keys.get("gateWall") ?? "N") ||
        (gate !== "new" && gates.length === 1) ||
        (keys.has("gateRemove") &&
          (keys.get("gateRemove") !== "yes" ||
            gate === "new" ||
            gates.length !== 2)) ||
        scope ||
        usage)
    )
      throw Error();
  }
  if (editor === "device" || editor === "vehicle") checkResource(keys);
  const qualification = Object.hasOwn(qualifications, editor)
    ? qualifications[editor as keyof typeof qualifications]
    : undefined;
  const absence = keys.get("absencePct");
  if (
    absence &&
    absence !== "inherit" &&
    absence
      .split(";")
      .some(
        (rate) =>
          !/^\d+(?:[.,]\d+)?$/.test(rate.trim()) || decimal(rate.trim()) > 100,
      )
  )
    throw Error();
  const referencesByField = qualification
    ? {
        skills: qualification,
        training: qualification,
        assignment: qualification,
      }
    : links;
  for (const [key, expected] of Object.entries(referencesByField)) {
    const value = keys.get(key);
    if (value === undefined || (value === "none" && key !== "hall")) continue;
    const ids = ["skills", "training", "material", "ingredient"].includes(key)
      ? value.split(",").map((i) => i.trim())
      : [value];
    if (
      new Set(ids).size !== ids.length ||
      ids.some((ref) => ref === id || references.get(ref) !== expected)
    )
      throw Error();
  }
}

type Operation = components["schemas"]["TwinProcessOperation"];
const blockFields = [
  "name",
  "kind",
  "group",
  "minutes",
  "people",
  "owner",
  "asset",
  "alternatives",
  "holdUntil",
  "cargo",
  "cargoAction",
  "demandQuantity",
  "cargoSource",
  "releasePercent",
  "repeatCount",
  "carriersPerTrip",
  "skill",
  "material",
  "from",
  "to",
  "signal",
  "condition",
  "value",
  "role",
  "inputRequired",
  "read",
  "operator",
  "limit",
];
const processFields = {
  module: {
    pattern: /^(?:M|g)[1-9]\d{0,3}$/,
    fields: ["module", "parent", "start"],
    required: ["module"],
  },
  group: {
    pattern: /^[gG][1-9]\d{0,3}$/,
    fields: ["name", "parent"],
    required: ["name"],
  },
  block: {
    pattern: /^[bB][1-9]\d{0,3}$/,
    fields: blockFields,
    required: ["name", "kind"],
  },
  insert: {
    pattern: /^B[1-9]\d{0,3}$/,
    fields: [...blockFields, "edge"],
    required: ["name", "kind", "edge"],
  },
  edge: {
    pattern: /^[eE][1-9]\d{0,3}$/,
    fields: [
      "from",
      "to",
      "kind",
      "name",
      "when",
      "owner",
      "minutes",
      "people",
    ],
    required: ["from", "to"],
  },
};
const blockKinds = [
  "activity",
  "transport",
  "message",
  "decision",
  "wait",
  "split",
  "join",
  "event",
];
const edgeKinds = ["material", "information", "control"];
const owners = [
  "Planning",
  "Purchasing",
  "Warehouse",
  "Lab",
  "Quality",
  "Production",
  "Maintenance",
  "none",
];
const roles = [
  "order",
  "demand",
  "inventory",
  "available",
  "open",
  "purchase",
  "await",
  "receipt",
  "quarantine",
  "release",
  "putaway",
  "reserve",
  "pick",
  "issue",
  "ready",
  "reorder",
  "arrived",
  "released",
  "laboratory",
  "sample",
];
const conditions = [
  "product",
  "warm",
  "crew",
  "signal",
  "suspect",
  "cargo",
  "inventory",
  "none",
];
const processResources = {
  material: ["material"],
  skill: ["equipment"],
  asset: ["equipment", "location"],
  from: ["equipment", "location"],
  to: ["equipment", "location"],
};

// These references are local to one supplied graph. Presentation and graph
// semantics stay in the process editor; this boundary checks scope and shape.
const blockDetailKeys = [
  ...blockFields.filter((key) => !["kind", "group", "name"].includes(key)),
  "ports",
  "locked",
  "phases",
  "singleRun",
  "maxMinutes",
];
const edgeDetailKeys = ["name", "owner", "minutes", "people", "locked"];
// Handles belong to the exact workflow context sent for review. A definition
// exposes parameter and port names, never a serialised graph or a private ID.
export type ModuleDescription = {
  ref: string;
  name: string;
  parameters: [
    string,
    string,
    (
      | "minutes"
      | "repeatCount"
      | "carriersPerTrip"
      | "demandQuantity"
      | "materialId"
      | "assetId"
      | "from"
      | "to"
      | "alternatives"
      | "cargo"
    ),
    string | null,
  ][];
  ports: [
    string,
    string,
    "in" | "out",
    "control" | "material" | "information",
    string | null,
  ][];
  resources: [string, string][];
  uses: Record<string, string[]>;
};
type ModuleIndex = Map<string, ModuleDescription>;
export function moduleIndex(
  entries: unknown,
  locks: ReadonlyMap<string, boolean>,
) {
  const index: ModuleIndex = new Map();
  if (entries === undefined) return index;
  if (!Array.isArray(entries) || entries.length > 128) throw Error();
  for (const entry of entries) {
    if (
      !only(entry, "ref", "name", "parameters", "ports", "resources", "uses") ||
      !text(entry.ref, 5) ||
      !/^m[1-9]\d{0,3}$/.test(entry.ref) ||
      index.has(entry.ref) ||
      !text(entry.name, 240) ||
      !Array.isArray(entry.parameters) ||
      !Array.isArray(entry.ports) ||
      !Array.isArray(entry.resources) ||
      !entry.uses ||
      typeof entry.uses !== "object" ||
      Array.isArray(entry.uses)
    )
      throw Error();
    const pairs = (rows: unknown[], prefix: string, width: number) =>
      rows.every(
        (row, i) =>
          Array.isArray(row) &&
          row.length === width &&
          row[0] === prefix + (i + 1) &&
          text(row[1], 240, true),
      );
    if (
      !pairs(entry.parameters, "p", 4) ||
      !pairs(entry.ports, "v", 5) ||
      !pairs(entry.resources, "r", 2) ||
      entry.parameters.some(
        ([, , field, value]) =>
          ![
            "minutes",
            "repeatCount",
            "carriersPerTrip",
            "demandQuantity",
            "materialId",
            "assetId",
            "from",
            "to",
            "alternatives",
            "cargo",
          ].includes(field) ||
          (value !== null &&
            !text(
              value,
              field === "alternatives" || field === "cargo" ? 48000 : 360,
            )),
      ) ||
      entry.ports.some(
        ([, , direction, kind, when]) =>
          !["in", "out"].includes(direction) ||
          !edgeKinds.includes(kind) ||
          (when !== null && !text(when, 160)),
      )
    )
      throw Error();
    const definition = entry as ModuleDescription;
    for (const [, , field, initial] of definition.parameters) {
      if (field === "demandQuantity") demandValue(initial ?? "");
      if (initial === null) continue;
      if (field === "cargo") checkCargo(JSON.parse(initial));
      if (field === "repeatCount" || field === "carriersPerTrip")
        repeatValue(field, initial);
    }
    index.set(definition.ref, definition);
    for (const [ref, members] of Object.entries(definition.uses)) {
      if (
        !ref.startsWith("g") ||
        !locks.get(ref) ||
        index.has(ref) ||
        !Array.isArray(members) ||
        members.length !== definition.parameters.length ||
        members.some(
          (id) => !text(id, 5) || !id.startsWith("b") || !locks.get(id),
        )
      )
        throw Error();
      index.set(ref, definition);
    }
  }
  return index;
}

// A list always belongs to exactly one namespace: the graph's a handles
// or a module's r handles. Confirmed plant objects can be used in either.
function checkAlternatives(
  value: string,
  local: ReadonlySet<string>,
  references?: ReadonlyMap<string, string>,
  preferred?: string,
) {
  const values = value.split(",").map((v) => v.trim());
  if (
    values.length > 128 ||
    new Set(values).size !== values.length ||
    values.some(
      (v) =>
        v.length > 360 ||
        v === preferred ||
        (!local.has(v) &&
          (v.startsWith("create:") ||
            !processResources.asset.includes(objectEditor(v) ?? "") ||
            (references &&
              !processResources.asset.includes(references.get(v) ?? "")))),
    )
  )
    throw Error(
      "Choose distinct, confirmed alternatives other than the preferred resource.",
    );
}

function checkCargo(units: unknown, references?: ReadonlyMap<string, string>) {
  if (
    !isCargo(units) ||
    units.some(
      (u) =>
        u.materialId.startsWith("create:") ||
        objectEditor(u.materialId) !== "material" ||
        (references && references.get(u.materialId) !== "material"),
    )
  )
    throw Error(
      "Use distinct cargo units and confirmed material packs from this plant.",
    );
}

function checkModule(
  ref: string,
  values: Map<string, string>,
  modules: ModuleIndex,
  references: ReadonlyMap<string, string> | undefined,
  assumption: boolean,
  locals: ReadonlySet<string>,
) {
  const creating = ref.startsWith("M");
  const name = creating ? values.get("module") : ref;
  const entry = name && modules.get(name);
  if (!entry || (creating && entry.ref !== name))
    throw Error("Choose a shared module from this process.");
  for (const [key, value] of values) {
    if (creating && (key === "module" || key === "parent")) continue;
    if (creating && key === "start" && value === "independent" && !assumption)
      continue;
    const field = entry.parameters.find(([p]) => p === key)?.[2];
    if (
      !field ||
      (field !== "alternatives" && field !== "cargo" && value.length > 360)
    )
      throw Error("Change only a parameter exposed by this module.");
    if (value === "none") continue;
    if (field === "cargo") checkCargo(JSON.parse(value), references);
    else if (field === "alternatives") {
      if (value !== "empty")
        checkAlternatives(
          value,
          new Set(entry.resources.map(([id]) => id)),
          references,
        );
    } else if (field === "repeatCount" || field === "carriersPerTrip") {
      repeatValue(field, value, true);
    } else if (field === "demandQuantity") {
      demandValue(value);
    } else if (field === "minutes") {
      if (!/^\d{1,7}$/.test(value) || Number(value) > 1_000_000)
        throw Error("Enter whole minutes between 0 and 1,000,000.");
    } else {
      if (field === "to" && locals.has(value)) continue;
      if (field !== "materialId" && entry.resources.some(([r]) => r === value))
        continue;
      const kinds =
        field === "materialId" ? ["material"] : ["equipment", "location"];
      if (
        value.startsWith("create:") ||
        !kinds.includes(objectEditor(value) ?? "") ||
        (references && !kinds.includes(references.get(value) ?? ""))
      )
        throw Error("Choose an existing resource for this module.");
    }
  }
  if (creating) modules.set(ref, entry);
}

type CargoLinks = Map<string, { action: string; source?: string }>;

// Resolve actions against the final manifest set so a new activity can refer
// forward to an unload in the same proposal. The editor checks actual paths.
function checkCargoLinks(actions: CargoLinks, manifests: Set<string>) {
  for (const [ref, { action, source }] of actions) {
    if (
      manifests.has(ref) ||
      (usesManifest(action) && (!source || !manifests.has(source)))
    )
      throw Error("Select an upstream cargo manifest in this process.");
  }
}

function checkStockChange(
  actions: CargoLinks,
  ref: string,
  activity: boolean,
  values: Map<string, string>,
) {
  const prior = actions.get(ref);
  const action = values.get("cargoAction") ?? prior?.action;
  // Demand selects actual released stock across visits in this run.
  // Switching to production detaches the old visit, even for an existing step.
  const source =
    values.get("cargoSource") ??
    (usesManifest(action) ? prior?.source : undefined);
  const rate = values.get("releasePercent");
  if (!action && !source && !rate) return;
  if (action === "none" && !values.has("cargoSource") && !rate && activity) {
    actions.delete(ref);
    return;
  }
  if (
    !activity ||
    !isCargoAction(action) ||
    (usesManifest(action)
      ? !source
      : values.has("cargoSource") || values.has("from")) ||
    values.has("role") ||
    ((action === "store" || action === "return") &&
      (values.get("to") === "none" ||
        (prior?.action !== action && !values.has("to")))) ||
    (action === "inspect" && prior?.action !== "inspect" && !rate) ||
    (rate &&
      (action !== "inspect" ||
        !/^\d+(?:\.\d+)?$/.test(rate) ||
        Number(rate) > 100))
  )
    throw Error(
      "Choose a cargo action, manifest, storage destination or release percentage as needed.",
    );
  actions.set(ref, { action, source });
}

const repeatFields = ["repeatCount", "carriersPerTrip"] as const;
type Timing = {
  asset?: string;
  to?: string;
  kind?: string;
  read?: string;
  operator?: string;
  minutes?: number;
  repeatCount?: number;
  carriersPerTrip?: number;
  demandQuantity?: number;
  material?: string;
  role?: string;
  holdUntil?: string;
  phases?: boolean;
  singleRun?: boolean;
  condition?: string;
};

// Keep a read or a comparison distinct from timed work and from ordinary
// decisions. Geometry and operand compatibility use the editor's port rules.
function checkDataFields(
  prior: Timing | undefined,
  values: Map<string, string>,
) {
  const read = values.get("read") ?? prior?.read;
  const operator = values.get("operator") ?? prior?.operator;
  const limit = values.get("limit");
  if (!read && !operator && !limit) return;
  const allowed = new Set(["name", "group", "edge", "kind"]);
  if (read) {
    if (
      !Object.hasOwn(dataNames, read) ||
      (prior ? !prior.read : values.get("kind") !== "activity")
    )
      throw Error("Choose a data read from the library.");
    allowed.add("read");
    if (readMaterial(read as DataKey)) allowed.add("material");
    if (read === "crew") allowed.add("owner");
  } else {
    if (
      !operator ||
      !Object.hasOwn(comparisonSymbols, operator) ||
      (prior ? !prior.operator : values.get("kind") !== "decision") ||
      (limit &&
        limit !== "none" &&
        (!/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(limit) ||
          !Number.isFinite(Number(limit))))
    )
      throw Error("Choose a comparison and a finite limit or two data reads.");
    allowed.add("operator");
    allowed.add("limit");
  }
  for (const key of values.keys())
    if (!allowed.has(key))
      throw Error("Use a separate activity for work or resources.");
}

function demandValue(value: string) {
  const quantity = Number(value);
  if (!/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value) || !validDemand(quantity))
    throw Error(
      "Set a positive demand of at most 1,000,000,000 material units.",
    );
  return quantity;
}

function repeatValue(
  field: (typeof repeatFields)[number],
  value: string,
  linked = false,
) {
  const minimum = (field === "repeatCount" ? 2 : 1) - Number(linked);
  if (
    !/^(0|[1-9]\d?)$/.test(value) ||
    Number(value) < minimum ||
    Number(value) > maxCycles
  )
    throw Error(
      "Enter a whole number between " + minimum + " and " + maxCycles + ".",
    );
  return Number(value);
}

// Validate the final state, including a change to the duration, reservation
// or stock action of a step that already repeats.
function checkRepetition(
  activity: boolean,
  timing: Timing,
  cargo: boolean,
  action?: string,
  values?: Map<string, string>,
) {
  if (action === "preheat" || action === "weigh" || action === "return") {
    const duration = values?.has("minutes")
      ? Number(values.get("minutes"))
      : timing.minutes;
    const asset = values?.get("asset") ?? timing.asset;
    const destination = values?.get("to") ?? timing.to;
    if (
      !activity ||
      duration === undefined ||
      !Number.isInteger(duration) ||
      duration <= 0 ||
      duration > 1_000_000 ||
      cargo ||
      timing.role ||
      timing.phases ||
      timing.singleRun ||
      timing.condition ||
      values?.has("condition") ||
      (action === "preheat" && (!asset || asset === "none")) ||
      (action !== "return" &&
        (values?.has("to") || (!values && timing.to !== undefined))) ||
      (action === "return" &&
        (!destination || destination === "none" || destination === asset))
    ) {
      throw Error(
        "Set a positive duration, a resource for preheating and a separate store for returned stock.",
      );
    }
  }
  if (action === "supply") {
    const quantity = values?.get("demandQuantity");
    const amount =
      quantity === undefined ? timing.demandQuantity : demandValue(quantity);
    const material = values?.get("material") ?? timing.material;
    const capacity = values?.get("carriersPerTrip") ?? timing.carriersPerTrip;
    if (
      !validDemand(amount) ||
      !text(material, 360) ||
      material.startsWith("create:") ||
      objectEditor(material) !== "material" ||
      capacity === undefined ||
      capacity === "none"
    )
      throw Error(
        "Choose a confirmed material, a positive demand and a trip size.",
      );
  } else if (
    values?.has("demandQuantity") ||
    (!values && timing.demandQuantity !== undefined)
  )
    throw Error("Only a production supply action can set a demand quantity.");
  for (const field of repeatFields) {
    const input = values?.get(field);
    if (input !== undefined && !activity)
      throw Error("Repeat an activity only.");
    if (input === "none") continue;
    const count =
      input === undefined ? timing[field] : repeatValue(field, input);
    if (count === undefined) continue;
    const duration = values?.has("minutes")
      ? Number(values.get("minutes"))
      : timing.minutes;
    const hold = values?.get("holdUntil") ?? timing.holdUntil;
    if (
      !activity ||
      duration === undefined ||
      !Number.isInteger(duration) ||
      duration <= 0 ||
      duration > 1_000_000 ||
      !Number.isInteger(count) ||
      count > maxCycles ||
      count < (field === "repeatCount" ? 2 : 1) ||
      cargo ||
      timing.phases ||
      timing.singleRun ||
      timing.role ||
      values?.has("role") ||
      timing.condition ||
      values?.has("condition") ||
      (hold && hold !== "none") ||
      (field === "repeatCount"
        ? !!action
        : !["store", "issue", "remove", "supply"].includes(action ?? ""))
    )
      throw Error(
        "Repeat a timed activity or split a timed stock action into trips. Release resources between cycles.",
      );
  }
}

function processReferences(current: string) {
  const graph: unknown = JSON.parse(current);
  if (
    !only(graph, "groups", "blocks", "edges", "focus", "modules", "resources")
  )
    throw Error();
  const locals = new Set<string>();
  if ("resources" in graph) {
    if (!Array.isArray(graph.resources) || graph.resources.length > 128)
      throw Error();
    for (const entry of graph.resources) {
      if (
        !Array.isArray(entry) ||
        entry.length !== 2 ||
        entry[0] !== "a" + (locals.size + 1) ||
        !text(entry[1], 240, true)
      )
        throw Error();
      locals.add(entry[0]);
    }
  }
  const activities = new Map<string, string | undefined>();
  const manifests = new Set<string>();
  const actions: CargoLinks = new Map();
  const timing = new Map<string, Timing>();
  const releases: string[] = [];
  const refs = new Map<string, boolean>();
  const events = new Set<string>();
  for (const [key, pattern, width] of [
    ["groups", /^g[1-9]\d{0,3}$/, 4],
    ["blocks", /^b[1-9]\d{0,3}$/, 5],
    ["edges", /^e[1-9]\d{0,3}$/, 6],
  ] as const) {
    const rows = graph[key];
    if (!Array.isArray(rows)) throw Error();
    for (const row of rows) {
      if (
        !Array.isArray(row) ||
        row.length !== width ||
        typeof row[0] !== "string" ||
        !pattern.test(row[0]) ||
        refs.has(row[0])
      )
        throw Error();
      const last = row[width - 1];
      if (
        key !== "groups" &&
        !only(last, ...(key === "blocks" ? blockDetailKeys : edgeDetailKeys))
      )
        throw Error();
      const locked =
        key === "groups" ? last : "locked" in last ? last.locked : false;
      if (typeof locked !== "boolean") throw Error();
      if (key === "blocks") {
        if (
          "maxMinutes" in last &&
          (!Number.isInteger(last.maxMinutes) ||
            last.maxMinutes < 0 ||
            last.maxMinutes > 1_000_000)
        )
          throw Error();
        if ("singleRun" in last && typeof last.singleRun !== "boolean")
          throw Error();
        if ("inputRequired" in last && typeof last.inputRequired !== "boolean")
          throw Error();
        if (row[2] === "event" && !("role" in last)) events.add(row[0]);
        if (row[2] === "activity")
          activities.set(
            row[0],
            typeof last.asset === "string" ? last.asset : undefined,
          );
        if (
          ("holdUntil" in last || last.alternatives?.length) &&
          !activities.get(row[0])
        )
          throw Error();
        if ("cargo" in last) {
          if (row[2] !== "activity") throw Error();
          checkCargo(last.cargo);
          manifests.add(row[0]);
        }
        if (
          "cargoAction" in last ||
          "cargoSource" in last ||
          "releasePercent" in last
        ) {
          if (
            row[2] !== "activity" ||
            !isCargoAction(last.cargoAction) ||
            (usesManifest(last.cargoAction)
              ? !text(last.cargoSource, 5)
              : "cargoSource" in last || "from" in last) ||
            (last.cargoAction === "inspect"
              ? typeof last.releasePercent !== "number" ||
                !(last.releasePercent >= 0 && last.releasePercent <= 100)
              : "releasePercent" in last)
          )
            throw Error();
          actions.set(row[0], {
            action: last.cargoAction,
            source: last.cargoSource,
          });
        }
        checkRepetition(
          row[2] === "activity",
          last,
          manifests.has(row[0]),
          actions.get(row[0])?.action,
        );
        if (
          ("read" in last &&
            (row[2] !== "activity" ||
              typeof last.read !== "string" ||
              !Object.hasOwn(dataNames, last.read))) ||
          ("operator" in last &&
            (row[2] !== "decision" ||
              typeof last.operator !== "string" ||
              !Object.hasOwn(comparisonSymbols, last.operator))) ||
          ("limit" in last &&
            (!("operator" in last) || !Number.isFinite(last.limit)))
        )
          throw Error();
        timing.set(row[0], { ...last, kind: row[2] });
        if ("holdUntil" in last) {
          if (
            !text(last.holdUntil, 5) ||
            !last.holdUntil.startsWith("b") ||
            last.holdUntil === row[0]
          )
            throw Error();
          releases.push(last.holdUntil);
        }
        if ("alternatives" in last) {
          const options = last.alternatives;
          if (
            !Array.isArray(options) ||
            options.length > 128 ||
            options.some((v: unknown) => !text(v, 360) || v.includes(",")) ||
            new Set(options).size !== options.length ||
            options.includes(last.asset)
          )
            throw Error();
          if (!locked && options.length)
            checkAlternatives(options.join(","), locals);
        }
      }
      refs.set(row[0], locked);
    }
  }
  if (
    "focus" in graph &&
    (typeof graph.focus !== "string" ||
      !graph.focus.startsWith("b") ||
      !refs.has(graph.focus))
  )
    throw Error();
  if (releases.some((ref) => !refs.has(ref))) throw Error();
  checkCargoLinks(actions, manifests);
  return {
    manifests,
    actions,
    timing,
    locks: refs,
    events,
    modules: moduleIndex(graph.modules, refs),
    locals,
    activities,
  };
}

// Confirmed object references are optional when reading a local pending
// draft. Model output must reference only the resources on the sent list.
export function checkProcessChange(
  operations: unknown,
  {
    locks: existing,
    events,
    modules: catalogue,
    manifests: currentManifests,
    actions: currentActions,
    timing,
    locals,
    activities,
  }: {
    locks: ReadonlyMap<string, boolean>;
    events: ReadonlySet<string>;
    modules?: ModuleIndex;
    manifests: ReadonlySet<string>;
    actions: CargoLinks;
    timing: ReadonlyMap<string, Timing>;
    locals: ReadonlySet<string>;
    activities: ReadonlyMap<string, string | undefined>;
  },
  references?: ReadonlyMap<string, string>,
  assumption = false,
): asserts operations is Operation[] {
  if (
    !Array.isArray(operations) ||
    !operations.length ||
    operations.length > 60 ||
    JSON.stringify(operations).length > 32000
  )
    throw Error(
      "Keep the process proposal within 60 operations and 32,000 characters.",
    );
  const used = new Set(operations.map((item) => item?.ref));
  if (used.size !== operations.length)
    throw Error("Review each group, block and connection only once.");
  const slots = new Set([...existing.keys(), ...used]);
  const modules = new Map(catalogue);
  const manifests = new Set(currentManifests);
  const actions = new Map(currentActions);
  // Register new uses first so edges can precede their module.
  const ordered = [...operations].sort(
    (a, b) => Number(b?.op === "module") - Number(a?.op === "module"),
  );
  for (const item of ordered) {
    if (
      !only(item, "op", "ref", "fields") ||
      typeof item.op !== "string" ||
      !Object.hasOwn(processFields, item.op)
    )
      throw Error("Unknown process operation.");
    const { op, ref, fields } = item;
    const rule = processFields[op as Operation["op"]];
    if (
      !text(ref, 5) ||
      !rule.pattern.test(ref) ||
      (op !== "module" && /^[gbe]/.test(ref) && existing.get(ref) !== false)
    )
      throw Error("Choose an editable item in this process.");
    if (!Array.isArray(fields) || !fields.length || fields.length > 20)
      throw Error("Check the number of process fields.");
    const values = new Map<string, string>();
    for (const field of fields) {
      if (
        !only(field, "key", "value") ||
        !text(field.key, 40) ||
        !text(
          field.value,
          field.key === "alternatives" ||
            field.key === "cargo" ||
            (op === "module" && /^p[1-9]\d{0,3}$/.test(field.key))
            ? 32000
            : 360,
        ) ||
        (!rule.fields.includes(field.key) &&
          !(op === "module" && /^p[1-9]\d{0,3}$/.test(field.key))) ||
        values.has(field.key)
      )
        throw Error("Complete each permitted process field once.");
      values.set(field.key, field.value.trim());
    }
    if (op === "module")
      checkModule(ref, values, modules, references, assumption, locals);
    if (/^[GBE]/.test(ref) && !rule.required.every((k) => values.has(k)))
      throw Error("Complete the required fields for this new process item.");
    if (op === "insert") {
      const edge = values.get("edge")!;
      if (
        !edge.startsWith("e") ||
        existing.get(edge) !== false ||
        used.has(edge)
      )
        throw Error("Use each editable connection only once.");
      used.add(edge);
    }
    if (
      op === "block" &&
      ref.startsWith("b") &&
      (values.has("kind") || values.has("role"))
    )
      throw Error("The kind and role of an existing block are fixed.");
    const requirement = values.get("inputRequired");
    if (requirement !== undefined) {
      const editable =
        events.has(ref) ||
        (values.get("kind") === "event" && !values.has("role"));
      if (!editable || !["yes", "no"].includes(requirement))
        throw Error("Set the input rule on an ordinary event only.");
      if (assumption && requirement === "no")
        throw Error("Confirm the removal of an input requirement explicitly.");
    }
    for (const [key, choices] of [
      ["kind", op === "edge" ? edgeKinds : blockKinds],
      ["role", roles],
      ["condition", conditions],
      ["owner", owners],
    ] as const) {
      const value = values.get(key);
      if (value && !choices.includes(value))
        throw Error("Choose a supported process " + key + ".");
    }
    for (const key of ["minutes", "people"]) {
      const value = values.get(key);
      if (
        value &&
        (!/^\d{1,7}$/.test(value) ||
          Number(value) > (key === "people" ? 30 : 1_000_000))
      )
        throw Error(
          key === "people"
            ? "Use a whole number of people from 0 to 30."
            : "Use whole minutes from 0 to 1,000,000.",
        );
    }
    const group = values.get(
      op === "group" || op === "module" ? "parent" : "group",
    );
    if (
      group &&
      group !== "none" &&
      (!slots.has(group) ||
        !/^[gG]/.test(group) ||
        group === ref ||
        existing.get(group))
    )
      throw Error("Choose a valid, editable parent group.");
    if (op === "edge") {
      for (const key of ["from", "to"]) {
        const id = values.get(key);
        if (id?.includes(".")) {
          const [ref, handle, ...more] = id.split(".");
          const port = modules.get(ref)?.ports.find(([v]) => v === handle);
          if (
            more.length ||
            !/^[gM]/.test(ref) ||
            !port ||
            port[2] !== (key === "from" ? "out" : "in") ||
            (values.has("kind") && values.get("kind") !== port[3]) ||
            (key === "from" &&
              values.has("when") &&
              values.get("when") !== (port[4] ?? "none"))
          )
            throw Error("Choose a matching module input or output.");
          continue;
        }
        if (id && (!slots.has(id) || !/^[bB]/.test(id)))
          throw Error("Choose a block in this process.");
      }
    } else {
      checkDataFields(timing.get(ref), values);
      const cargo = values.get("cargo");
      if (cargo) {
        if (!activities.has(ref) && values.get("kind") !== "activity")
          throw Error("Choose an activity for the cargo list.");
        if (cargo !== "none") {
          checkCargo(JSON.parse(cargo), references);
          manifests.add(ref);
        } else manifests.delete(ref);
      }
      const activity = activities.has(ref) || values.get("kind") === "activity";
      checkStockChange(actions, ref, activity, values);
      checkRepetition(
        activity,
        timing.get(ref) ?? {},
        manifests.has(ref),
        actions.get(ref)?.action,
        values,
      );
      if (values.has("holdUntil") || values.has("alternatives")) {
        const asset = values.get("asset") ?? activities.get(ref);
        const until = values.get("holdUntil");
        const alternatives = values.get("alternatives");
        if (
          !activity ||
          ((!asset || asset === "none") &&
            ((until && until !== "none") ||
              (alternatives && alternatives !== "none")))
        )
          throw Error("Choose an activity and a preferred resource.");
        if (
          until &&
          until !== "none" &&
          (until === ref ||
            !/^[bB]/.test(until) ||
            !slots.has(until) ||
            existing.get(until))
        )
          throw Error("Choose a downstream editable step for release.");
        if (alternatives && alternatives !== "none")
          checkAlternatives(alternatives, locals, references, asset);
      }
      for (const [key, categories] of Object.entries(processResources)) {
        const id = values.get(key);
        const kind = values.get("kind") ?? timing.get(ref)?.kind;
        if (
          (key === "asset" ||
            ((key === "from" || key === "to") &&
              (kind === "transport" || kind === "message")) ||
            (key === "to" && hasStockDestination(actions.get(ref)?.action))) &&
          id &&
          locals.has(id)
        )
          continue;
        if (
          id &&
          id !== "none" &&
          (id.startsWith("create:") ||
            !categories.includes(objectEditor(id) ?? "") ||
            (references && !categories.includes(references.get(id) ?? "")))
        )
          throw Error("Choose a confirmed resource in this plant.");
      }
    }
  }
  checkCargoLinks(actions, manifests);
}

function target(item: unknown): item is Target {
  if (
    !only(
      item,
      "id",
      "label",
      "kind",
      "current",
      "unit",
      "impact",
      "pending",
    ) ||
    !text(item.id, 180) ||
    !text(item.label, 240) ||
    !text(item.unit, 40, true) ||
    !text(item.impact, 600, true)
  )
    return false;
  if (
    /^(?:create:)?(?:control|breaks):/.test(item.id) &&
    item.kind !== "object"
  )
    return false;
  if (
    item.id.startsWith("workflow:") &&
    (item.kind !== "number" || !workflowSettings.has(item.id))
  )
    return false;
  if (item.kind === "process") {
    const id = item.id.slice(8);
    if (
      !item.id.startsWith("process:") ||
      !id.trim() ||
      id.includes(":") ||
      !text(item.current, 48000)
    )
      return false;
    const refs = processReferences(item.current);
    if (item.pending != null) {
      if (!text(item.pending, 32000)) return false;
      checkProcessChange(JSON.parse(item.pending), refs);
    }
    return true;
  }
  const limit = item.kind === "object" ? 1200 : 300;
  return (
    (item.kind === "number" ||
      item.kind === "triangular" ||
      (item.kind === "object" && !!objectEditor(item.id))) &&
    text(item.current, limit, true) &&
    (item.pending == null || text(item.pending, limit, true))
  );
}

function cell(v: unknown, max: number, empty = false): v is string {
  return (
    typeof v === "string" &&
    Array.from(v).length <= max &&
    (empty || !!v.trim()) &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v)
  );
}

type Simulation = components["schemas"]["TwinSimulationRequest"];
// Bound the wire format independently of the plant and simulation code. The
// editor applies its own readiness and resource checks to the current study.
const hourBounds = [0, 52 * 7 * 24 - 1] as const;
const bounds: Record<
  Exclude<Simulation["lever"], "current">,
  readonly [number, number]
> = {
  labStaff: [1, 7],
  vehicles: [1, 200],
  campaign: [1, 8],
  labSlots: [1, 200],
  crewBonus: [0, 30],
  freezerSlots: [1, 1_000_000],
  film: hourBounds,
  tape: hourBounds,
  slit: hourBounds,
  cadence: hourBounds,
};

function simulationDraft(
  input: unknown,
  targets: readonly Target[],
  focus?: string | null,
): Simulation | undefined {
  if (input == null) return;
  if (
    focus != null ||
    !only(
      input,
      "mode",
      "scope",
      "targetId",
      "lever",
      "values",
      "weeks",
      "trials",
      "metric",
      "includeCost",
      "question",
      "rationale",
    )
  )
    throw Error();
  const {
    mode,
    scope,
    targetId,
    lever,
    values,
    weeks,
    trials,
    metric,
    includeCost,
    question,
    rationale,
  } = input;
  if (
    (mode !== "check" && mode !== "experiment") ||
    (scope !== "lab" &&
      scope !== "receipt" &&
      scope !== "planning" &&
      scope !== "production") ||
    !cell(targetId, 180, true) ||
    (targetId &&
      !targets.some((t) => t.kind === "process" && t.id === targetId)) ||
    typeof lever !== "string" ||
    (lever !== "current" && !Object.hasOwn(bounds, lever)) ||
    !Array.isArray(values) ||
    values.length > 6 ||
    new Set(values).size !== values.length ||
    typeof weeks !== "number" ||
    !Number.isInteger(weeks) ||
    weeks < 1 ||
    weeks > 52 ||
    typeof trials !== "number" ||
    !Number.isInteger(trials) ||
    trials < 2 ||
    trials > 100_000 ||
    trials * values.length > 200_000 ||
    typeof metric !== "string" ||
    ![
      "otif",
      "dueRate",
      "area",
      "staffWaitMinutes",
      "labWaitMinutes",
      "freezerPeak",
      "releaseHours",
      "blocked",
    ].includes(metric) ||
    ((lever === "labStaff" || metric === "labWaitMinutes") &&
      scope !== "lab") ||
    typeof includeCost !== "boolean" ||
    !cell(question, 300) ||
    !cell(rationale, 300)
  )
    throw Error();
  if (lever === "current") {
    if (values.length) throw Error();
  } else {
    const [min, max] = bounds[lever as keyof typeof bounds];
    if (
      mode === "check" ||
      !values.length ||
      !values.every((v) => Number.isInteger(v) && v >= min && v <= max)
    )
      throw Error();
  }
  return {
    mode,
    scope,
    targetId,
    lever: lever as Simulation["lever"],
    values,
    weeks,
    trials,
    metric: metric as Simulation["metric"],
    includeCost,
    question: question.trim(),
    rationale: rationale.trim(),
  };
}

export function assistantRequest(input: unknown): Input {
  if (
    !only(
      input,
      "message",
      "allowLookup",
      "image",
      "history",
      "targets",
      "context",
      "focus",
      "simulation",
    )
  )
    throw Error();
  const { message, image, history, targets, context, focus } = input;
  if (
    (input.allowLookup !== undefined &&
      typeof input.allowLookup !== "boolean") ||
    !text(message, 6000, true) ||
    (!message.trim() && !image) ||
    (image != null && !validInlineImage(image)) ||
    !text(context, 240, true) ||
    !Array.isArray(history) ||
    history.length > 12 ||
    !history.every(
      (t) =>
        only(t, "role", "text") &&
        (t.role === "user" || t.role === "assistant") &&
        text(t.text, 6000, true),
    ) ||
    !Array.isArray(targets) ||
    targets.length > 320 ||
    !targets.every(target)
  )
    throw Error();
  const ids = new Set(targets.map((t) => t.id));
  if (
    (context === "Recipe sheet transcription" &&
      (history.length ||
        targets.length ||
        focus != null ||
        input.simulation != null)) ||
    (input.allowLookup &&
      (focus != null ||
        image ||
        input.simulation ||
        context === "Recipe sheet transcription" ||
        targets.some((t) => t.id.startsWith("control:")))) ||
    ids.size !== targets.length ||
    (focus != null && (!text(focus, 180) || !ids.has(focus)))
  )
    throw Error();
  const simulation = simulationDraft(input.simulation, targets, focus);
  const metadata = {
    ...(input.allowLookup === true && { allowLookup: true }),
    message,
    history,
    targets,
    context,
    focus,
    ...(simulation && { simulation }),
  };
  if (new TextEncoder().encode(JSON.stringify(metadata)).length > 200000)
    throw Error();
  return { ...metadata, image };
}

type BacklogItem = components["schemas"]["TwinBacklogItem"];

export function isBacklogItem(input: unknown): input is BacklogItem {
  if (
    !only(
      input,
      "component",
      "purpose",
      "priority",
      "rationale",
      "kind",
      "targetId",
      "question",
    )
  )
    return false;
  const { component, purpose, priority, rationale, kind, targetId, question } =
    input;
  return (
    cell(component, 100) &&
    cell(purpose, 300) &&
    cell(rationale, 240) &&
    cell(question, 240) &&
    (priority === "high" || priority === "medium" || priority === "low") &&
    (kind === "component" || kind === "model" || kind === "evidence") &&
    cell(targetId, 180, true) &&
    targetId === targetId.trim() &&
    !targetId.startsWith("create:")
  );
}

export function assistantReply(
  input: unknown,
  targets: readonly Target[],
  focus?: string | null,
  discussingSimulation = false,
  allowLookup = false,
): Output {
  if (
    !only(
      input,
      "reply",
      "questions",
      "changes",
      "backlog",
      "simulation",
      "lookup",
    )
  )
    throw Error();
  const { reply, questions, changes, backlog = [], lookup } = input;
  const simulation = simulationDraft(input.simulation, targets, focus);
  if (
    !text(reply, 6000) ||
    !Array.isArray(questions) ||
    questions.length > 12 ||
    !questions.every((q) => text(q, 600)) ||
    !Array.isArray(changes) ||
    changes.length > 30 ||
    (changes.length > 0 && (simulation || discussingSimulation)) ||
    !Array.isArray(backlog) ||
    (lookup != null &&
      (!allowLookup ||
        !validLookup(lookup) ||
        focus ||
        discussingSimulation ||
        simulation ||
        changes.length ||
        questions.length ||
        backlog.length)) ||
    backlog.length > 8 ||
    !backlog.every(isBacklogItem) ||
    backlog.some(
      (item) => item.targetId && !targets.some((t) => t.id === item.targetId),
    )
  )
    throw Error();
  const allowed = new Map(
    targets
      .filter((t) => focus == null || t.id === focus)
      .map((t) => [t.id, t.kind]),
  );
  const proposed = new Set(changes.map((item) => item?.id));
  const removed = new Set(
    changes
      .filter(
        (item) =>
          Array.isArray(item?.fields) &&
          item.fields.some(
            (f: unknown) => only(f, "key", "value") && f.key === "remove",
          ),
      )
      .map((item) => item.id),
  );
  const references = new Map<string, Editor>();
  for (const t of targets) {
    if (
      t.kind === "object" &&
      !removed.has(t.id) &&
      (!t.id.startsWith("create:") || proposed.has(t.id) || t.pending?.trim())
    ) {
      const editor = objectEditor(t.id);
      if (!editor) throw Error();
      references.set(t.id, editor);
    }
  }
  for (const item of changes) {
    if (
      !only(
        item,
        "id",
        "reason",
        "values",
        "fields",
        "operations",
        "assumption",
      ) ||
      !text(item.id, 180) ||
      !text(item.reason, 600) ||
      typeof item.assumption !== "boolean"
    )
      throw Error();
    const kind = allowed.get(item.id);
    if (!kind || !allowed.delete(item.id)) throw Error();
    if (kind === "process") {
      if ("values" in item || "fields" in item) throw Error();
      const graph = targets.find((t) => t.id === item.id)!;
      checkProcessChange(
        item.operations,
        processReferences(graph.current),
        references,
        item.assumption,
      );
      continue;
    }
    if ("operations" in item) throw Error();
    if (kind === "object") {
      if ("values" in item) throw Error();
      if (
        item.id.startsWith("control:") &&
        (changes.length !== 1 || item.assumption)
      )
        throw Error();
      if (
        item.assumption &&
        Array.isArray(item.fields) &&
        item.fields.some(
          (f: unknown) =>
            only(f, "key", "value") &&
            destructiveField(String(f.key), String(f.value)),
        )
      )
        throw Error();
      if (removed.has(item.id)) {
        const editor = objectEditor(item.id);
        if (!editor || item.assumption) throw Error();
        checkObjectChange(item.id, item.fields, new Map([[item.id, editor]]));
      } else checkObjectChange(item.id, item.fields, references);
      continue;
    }
    if (
      "fields" in item ||
      !Array.isArray(item.values) ||
      item.values.length > 3 ||
      !item.values.every(Number.isFinite)
    )
      throw Error();
    const [a, b, c] = item.values;
    if (kind === "number") {
      if (item.id.startsWith("workflow:") && !validWorkflowValue(item.id, a))
        throw Error("Invalid workflow setting.");
      if (item.values.length !== 1 || Math.abs(a) > Number.MAX_SAFE_INTEGER)
        throw Error();
    } else if (
      item.values.length &&
      !(
        item.values.length === 3 &&
        a >= 0 &&
        a <= b &&
        b <= c &&
        a < c &&
        c <= 1000000
      )
    )
      throw Error();
  }
  return {
    reply,
    questions,
    changes,
    ...(lookup && { lookup }),
    ...(simulation && { simulation }),
    ...(backlog.length && {
      backlog: backlog.map((item) => ({
        ...item,
        component: item.component.trim(),
        purpose: item.purpose.trim(),
        rationale: item.rationale.trim(),
        question: item.question.trim(),
      })),
    }),
  };
}
