import { contained } from "./geometry";
import { carrierPresets, containersPerSlot } from "./material-policy";
import type { Asset, Material, MaterialCarrier, Site } from "./model";
import {
  hazardOptions,
  inLayout,
  isRoom,
  layoutFor,
  slotCount,
} from "./storage-layout";

type Fields = Map<string, string>;
// The wire contract has already validated each individual number. A proposal
// may also depend on a value only present on the current material or rack.
const decimal = (value: string) => Number(value.replace(",", "."));

export function editMaterialStorage(item: Material, fields: Fields) {
  for (const key of [
    "minTemperatureC",
    "maxTemperatureC",
    "spoolLengthM",
  ] as const) {
    const value = fields.get(key);
    if (value !== undefined)
      item[key] = value === "none" ? undefined : decimal(value);
  }
  if (fields.has("massKg")) item.massKg = decimal(fields.get("massKg")!);
  if (fields.has("minRestUnit")) item.minRestUnit = fields.get("minRestUnit");
  if (fields.has("twoSigmaPct")) {
    const spread = fields.get("twoSigmaPct")!;
    item.twoSigmaPct = spread === "none" ? undefined : decimal(spread);
  }
  const hazards = fields.get("hazards");
  if (hazards !== undefined) {
    // Match the exact catalogue spelling used by storage compatibility.
    // Additional properties remain visible even if no slot supports them yet.
    const options = [...hazardOptions, ...item.hazards];
    item.hazards =
      hazards === "none"
        ? []
        : hazards.split(",").map((label) => {
            const value = label.trim();
            return (
              options.find((h) => h.toLowerCase() === value.toLowerCase()) ??
              value
            );
          });
  }

  const kind = fields.get("carrierType") as
    MaterialCarrier["kind"] | "none" | undefined;
  const dimensions = ["widthMm", "depthMm", "heightMm", "grossKg"] as const;
  if (
    !kind &&
    !fields.has("tareKg") &&
    !dimensions.some((key) => fields.has(key))
  )
    return;
  const count = containersPerSlot(item);
  if (kind === "none") {
    item.containersPerSlot = count;
    delete item.carrier;
    return;
  }
  const type = kind ?? item.carrier?.kind;
  if (!type) throw Error("Choose a carrier before entering loaded dimensions.");
  const pallet = type === "euro-pallet";
  if (!fields.has("containersPerSlot")) {
    item.containersPerSlot =
      type === "ibc" || (pallet && count > 4) ? 1 : count;
  }
  // Switching carrier resets the previous load. Only the standard pallet
  // footprint is prefilled, just as in the material editor.
  const old = item.carrier?.kind === type ? item.carrier : undefined;
  const measure = (key: (typeof dimensions)[number], preset?: number) => {
    const raw = fields.get(key);
    const value = raw === undefined ? (old?.[key] ?? preset) : decimal(raw);
    if (value === undefined)
      throw Error(
        "Provide loaded width, depth, height and gross weight for the carrier.",
      );
    return value;
  };
  const preset = carrierPresets[type];
  if (old?.tareKg !== undefined && fields.has("grossKg"))
    throw Error(
      "Set the empty carrier weight. Gross weight follows the material quantity.",
    );
  const tare = fields.get("tareKg");
  const tareKg =
    tare !== undefined
      ? decimal(tare)
      : old
        ? old.tareKg
        : fields.has("grossKg")
          ? undefined
          : preset.tareKg;
  item.carrier = {
    kind: type,
    widthMm: measure(
      "widthMm",
      fields.has("grossKg") && !pallet ? undefined : preset.widthMm,
    ),
    depthMm: measure(
      "depthMm",
      fields.has("grossKg") && !pallet ? undefined : preset.depthMm,
    ),
    heightMm: measure("heightMm"),
    // saveMaterial derives gross after stageRow applies the final unit and quantity.
    ...(tareKg === undefined
      ? { grossKg: measure("grossKg") }
      : { tareKg, grossKg: 0 }),
  };
}

// Work on a private copy before staging the row. Validate occupancy against
// the derived capacity and record any implied change in floor-plan width.
export function editStorageLayout(asset: Asset, fields: Fields) {
  const height = fields.get("heightM");
  if (height !== undefined) {
    if (!isRoom(asset) && asset.kind !== "rack")
      throw Error("Only rooms and racks have a storage height.");
    asset.storage = { ...asset.storage, heightM: decimal(height) };
  }
  if (!["bays", "levels", "slotsPerLevel"].some((key) => fields.has(key)))
    return;
  if (asset.kind !== "rack")
    throw Error("Choose a rack to set bays, levels and slots.");
  const old = layoutFor(asset);
  const layout = {
    bays: Number(fields.get("bays") ?? old.bays),
    levels: Number(fields.get("levels") ?? old.levels),
    slots: Number(fields.get("slotsPerLevel") ?? old.slots),
  };
  const capacity = slotCount(layout);
  if (layout.bays > 1000 || layout.levels > 1000 || capacity > 1_000_000)
    throw Error(
      "A rack can have up to 1,000 bays and levels and 1,000,000 slots in total.",
    );
  if (fields.has("capacity") && decimal(fields.get("capacity")!) !== capacity)
    throw Error("Rack capacity must match the total number of slots.");
  if (
    [...(asset.storage?.overrides ?? []), ...(asset.storage?.uses ?? [])].some(
      (scope) => !inLayout(layout, scope),
    )
  )
    throw Error(
      "Reset assignments and conditions before removing their bays, levels or slots.",
    );
  if (layout.bays !== old.bays && !fields.has("width"))
    fields.set("width", ((asset.width / old.bays) * layout.bays).toFixed(2));
  asset.storage = { ...asset.storage, layout };
  asset.capacity = capacity;
}

export function assignStorageParent(
  site: Site,
  asset: Asset,
  fields: Fields,
  resolve: (key: string) => string,
  hall?: Asset,
) {
  const ref = fields.get("parent");
  if (!ref) return;
  const rack = asset.kind === "rack";
  if (!rack && !isRoom(asset))
    throw Error("Only rooms and racks can have a storage parent.");
  const id = ref === "none" ? undefined : resolve(ref);
  const parent = id ? site.assets.find((a) => a.id === id) : undefined;
  if (id && (!parent || (rack ? !isRoom(parent) : parent.kind !== "hall")))
    throw Error("Assign a rack to a room or a room to a building.");
  if (
    hall &&
    parent &&
    (rack ? !contained(parent, hall) : hall.id !== parent.id)
  )
    throw Error("Choose a storage parent inside the selected building.");
  asset.storage = { ...asset.storage, parentId: id };
  return parent;
}
