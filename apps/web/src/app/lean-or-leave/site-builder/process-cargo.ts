import { containersPerSlot } from "./material-policy";
import type { Material, Site } from "./model";
import type { ProcessBlock } from "./process-v7";

// Unit IDs are local to the manifest. For a physical occurrence, the enclosing
// process run and projected block ID are part of the key as well.
export type CargoUnit = {
  id: string;
  lot: string;
  materialId: string;
  carrierId: string;
  container: string;
  unit: string;
  expected: number;
  actual?: number;
  damaged?: true;
};
export type CargoTransfer = CargoUnit & {
  blockId: string;
  at: number;
  actual: number;
  status: "matched" | "damaged" | "variance" | "missing";
};

function label(value: unknown, limit: number) {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= limit &&
    !/\p{Cc}/u.test(value)
  );
}
const fields = new Set([
  "id",
  "lot",
  "materialId",
  "carrierId",
  "container",
  "unit",
  "expected",
  "actual",
  "damaged",
]);
function quantity(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1e12;
}
export function isCargo(value: unknown): value is CargoUnit[] {
  if (!Array.isArray(value) || !value.length || value.length > 64) return false;
  const ids = new Set<string>();
  for (const row of value) {
    if (
      !row ||
      typeof row !== "object" ||
      Object.keys(row).some((k) => !fields.has(k)) ||
      !label(row.id, 80) ||
      ids.has(row.id.trim()) ||
      !label(row.lot, 80) ||
      !label(row.carrierId, 80) ||
      !label(row.materialId, 200) ||
      !label(row.container, 160) ||
      !label(row.unit, 160) ||
      !quantity(row.expected) ||
      !row.expected ||
      (row.actual !== undefined && !quantity(row.actual)) ||
      (row.damaged !== undefined && row.damaged !== true)
    )
      return false;
    ids.add(row.id.trim());
  }
  return true;
}

export function acceptsCargo(b: ProcessBlock) {
  return (
    b.kind === "activity" &&
    !b.cargoAction &&
    !b.read &&
    !b.materialId &&
    !b.states?.length &&
    !b.times?.length &&
    !b.outcomes &&
    !b.measurement &&
    !b.flowRole
  );
}

// A variant has no permanent ID. Match its declared contents, never its
// position in the catalogue. A changed nominal quantity needs an explicit
// review, even when the new pack is still measured in the same unit.
function packsFor(material: Material, u: CargoUnit) {
  if (material.unit !== u.unit) return [];
  return [material, ...(material.packVariants ?? [])].filter(
    (p) => p.container === u.container && p.quantity === u.expected,
  );
}
export function cargoIssue(site: Site, units: CargoUnit[]): string | undefined {
  if (!isCargo(units))
    return "Enter 1 to 64 cargo units with unique IDs, lot, carrier and valid quantities.";
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  const carriers = new Map<string, { pack: string; count: number }>();
  for (const u of units) {
    const m = materials.get(u.materialId);
    if (!m) return u.id + " · Choose an existing material for this cargo unit.";
    const matches = packsFor(m, u);
    if (matches.length > 1)
      return (
        u.id +
        " · Give containers with the same quantity distinct names in Materials before using " +
        m.name +
        "."
      );
    const p = matches[0];
    if (!p)
      return (
        u.id +
        " · Check the container, nominal quantity and unit against " +
        m.name +
        " in Materials."
      );
    const key = JSON.stringify([u.materialId, u.container, u.expected, u.unit]);
    const carrier = carriers.get(u.carrierId.trim()) ?? { pack: key, count: 0 };
    if (carrier.pack !== key)
      return (
        u.carrierId +
        " · Use a separate carrier for different materials or packs."
      );
    if (
      ++carrier.count >
      (p === m ? containersPerSlot(m) : (p.containersPerSlot ?? 1))
    )
      return (
        u.carrierId +
        " · Too many containers for one carrier of " +
        m.name +
        "."
      );
    carriers.set(u.carrierId.trim(), carrier);
  }
}

export function cargoTransfer(
  blockId: string,
  unit: CargoUnit,
  at: number,
): CargoTransfer {
  const actual = unit.actual ?? unit.expected;
  const status =
    actual === 0
      ? "missing"
      : unit.damaged
        ? "damaged"
        : actual !== unit.expected
          ? "variance"
          : "matched";
  return { ...unit, blockId, actual, at, status };
}

// Keep catalogue changes and manifest snapshots in sync. A renaming or pack
// reorder is harmless. A change to a referenced quantity needs a new binding.
export function cargoMaterialIssue(site: Site, material: Material) {
  const next = {
    ...site,
    materials: site.materials?.map((m) =>
      m.id === material.id ? material : m,
    ),
  };
  for (const entry of [
    ...(site.processComponents ?? []),
    ...(site.workflows ?? []),
  ])
    for (const block of entry.graph.blocks) {
      if (!block.cargo?.some((u) => u.materialId === material.id)) continue;
      const issue = cargoIssue(next, block.cargo);
      if (issue)
        return (
          entry.name +
          " · " +
          block.name +
          " · Update the linked cargo manifest before changing this pack. " +
          issue
        );
    }
}
