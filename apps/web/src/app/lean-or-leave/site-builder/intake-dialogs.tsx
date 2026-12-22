import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Download, FileSpreadsheet, X } from "lucide-react";
import { names, units, type Site } from "./model";
import { parseProject } from "./storage";
import {
  fieldLabels,
  numeric,
  parameters,
  statusLabels,
  type Catalog,
  type Item,
  type Parameter,
  type Status,
} from "./intake-provenance";
import {
  initialCell,
  prepareImport,
  template,
  updateRow,
  type Cell,
  type Edits,
  type Preview,
} from "./intake-data";
import { readRows } from "./intake-files";

type DialogProps = {
  site: Site;
  save: (site: Site) => void;
  close: () => void;
};
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="intake-modal"
      aria-label={title}
      ref={ref}
      onCancel={close}
    >
      <header>
        <h3>{title}</h3>
        <button type="button" aria-label="Schließen" onClick={close}>
          <X size={17} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function EditItem({
  site,
  row,
  close,
  save,
}: DialogProps & { row: Item }) {
  const [edits, set] = useState<Edits>({});
  const [error, warn] = useState("");
  const machine = "kind" in row;
  const get = (f: Parameter) => edits[f] ?? initialCell(row, f);
  function patch(f: Parameter, change: Partial<Cell>) {
    const value = { ...get(f), ...change };
    const next = { ...edits, [f]: value };
    if (f === "unit" && change.text !== undefined)
      next.quantity = { text: get("quantity").text, status: "unknown" };
    set(next);
    warn("");
  }
  function apply() {
    try {
      const updated = updateRow(site, row, edits);
      save(parseProject(JSON.stringify(updated)));
    } catch (e) {
      warn(e instanceof Error ? e.message : "Eingaben prüfen.");
    }
  }
  return (
    <Modal
      title={row.name + " · " + (machine ? names[row.kind] : "Material")}
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <div className="intake-scroll">
          <p>
            Trage je Wert die Herkunft ein. Nach einer Änderung gilt sie
            zunächst als unbekannt. Verwende für Quellen neutrale Kürzel.
          </p>
          <div className="intake-values intake-headings">
            <span>Parameter</span>
            <span>Wert</span>
            <span>Herkunft</span>
            <span>Quelle · optional</span>
          </div>
          {parameters(row).map((f) => {
            const cell = get(f);
            const title = fieldLabels[f];
            const unit = f === "capacity" && machine ? units[row.kind] : "";
            return (
              <div key={f} className="intake-values">
                <label htmlFor={"intake-" + f}>
                  {title} {unit && "(" + unit + ")"}
                </label>
                <input
                  id={"intake-" + f}
                  aria-label={title}
                  inputMode={numeric(f) ? "decimal" : "text"}
                  maxLength={160}
                  value={cell.text}
                  onChange={(e) =>
                    patch(f, {
                      text: e.target.value,
                      status: "unknown",
                      source: undefined,
                    })
                  }
                />
                <select
                  aria-label={"Herkunft " + title}
                  data-status={cell.status}
                  value={cell.status}
                  onChange={(e) =>
                    patch(f, { status: e.target.value as Status })
                  }
                >
                  {Object.entries(statusLabels).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={"Quelle " + title}
                  maxLength={160}
                  placeholder="Quelle"
                  value={cell.source ?? ""}
                  onChange={(e) => patch(f, { source: e.target.value })}
                />
              </div>
            );
          })}
          {machine ? (
            <p>
              Koordinaten gelten nur für diese Zeile. Zum gemeinsamen
              Verschieben die Werkskarte nutzen.
            </p>
          ) : (
            <p>
              Freie Outtime-Felder werden nicht gewertet. Eine Änderung der
              Gebindeeinheit rechnet keine Rezeptmengen um.
            </p>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={close}>
            Abbrechen
          </button>
          <button
            type="submit"
            className="intake-primary"
            disabled={!Object.keys(edits).length}
          >
            <Check size={15} /> Übernehmen
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function download(catalog: Catalog) {
  const csv = template(catalog);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download =
    catalog === "asset"
      ? "Vorlage-Werkskarte.csv"
      : "Vorlage-Materialstamm.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function ImportItems({
  site,
  catalog,
  save,
  close,
}: DialogProps & { catalog: Catalog }) {
  const [preview, show] = useState<Preview>();
  const [reading, load] = useState(false);
  const map = catalog === "asset";
  async function inspect(file?: File) {
    if (!file) return;
    show(undefined);
    load(true);
    try {
      show(prepareImport(site, catalog, await readRows(file)));
    } catch (e) {
      show({
        lines: [],
        errors: [
          e instanceof Error && !("code" in e)
            ? e.message
            : "Dateiformat oder Zeichensatz prüfen.",
        ],
      });
    } finally {
      load(false);
    }
  }
  const changed =
    preview?.lines.filter((x) => x.status !== "Unverändert").length ?? 0;
  return (
    <Modal
      title={(map ? "Werkskarte" : "Materialstamm") + " importieren"}
      close={close}
    >
      <div className="intake-scroll">
        <div className="intake-row">
          <b>1 · Tabelle vorbereiten</b>
          <button onClick={() => download(catalog)}>
            <Download size={15} /> CSV-Vorlage
          </button>
        </div>
        <p>
          Die Spalten der Vorlage beibehalten. Gleiche Namen aktualisieren
          vorhandene Einträge. Leere Felder lassen bestehende Werte unverändert.
          Verwende anonymisierte Angaben.
        </p>
        <details>
          <summary>Spalten und Einheiten</summary>
          <p>{template(catalog).split("\r")[0].replaceAll(";", " · ")}</p>
          <p>
            Herkunft für befüllte Felder pro Zeile ·{" "}
            {Object.values(statusLabels).join(", ")}. Ohne Angabe gelten neue
            Werte als unbekannt.
          </p>
          {map && (
            <>
              <p>
                Mischermengen in kg, Geschwindigkeiten in m/min und
                Lagerkapazitäten in Plätzen. Für Hallen, Wände und Fahrwege
                Kapazität und Personal leer lassen. Positionen gelten absolut je
                Zeile.
              </p>
              <p>Typen · {Object.values(names).join(", ")}</p>
            </>
          )}
        </details>
        <b>2 · Datei auswählen</b>
        <p>
          CSV in UTF-8 oder XLSX, erstes Blatt, ohne Formeln. Bis 500 Zeilen und
          2 MB. Die Datei wird im Browser ausgewertet.
        </p>
        <label className="intake-file">
          <FileSpreadsheet size={18} />
          <input
            aria-label="CSV oder XLSX auswählen"
            disabled={reading}
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => void inspect(e.target.files?.[0])}
          />
        </label>
        {reading && <p role="status">Prüfe Tabelle …</p>}
        {preview && (
          <>
            {!!preview.errors.length && (
              <div role="alert">
                <b>Import angehalten · {preview.errors.length} Hinweise</b>
                {preview.errors.map((error, i) => (
                  <div key={i}>{error}</div>
                ))}
              </div>
            )}
            <b>3 · Vorschau · {changed} Änderungen</b>
            {preview.lines.map((line) => (
              <div className="intake-diff" key={line.line}>
                <strong>{line.name}</strong>
                <span>{line.status}</span>
                <small>{line.detail}</small>
              </div>
            ))}
          </>
        )}
      </div>
      <footer>
        <button onClick={close}>Abbrechen</button>
        <button
          className="intake-primary"
          disabled={!preview?.next || !changed}
          onClick={() => preview?.next && save(preview.next)}
        >
          <Check size={15} /> Import übernehmen
        </button>
      </footer>
    </Modal>
  );
}
