import { createAsset } from "./example";
import { blankMaterial, saveMaterial } from "./materials";
import { names, type Kind, type Site } from "./model";
import { validPlace } from "./places";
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
  const text =
    typeof value === "number" ? String(value).replace(".", ",") : (value ?? "");
  return { ...evidence(row, f), text };
}

function parse(f: Parameter, raw: string) {
  const value = raw.trim();
  if (!value && f === "outtime") return undefined;
  if (!value && f !== "storage") throw new Error(fieldLabels[f] + " fehlt.");
  if (!numeric(f)) {
    if (value.length > 160) throw new Error(fieldLabels[f] + " ist zu lang.");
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
    throw new Error(fieldLabels[f] + " prüfen.");
  return n;
}

// Absolute coordinates in the table affect only the explicitly edited objects.
export function updateRow(site: Site, old: Item, cells: Edits): Site {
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
        fieldLabels[f] + " vor Zuordnung einer Quelle ausfüllen.",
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
      throw new Error("Materialname schon vergeben.");
    return saveMaterial(site, next);
  }
  if (
    site.assets.some((a) => a.id !== next.id && key(a.name) === key(next.name))
  )
    throw new Error("Name auf der Karte schon vergeben.");
  if (
    next.x + next.width > site.width + 1e-8 ||
    next.y + next.height > site.height + 1e-8
  )
    throw new Error("Grundfläche liegt außerhalb des Geländes.");
  if (
    next.capacity < 0 ||
    (keys.includes("capacity") &&
      (keys.includes("crew")
        ? next.capacity < 0.01
        : !Number.isInteger(next.capacity) || next.capacity < 1))
  )
    throw new Error(
      "Positive Kapazität angeben. Stellplätze müssen ganzzahlig sein.",
    );
  if (!validPlace(next, site))
    throw new Error("Kapazität, Belegung und Meldebestand des Platzes prüfen.");
  return {
    ...site,
    assets: site.assets.some((a) => a.id === next.id)
      ? site.assets.map((a) => (a.id === next.id ? next : a))
      : [...site.assets, next],
  };
}

const headers = (catalog: Catalog) => [
  ...(catalog === "asset" ? ["Typ"] : []),
  ...fields[catalog].map((f) => fieldLabels[f]),
  "Herkunft",
  "Quelle",
];
export function template(catalog: Catalog) {
  const sample =
    catalog === "asset"
      ? [
          "Mischer",
          "M-101",
          "350",
          "2",
          "20",
          "20",
          "10",
          "11",
          "Beispielwert",
          "Schulung",
        ]
      : [
          "Harz X",
          "Fass",
          "80",
          "kg",
          "Freezer",
          "18",
          "0",
          "100",
          "Beispielwert",
          "Schulung",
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
    status: "Neu" | "Aktualisiert" | "Unverändert";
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
      "Spaltenüberschriften mit der Vorlage für " +
        (catalog === "asset" ? "die Werkskarte" : "Materialien") +
        " abgleichen.",
    );
  if (rows.length < 2) throw new Error("Keine Datenzeilen gefunden.");
  const seen = new Set<string>();
  let next = site;
  for (const { line, cells } of rows.slice(1)) {
    const get = (name: string) => cells[header.indexOf(key(name))] ?? "";
    const name = get("Name");
    try {
      if (!name) throw new Error("Name fehlt.");
      if (
        cells.length > header.length &&
        cells.slice(header.length).some(Boolean)
      )
        throw new Error("Zusätzliche Spalten ohne Überschrift.");
      if (cells.some((c) => /^[=+@-]/.test(c)))
        throw new Error(
          "Nur Werte ohne Formelzeichen oder negative Zahlen verwenden.",
        );
      if (seen.has(key(name))) throw new Error(name + " doppelt in der Datei.");
      seen.add(key(name));
      const matches = items(site, catalog).filter(
        (item) => key(item.name) === key(name),
      );
      if (matches.length > 1) throw new Error(name + " ist nicht eindeutig.");
      const kind = enumKey<Kind>(names, get("Typ"));
      const previous = matches[0];
      if (
        catalog === "asset" &&
        (!kind || (previous && "kind" in previous && previous.kind !== kind))
      )
        throw new Error(
          "Typ fehlt, ist unbekannt oder weicht von der vorhandenen Anlage ab.",
        );
      const row = previous ?? (kind ? createAsset(kind, []) : blankMaterial());
      const origin = get("Herkunft");
      const status = origin ? enumKey<Status>(statusLabels, origin) : undefined;
      const source = get("Quelle");
      if (origin && !status) throw new Error("Unbekannte Herkunft.");
      if (source && !status)
        throw new Error("Zur Quelle eine Herkunft angeben.");
      if (source.length > 160)
        throw new Error("Quelle auf 160 Zeichen kürzen.");
      const edits: Edits = {};
      const notes: string[] = [];
      const editable = parameters(row);
      for (const field of fields[catalog]) {
        const label = fieldLabels[field],
          text = get(label);
        if (!editable.includes(field)) {
          if (text && text !== "0")
            throw new Error(label + " ist für diesen Typ nicht vorgesehen.");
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
      if (changed) next = updateRow(next, row, edits);
      if (status && changed)
        notes.push(statusLabels[status] + (source ? " · " + source : ""));
      result.lines.push({
        line,
        name,
        status: !previous ? "Neu" : changed ? "Aktualisiert" : "Unverändert",
        detail: notes.join(" · "),
      });
    } catch (e) {
      result.errors.push(
        "Zeile " +
          line +
          " · " +
          (e instanceof Error ? e.message : "Angaben prüfen."),
      );
    }
  }
  if (!result.errors.length) result.next = parseProject(JSON.stringify(next));
  return result;
}
