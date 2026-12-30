import { materialFitIndex } from "./material-fit";
import type {
  Asset,
  Place,
  RoomGate,
  Site,
  StorageRole,
  UseScope,
} from "./model";
import { targetId, type ChatChange, type ChatTarget } from "./assistant-types";
import {
  applyRackEdit,
  selectionLabel,
  selectionSlots,
  type RackEdit,
  type RackSelection,
} from "./rack-selection";
import {
  centreM,
  createGate,
  fitGate,
  validGates,
  wallLength,
} from "./room-gate-geometry";
import {
  hazardOptions,
  inLayout,
  isRoom,
  storageConditions,
} from "./storage-layout";
import { capacityAt, layoutFor, sameScope, usageAt } from "./storage-uses";

const usageNames = {
  random: "Storage",
  inbound: "Delivery",
  outbound: "Pickup",
  kanban: "Kanban",
};

function address({ bay, level, slot }: UseScope) {
  return (
    [bay && "B" + bay, level && "L" + level, slot && "S" + slot]
      .filter(Boolean)
      .join("") || "rack"
  );
}

function supplyText(site: Site, place: Place) {
  const supply = place.replenishment;
  const unit =
    site.materials?.find((m) => m.id === place.materialId)?.unit ?? "units";
  return supply
    ? "Replenishment on · " +
        supply.unitsPerSlot +
        " " +
        unit +
        "/slot · " +
        supply.leadMinutes +
        " min loaded trip"
    : "Replenishment off";
}

function describeArea(site: Site, asset: Asset, scope: UseScope) {
  const usage = usageAt(asset, scope);
  const { role, place } = usage;
  const equipment = place.machineId
    ? site.assets.find((a) => a.id === place.machineId)?.name
    : role === "inbound" || role === "outbound"
      ? "shared FCFS"
      : "all equipment";
  const materials = (
    place.materialIds ?? (place.materialId ? [place.materialId] : [])
  )
    .map((id) => site.materials?.find((m) => m.id === id)?.name)
    .join(", ");
  const conditions = storageConditions(site, asset, scope);
  return [
    usageNames[role],
    equipment,
    materials || (role === "kanban" ? "material missing" : undefined),
    !sameScope(usage, scope) && "Usage from " + address(usage),
    role === "kanban" &&
      "Reorder at " +
        place.reorderAt +
        (place.reorderAt === 1 ? " slot" : " slots"),
    role === "kanban" && supplyText(site, place),
    conditions.temperatureC + " °C",
    conditions.allowed.join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function gateText(asset: Asset, gate: RoomGate, index: number) {
  return (
    "G" +
    (index + 1) +
    " " +
    gate.name +
    " · " +
    gate.side +
    " · centre " +
    Number(centreM(asset, gate).toFixed(4)) +
    " m · width " +
    gate.widthM +
    " m"
  );
}

// Context is bounded independently of the local revision check. Explicitly
// indicate omitted addresses rather than truncating names or target IDs.
function summarize(rows: string[], max = 460) {
  let text = "";
  for (const [i, row] of rows.entries()) {
    if (text.length + row.length + 2 > max)
      return text + " … (" + (rows.length - i) + " more)";
    text += (text ? " / " : "") + row;
  }
  return text;
}

export function storageDetails(site: Site, a: Asset) {
  if (isRoom(a))
    return [
      a.storage?.allowed?.join(", "),
      a.gates?.length
        ? summarize(a.gates.map((gate, i) => gateText(a, gate, i)))
        : "No gates",
    ]
      .filter(Boolean)
      .join(" · ");
  if (a.kind !== "rack") return;
  const scopes = new Map<string, UseScope>();
  for (const scope of [
    ...(a.storage?.uses ?? []),
    ...(a.storage?.overrides ?? []),
  ])
    scopes.set(address(scope), scope);
  return [
    storageConditions(site, a).allowed.join(", "),
    a.place && usageAt(a).role === "kanban" && supplyText(site, a.place),
    scopes.size &&
      summarize(
        [...scopes]
          .slice(0, 12)
          .map(([id, scope]) => id + " " + describeArea(site, a, scope)),
      ),
    scopes.size > 12 && scopes.size - 12 + " more areas",
  ]
    .filter(Boolean)
    .join(" · ");
}

function areaText(
  site: Site,
  a: Asset,
  selection: RackSelection,
  review = false,
) {
  if (!selection.length) return "No slots selected";
  const label = selectionLabel(selection);
  if (selection.length === 1) {
    const scope = selection[0];
    const slots = selectionSlots(a, selection);
    const overrides = scope.slot ? 0 : slots - capacityAt(a, scope);
    return [
      label,
      slots > 1 && slots + " slots",
      describeArea(site, a, scope),
      overrides > 0 && overrides + " with separate usage",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const groups = new Map<string, string[]>();
  for (const scope of selection) {
    const description = describeArea(site, a, scope);
    if (!groups.has(description)) groups.set(description, []);
    groups.get(description)!.push(address(scope));
  }
  const rows = Array.from(groups, ([description, positions]) => {
    if (positions.length === 1) return positions[0] + " " + description;
    const ids = review
      ? positions.join(", ")
      : positions.slice(0, 20).join(", ") + (positions.length > 20 ? " …" : "");
    return positions.length + " × " + description + " (" + ids + ")";
  });
  const title = label + (groups.size > 1 ? " · mixed" : "");
  return title + " · " + (review ? rows.join(" / ") : summarize(rows, 420));
}

export function shareStorageFocus(
  site: Site,
  targets: ChatTarget[],
  activeId?: string,
  selection?: RackSelection,
) {
  const asset = site.assets.find((a) => a.id === activeId);
  if (
    !asset ||
    (!isRoom(asset) && asset.kind !== "rack" && asset.kind !== "buffer")
  )
    return targets;
  const id = targetId("location", asset.id);
  const label = isRoom(asset) ? "room" : asset.kind;
  const focus =
    "Selected " +
    label +
    (asset.kind === "rack"
      ? " · Front view · " + areaText(site, asset, selection ?? [])
      : "");
  return targets.map((t) =>
    t.id === id
      ? { ...t, impact: (focus + " · " + t.impact).slice(0, 600) }
      : t,
  );
}

// Freeze the exact UI selection at send time. Changing rack, toggling more
// slots, or discussing a draft later must never redirect pending edits.
export function bindRackSelection(
  changes: ChatChange[],
  activeId?: string,
  selection?: RackSelection,
  discussing?: ChatChange,
) {
  return changes.map((change) => {
    if (!("fields" in change)) return change;
    const fields = new Map(change.fields.map((f) => [f.key, f.value.trim()]));
    const scope = fields.get("scope");
    const previous =
      discussing?.id === change.id && "fields" in discussing
        ? discussing.rackSelection
        : undefined;
    const captured =
      previous ??
      (activeId && change.id === targetId("location", activeId)
        ? selection
        : undefined);
    // An omitted scope in an otherwise valid reply must never widen an
    // assignment on the selected rack to all of its slots.
    const implicit =
      !scope &&
      captured &&
      (rackFields(fields) ||
        fields.has("machine") ||
        fields.has("material") ||
        fields.has("reorderAt"));
    if (!implicit && scope !== "selected") return change;
    if (!captured?.length)
      throw Error("Select at least one slot in this rack’s Front view first.");
    return {
      ...change,
      fields: implicit
        ? [...change.fields, { key: "scope", value: "selected" }]
        : change.fields,
      rackSelection: captured.map((s) => ({ ...s })),
    };
  });
}

export function rackArea(
  a: Asset,
  scope: string | undefined,
  selection?: RackSelection,
): RackSelection {
  if (scope === "selected") {
    if (!selection?.length) throw Error("Select an area in Front view first.");
    return selection;
  }
  if (!scope || scope === "rack") return [{}];
  const match = /^(?:B(\d+))?(?:L(\d+))?(?:S(\d+))?$/.exec(scope);
  const area = {
    ...(match?.[1] && { bay: Number(match[1]) }),
    ...(match?.[2] && { level: Number(match[2]) }),
    ...(match?.[3] && { slot: Number(match[3]) }),
  };
  if (!inLayout(layoutFor(a), area))
    throw Error("Choose a position inside this rack.");
  return [area];
}

type Fields = Map<string, string>;
export function rackFields(fields: Fields) {
  return ["scope", "usage", "temperatureC", "allowed"].some((k) =>
    fields.has(k),
  );
}

function decimal(text: string) {
  const value = Number(text.replace(",", "."));
  if (!/^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text) || !Number.isFinite(value))
    throw Error("Enter a number without a unit.");
  return value;
}

function adjustGate(a: Asset, fields: Fields) {
  const ref = fields.get("gate")!;
  const gates = [...(a.gates ?? [])];
  const index = ref === "new" ? gates.length : Number(ref.slice(1)) - 1;
  let n = 1;
  while (gates.some((g) => g.id === "gate-" + n)) n++;
  const original = ref === "new" ? createGate(a, "gate-" + n) : gates[index];
  if (!original)
    throw Error("Check the gate reference and the available room wall.");
  if (fields.has("gateRemove")) gates.splice(index, 1);
  else {
    const side =
      (fields.get("gateWall") as RoomGate["side"] | undefined) ?? original.side;
    const gate = {
      ...original,
      side,
      name: fields.get("gateName") ?? original.name,
      widthM: fields.has("gateWidthM")
        ? decimal(fields.get("gateWidthM")!)
        : original.widthM,
    };
    if (fields.has("gatePositionM"))
      gate.offset =
        (decimal(fields.get("gatePositionM")!) / wallLength(a, side)) * 100;
    else if (ref === "new" || side !== original.side) {
      const fitted = fitGate(a, gate, side, wallLength(a, side) / 2);
      if (!fitted)
        throw Error("Choose a wall with enough space for this gate.");
      gate.offset = fitted.offset;
    }
    gates[index] = gate;
  }
  a.gates = gates.length ? gates : undefined;
}

// Run on a staged asset only. Stock and replenishment keep the same checks
// as manual changes, including inherited assignments on a mixed selection.
export function editStorage(
  site: Site,
  asset: Asset,
  fields: Fields,
  resolve: (id: string) => string,
  selection?: RackSelection,
) {
  if (fields.has("gate")) adjustGate(asset, fields);
  if (asset.gates && !validGates(asset))
    throw Error(
      "Use a unique gate name and fit the entire opening on a free section of the room wall.",
    );
  const usage = fields.get("usage") as StorageRole | "inherit" | undefined;
  const scope = fields.get("scope");
  const temperature = fields.get("temperatureC");
  const allowed = fields.get("allowed");
  if (!usage && !scope && !temperature && !allowed) return;
  const patch: RackEdit = {};
  if (temperature)
    patch.temperatureC =
      temperature === "inherit" ? null : decimal(temperature);
  if (allowed) {
    patch.allowed =
      allowed === "inherit"
        ? null
        : allowed === "none"
          ? []
          : allowed.split(",").map((x) => x.trim());
    if (patch.allowed?.some((value) => !hazardOptions.some((v) => v === value)))
      throw Error("Choose a supported material property.");
  }
  if (isRoom(asset) && !usage && !scope) {
    asset.storage = {
      ...asset.storage,
      ...(temperature && { temperatureC: patch.temperatureC ?? undefined }),
      ...(allowed && { allowed: patch.allowed ?? undefined }),
    };
    return;
  }
  if (asset.kind !== "rack")
    throw Error("Select a rack to configure slot assignments.");
  const area = rackArea(asset, scope, selection);
  const machine = fields.get("machine"),
    material = fields.get("material");
  if (usage === "inherit") patch.inheritUsage = true;
  else if (usage) patch.role = usage;
  if (
    ["reorderAt", "replenishment", "unitsPerSlot", "leadMinutes"].some((key) =>
      fields.has(key),
    )
  ) {
    patch.kanban = {};
    for (const key of ["reorderAt", "unitsPerSlot", "leadMinutes"] as const) {
      if (fields.has(key)) patch.kanban[key] = decimal(fields.get(key)!);
    }
    if (fields.has("replenishment"))
      patch.kanban.replenishment = fields.get("replenishment") === "yes";
  }
  if (machine) patch.machineId = machine === "none" ? null : resolve(machine);
  if (material)
    patch.materialIds =
      material === "none"
        ? []
        : material.split(",").map((id) => resolve(id.trim()));
  const result = applyRackEdit(site, asset, area, patch);
  if (
    (usage === "kanban" || material) &&
    area.some((s) => {
      const { role, place } = usageAt(result, s);
      return role === "kanban" && !place.materialId;
    })
  )
    throw Error("Choose one material for Kanban. Equipment is optional.");
  Object.assign(asset, result);
}

export function storageReview(
  site: Site,
  next: Site,
  change: ChatChange,
  a?: Asset,
) {
  if (!a || !("fields" in change)) return;
  const fields = new Map(change.fields.map((f) => [f.key, f.value.trim()]));
  const old = site.assets.find((x) => x.id === a.id);
  if (!old) return;
  if (
    [...fields.keys()].some((k) =>
      [
        "name",
        "hall",
        "x",
        "y",
        "width",
        "height",
        "parent",
        "heightM",
        "bays",
        "levels",
        "slotsPerLevel",
        "capacity",
      ].includes(k),
    )
  )
    return;
  const gate = fields.get("gate");
  if (gate && !rackFields(fields)) {
    const i =
      gate === "new" ? (old.gates?.length ?? 0) : Number(gate.slice(1)) - 1;
    return {
      before: gate === "new" ? "No opening" : gateText(old, old.gates![i], i),
      after: fields.has("gateRemove")
        ? "Gate removed"
        : gateText(a, a.gates![i], i),
    };
  }
  if (a.kind === "rack" && rackFields(fields)) {
    const area = rackArea(a, fields.get("scope"), change.rackSelection);
    return {
      before: areaText(site, old, area, true),
      after: areaText(next, a, area, true),
    };
  }
}

// Counts depend on the whole map, not the material being edited. Attach them
// only to the confirmed context, outside proposal values and conflict checks.
export function shareMaterialFit(site: Site, targets: ChatTarget[]) {
  const byId = new Map(
    site.materials?.map((m) => [targetId("material", m.id), m]),
  );
  const fitFor = materialFitIndex(site);
  return targets.map((t) => {
    const m = byId.get(t.id);
    if (!m || t.pending) return t;
    const fit = fitFor(m);
    const summary =
      fit.slots +
      " nominal storage slots, " +
      fit.handoffSlots +
      " handoff slots, " +
      fit.peerCount +
      " other materials with the same requirements" +
      (fit.missing.length
        ? " (unchecked: " + fit.missing.join(", ") + ")"
        : "");
    return { ...t, impact: (t.impact + " " + summary).slice(0, 600) };
  });
}
