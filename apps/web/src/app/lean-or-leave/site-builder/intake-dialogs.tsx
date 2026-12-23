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
        <button type="button" aria-label="Close" onClick={close}>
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
      warn(e instanceof Error ? e.message : "Check your entries.");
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
            Record the origin of each value. When a value changes, its origin
            resets to unknown. Use neutral codes for sources.
          </p>
          <div className="intake-values intake-headings">
            <span>Parameter</span>
            <span>Value</span>
            <span>Origin</span>
            <span>Source · optional</span>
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
                  aria-label={"Origin " + title}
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
                  aria-label={"Source " + title}
                  maxLength={160}
                  placeholder="Source"
                  value={cell.source ?? ""}
                  onChange={(e) => patch(f, { source: e.target.value })}
                />
              </div>
            );
          })}
          {machine ? (
            <p>
              Coordinates apply only to this row. Use the plant map to move
              several objects together.
            </p>
          ) : (
            <p>
              Empty outtime fields do not count. Changing the container unit
              leaves recipe quantities unchanged.
            </p>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            type="submit"
            className="intake-primary"
            disabled={!Object.keys(edits).length}
          >
            <Check size={15} /> Apply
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
    catalog === "asset" ? "Plant-map-template.csv" : "Materials-template.csv";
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
            : "Check the file format and character encoding.",
        ],
      });
    } finally {
      load(false);
    }
  }
  const changed =
    preview?.lines.filter((x) => x.status !== "Unchanged").length ?? 0;
  return (
    <Modal
      title={(map ? "Plant map" : "Material master") + " · Import"}
      close={close}
    >
      <div className="intake-scroll">
        <div className="intake-row">
          <b>1 · Prepare your table</b>
          <button onClick={() => download(catalog)}>
            <Download size={15} /> CSV template
          </button>
        </div>
        <p>
          Keep the template columns. Matching names update existing entries.
          Blank fields leave values unchanged. Use anonymised data.
        </p>
        <details>
          <summary>Columns and units</summary>
          <p>{template(catalog).split("\r")[0].replaceAll(";", " · ")}</p>
          <p>
            Origin for all filled fields in each row ·{" "}
            {Object.values(statusLabels).join(", ")}. New values default to
            unknown.
          </p>
          {map && (
            <>
              <p>
                Enter mixer quantities in kg, speeds in m/min and storage
                capacity in slots. Leave capacity and people blank for
                buildings, walls and roads. Each row uses absolute coordinates.
              </p>
              <p>Types · {Object.values(names).join(", ")}</p>
            </>
          )}
        </details>
        <b>2 · Choose a file</b>
        <p>
          Upload a UTF-8 CSV or the first sheet of an XLSX workbook without
          formulas. Up to 500 rows and 2 MB. Your browser processes the file
          locally.
        </p>
        <label className="intake-file">
          <FileSpreadsheet size={18} />
          <input
            aria-label="Choose CSV or XLSX"
            disabled={reading}
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => void inspect(e.target.files?.[0])}
          />
        </label>
        {reading && <p role="status">Checking table…</p>}
        {preview && (
          <>
            {!!preview.errors.length && (
              <div role="alert">
                <b>Import paused · {preview.errors.length} issues</b>
                {preview.errors.map((error, i) => (
                  <div key={i}>{error}</div>
                ))}
              </div>
            )}
            <b>3 · Preview · {changed} changes</b>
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
        <button onClick={close}>Cancel</button>
        <button
          className="intake-primary"
          disabled={!preview?.next || !changed}
          onClick={() => preview?.next && save(preview.next)}
        >
          <Check size={15} /> Apply import
        </button>
      </footer>
    </Modal>
  );
}
