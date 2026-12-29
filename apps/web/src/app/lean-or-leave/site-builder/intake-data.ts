import { createLocation } from "./location-creation";
import { syncStoragePositions } from "./geometry";
import { blankMaterial, saveMaterial } from "./materials";
import { names, type Kind, type Site } from "./model";
import { validPlace } from "./places";
import { requiredKg } from "./machines";
import { parseProject } from "./storage";
import type { Row } from "./intake-files";
import {
  evidence,
  fieldLabels,
  fields,
  numeric,
  parameters,
  readValue,
  record,
  statusLabels,
  type Catalog,
  type Evidence,
  type Item,
  type Parameter,
  type Status,
} from "./intake-provenance";

const key = (value: string) => value.trim().normalize("NFC").toLowerCase();
export type Cell = Evidence & { text: string };
export type Edits = Partial<Record<Parameter, Cell>>;

export function initialCell(row: Item, f: Parameter): Cell {
  const value = readValue(row, f);
  const text = typeof value === "number" ? String(value) : (value ?? "");
  return { ...evidence(row, f), text };
}

function parse(f: Parameter, raw: string) {
  const value = raw.trim();
  if (!value && f === "outtime") return undefined;
  if (!value && f !== "storage")
    throw new Error(fieldLabels[f] + " is missing.");
  if (!numeric(f)) {
    if (value.length > 160) throw new Error(fieldLabels[f] + " is too long.");
    return value;
  }
  const n = Number(value.replace(",", "."));
  if (
    !/^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(value) ||
    !Number.isFinite(n) ||
    n > 1_000_000 ||
    (["quantity", "outtime"].includes(f) && n <= 0) ||
    (["width", "height"].includes(f) && n < 0.1) ||
    (f === "crew" && (n < 1 || n > 30 || !Number.isInteger(n)))
  )
    throw new Error(fieldLabels[f] + " needs checking.");
  return n;
}

// Absolute coordinates only move the edited objects. Resolve storage links
// against the final coordinates, even if a rack precedes its room in a file.
function finishRows(site: Site, next: Site) {
  if (site.assets === next.assets) return next;
  const before = new Map(site.assets.map((a) => [a.id, a]));
  const moved = new Set<string>();
  for (const a of next.assets) {
    const old = before.get(a.id);
    if (
      !old ||
      old.x !== a.x ||
      old.y !== a.y ||
      old.width !== a.width ||
      old.height !== a.height
    )
      moved.add(a.id);
  }
  return syncStoragePositions(next, moved);
}

export function updateRow(site: Site, old: Item, cells: Edits): Site {
  return finishRows(site, stageRow(site, old, cells));
}

// Bulk imports and assistant reviews each resolve placement once per batch.
export function stageRow(site: Site, old: Item, cells: Edits): Site {
  const next = { ...old };
  const keys = parameters(next);
  for (const f of keys) {
    const cell = cells[f];
    if (!cell) continue;
    const value = parse(f, cell.text);
    if (
      (value === undefined || value === "") &&
      (cell.status !== "unknown" || cell.source?.trim())
    )
      throw new Error(
        fieldLabels[f] + " must have a value before you assign a source.",
      );
    Object.assign(next, { [f]: value });
  }
  for (const f of keys) {
    const cell = cells[f];
    if (!cell) continue;
    next.provenance = record(next, f, {
      status: cell.status,
      source: cell.source?.trim(),
    });
  }
  if (next.provenance && !Object.keys(next.provenance).length)
    delete next.provenance;
  if (!("kind" in next)) {
    if (
      site.materials?.some(
        (m) => m.id !== next.id && key(m.name) === key(next.name),
      )
    )
      throw new Error("That material name is already in use.");
    return saveMaterial(site, next);
  }
  if (
    site.assets.some((a) => a.id !== next.id && key(a.name) === key(next.name))
  )
    throw new Error("That name is already on the map.");
  if (
    next.x + next.width > site.width + 1e-8 ||
    next.y + next.height > site.height + 1e-8
  )
    throw new Error("The footprint extends beyond the site boundary.");
  if (
    next.capacity < 0 ||
    (keys.includes("capacity") &&
      (keys.includes("crew")
        ? next.capacity < 0.01
        : !Number.isInteger(next.capacity) || next.capacity < 1))
  )
    throw new Error(
      "Enter a positive capacity. Storage slots must be whole numbers.",
    );
  if (
    cells.capacity &&
    next.kind === "mixer" &&
    next.capacity + 1e-8 < requiredKg(next)
  )
    throw new Error("The new capacity must fit every existing recipe.");
  if (
    cells.capacity &&
    (next.storage?.layout || next.storage?.floorSlots !== undefined) &&
    "kind" in old &&
    next.capacity !== old.capacity
  )
    throw Error(
      "The capacity is calculated from rack slots. Edit the rack layout on the plant map.",
    );
  if (!validPlace(next, site))
    throw new Error(
      "Check capacity, occupancy and reorder level for this location.",
    );
  return {
    ...site,
    assets: site.assets.some((a) => a.id === next.id)
      ? site.assets.map((a) => (a.id === next.id ? next : a))
      : [...site.assets, next],
  };
}

const headers = (catalog: Catalog) => [
  ...(catalog === "asset" ? ["Type"] : []),
  ...fields[catalog].map((f) => fieldLabels[f]),
  "Origin",
  "Source",
];
export function template(catalog: Catalog) {
  const sample =
    catalog === "asset"
      ? [
          "Mixer",
          "M-101",
          "350",
          "2",
          "20",
          "20",
          "10",
          "11",
          "Example",
          "Training",
        ]
      : [
          "Resin X",
          "Drum",
          "80",
          "kg",
          "Freezer",
          "18",
          "0",
          "100",
          "Example",
          "Training",
        ];
  return (
    "\uFEFF" + headers(catalog).join(";") + "\r\n" + sample.join(";") + "\r\n"
  );
}
function enumKey<T extends string>(
  labels: Record<T, string>,
  value: string,
): T | undefined {
  return (Object.keys(labels) as T[]).find(
    (k) => key(labels[k]) === key(value) || key(k) === key(value),
  );
}
function items(site: Site, catalog: Catalog): Item[] {
  return catalog === "asset" ? site.assets : (site.materials ?? []);
}
export type Preview = {
  next?: Site;
  lines: {
    line: number;
    name: string;
    status: "New" | "Updated" | "Unchanged";
    detail: string;
  }[];
  errors: string[];
};
export function prepareImport(
  site: Site,
  catalog: Catalog,
  rows: Row[],
): Preview {
  const result: Preview = { errors: [], lines: [] };
  const header = rows[0]?.cells.map(key) ?? [];
  const required = headers(catalog).map(key);
  if (
    header.length !== required.length ||
    !required.every((s) => header.includes(s))
  )
    throw new Error(
      "Check the column headers against the template for " +
        (catalog === "asset" ? "the plant map" : "Materials") +
        " · Compare.",
    );
  if (rows.length < 2) throw new Error("No data rows found.");
  const seen = new Set<string>();
  let next = site;
  for (const { line, cells } of rows.slice(1)) {
    const get = (name: string) => cells[header.indexOf(key(name))] ?? "";
    const name = get("Name");
    try {
      if (!name) throw new Error("Name is missing.");
      if (
        cells.length > header.length &&
        cells.slice(header.length).some(Boolean)
      )
        throw new Error("Extra columns without headers.");
      if (cells.some((c) => /^[=+@-]/.test(c)))
        throw new Error(
          "Use plain values without formula symbols or negative numbers.",
        );
      if (seen.has(key(name)))
        throw new Error(name + " appears twice in the file.");
      seen.add(key(name));
      const matches = items(site, catalog).filter(
        (item) => key(item.name) === key(name),
      );
      if (matches.length > 1) throw new Error(name + " is ambiguous.");
      const kind =
        key(get("Type")) === "room temperature"
          ? "room"
          : enumKey<Kind>(names, get("Type"));
      const previous = matches[0];
      if (
        catalog === "asset" &&
        (!kind || (previous && "kind" in previous && previous.kind !== kind))
      )
        throw new Error(
          "The type is missing, unknown or different from the existing equipment.",
        );
      const row =
        previous ?? (kind ? createLocation(kind, []) : blankMaterial());
      const origin = get("Origin");
      const status = origin ? enumKey<Status>(statusLabels, origin) : undefined;
      const source = get("Source");
      if (origin && !status) throw new Error("Unknown origin.");
      if (source && !status)
        throw new Error("Specify an origin for the source.");
      if (source.length > 160)
        throw new Error("Shorten the source to 160 characters.");
      const edits: Edits = {};
      const notes: string[] = [];
      const editable = parameters(row);
      for (const field of fields[catalog]) {
        const label = fieldLabels[field],
          text = get(label);
        if (!editable.includes(field)) {
          if (text && text !== "0")
            throw new Error(label + " is unavailable for this type.");
          continue;
        }
        // Blank cells keep existing values; no guessed quantities on new rows.
        if (!text && previous) continue;
        const value = parse(field, text);
        const info = { status: status ?? "unknown", source };
        const changed =
          !previous ||
          value !== readValue(row, field) ||
          (field === "quantity" &&
            "unit" in row &&
            !!get(fieldLabels.unit) &&
            row.unit !== get(fieldLabels.unit));
        const old = evidence(row, field);
        const newOrigin =
          status && (status !== old.status || source !== (old.source ?? ""));
        if (!changed && !newOrigin) continue;
        edits[field] = { text, ...(text ? info : { status: "unknown" }) };
        if (text) notes.push(label + " " + text);
      }
      // SQL JSON object key order is not stable. Compare values and evidence.
      const changed = Object.keys(edits).length > 0;
      if (changed) next = stageRow(next, row, edits);
      if (status && changed)
        notes.push(statusLabels[status] + (source ? " · " + source : ""));
      result.lines.push({
        line,
        name,
        status: !previous ? "New" : changed ? "Updated" : "Unchanged",
        detail: notes.join(" · "),
      });
    } catch (e) {
      result.errors.push(
        "Row " +
          line +
          " · " +
          (e instanceof Error ? e.message : "Check the details."),
      );
    }
  }
  if (!result.errors.length)
    result.next = parseProject(JSON.stringify(finishRows(site, next)));
  return result;
}
