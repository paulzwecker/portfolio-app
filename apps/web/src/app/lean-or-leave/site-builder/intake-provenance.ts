import {
  isMachine,
  units,
  type Asset,
  type Material,
  type Site,
} from "./model";

export const statusLabels = {
  measured: "Gemessen",
  verified: "Verifiziert",
  estimated: "Geschätzt",
  example: "Beispielwert",
  unknown: "Unbekannt",
} as const;
export type Status = keyof typeof statusLabels;
export type Catalog = "asset" | "material";
export type Item = Asset | Material;

export const fieldLabels = {
  name: "Name",
  capacity: "Kapazität",
  crew: "Personal",
  x: "X (m)",
  y: "Y (m)",
  width: "Breite (m)",
  height: "Tiefe (m)",
  container: "Gebinde",
  quantity: "Menge",
  unit: "Einheit",
  storage: "Lagerung",
  thaw: "Auftauen (h)",
  warm: "Aufwärmen (h)",
  outtime: "Outtime (h)",
} as const;
export type Parameter = keyof typeof fieldLabels;
export const fields: Record<Catalog, Parameter[]> = {
  asset: ["name", "capacity", "crew", "x", "y", "width", "height"],
  material: [
    "name",
    "container",
    "quantity",
    "unit",
    "storage",
    "thaw",
    "warm",
    "outtime",
  ],
};
export function parameters(item: Item) {
  return "kind" in item
    ? fields.asset.filter(
        (f) =>
          (f !== "crew" || isMachine(item)) &&
          (f !== "capacity" || units[item.kind]),
      )
    : fields.material;
}
export function numeric(f: Parameter) {
  return !["name", "container", "storage", "unit"].includes(f);
}
export function readValue(item: Item, field: Parameter) {
  return (item as Partial<Record<Parameter, number | string>>)[field];
}
export type Evidence = { status: Status; source?: string };
export type Provenance = Partial<
  Record<Parameter, Evidence & { value: number | string; unit?: string }>
>;

export function validProvenance(
  p: unknown,
  catalog: Catalog,
): p is Provenance | undefined {
  if (p === undefined) return true;
  if (!p || typeof p !== "object" || Array.isArray(p)) return false;
  return Object.entries(p).every(([key, info]) => {
    const f = key as Parameter;
    return (
      fields[catalog].includes(f) &&
      info !== null &&
      typeof info === "object" &&
      Object.keys(info).every((k) =>
        ["status", "value", "unit", "source"].includes(k),
      ) &&
      typeof info.status === "string" &&
      Object.hasOwn(statusLabels, info.status) &&
      (numeric(f)
        ? Number.isFinite(info.value)
        : typeof info.value === "string" && !!info.value.trim()) &&
      (info.source === undefined ||
        (typeof info.source === "string" && info.source.length <= 160)) &&
      (info.unit === undefined ||
        (f === "quantity" && typeof info.unit === "string"))
    );
  });
}

// Never carry verification forward to a changed value, even if it changed in
// another editor. A container amount only makes sense in the recorded unit.
function current(item: Item, f: Parameter) {
  const entry = item.provenance?.[f];
  if (
    entry &&
    entry.value === readValue(item, f) &&
    !(f === "quantity" && "unit" in item && item.unit !== entry.unit)
  )
    return entry;
}
export function evidence(item: Item, f: Parameter): Evidence {
  const entry = current(item, f);
  return entry
    ? { status: entry.status, source: entry.source }
    : { status: "unknown" };
}

// Edits in the map and material editor must remove obsolete private sources
// and old values, especially when replacing real names with neutral codes.
export function pruneEvidence(site: Site): Site {
  function clean<T extends Item>(item: T): T {
    if (!item.provenance) return item;
    const keys = Object.keys(item.provenance) as Parameter[];
    const valid = parameters(item);
    const stale = keys.filter((k) => !valid.includes(k) || !current(item, k));
    if (!stale.length) return item;
    const next = { ...item };
    const p = { ...item.provenance };
    for (const k of stale) delete p[k];
    if (stale.length === keys.length) delete next.provenance;
    else next.provenance = p;
    return next;
  }
  function prune<T extends Item>(rows: T[]) {
    const result = rows.map(clean);
    return result.some((item, i) => item !== rows[i]) ? result : rows;
  }
  const assets = prune(site.assets),
    materials = site.materials && prune(site.materials);
  return assets === site.assets && materials === site.materials
    ? site
    : { ...site, assets, materials };
}

export function record(item: Item, f: Parameter, info: Evidence): Provenance {
  const p = { ...item.provenance };
  const value = readValue(item, f);
  if (
    value === undefined ||
    value === "" ||
    (info.status === "unknown" && !info.source)
  )
    delete p[f];
  else
    p[f] = {
      status: info.status,
      value,
      ...(info.source ? { source: info.source } : {}),
      ...(f === "quantity" && "unit" in item ? { unit: item.unit } : {}),
    };
  return p;
}

export function quality(item: Item) {
  const tracked = parameters(item).filter(
    (f) => f !== "outtime" || readValue(item, f) !== undefined,
  );
  const values = tracked.map((f) => evidence(item, f).status);
  return {
    total: tracked.length,
    documented: values.filter((v) => v !== "unknown" && v !== "example").length,
    confirmed: values.filter((v) => v === "verified" || v === "measured")
      .length,
    examples: values.filter((v) => v === "example").length,
  };
}

// Used only when creating the sample, never infer a source for an old project.
export function withExampleSources(site: Site): Site {
  const example = <T extends Item>(item: T): T => {
    const row = { ...item };
    for (const f of parameters(row))
      row.provenance = record(row, f, { status: "example" });
    return row;
  };
  return {
    ...site,
    assets: site.assets.map(example),
    materials: site.materials?.map(example),
  };
}
