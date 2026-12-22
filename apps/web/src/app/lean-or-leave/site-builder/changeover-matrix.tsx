import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import {
  axes,
  readCell,
  rollEvents,
  writeCell,
  type Activity,
  type RollEvent,
} from "./changeovers";
import { Field } from "./fields";
import type { Asset, Site } from "./model";

export type MatrixProps = {
  asset: Asset;
  site: Site;
  onChange: (patch: Pick<Asset, "changeovers" | "changeEvents">) => void;
};

const views = {
  setup: "Rüsten",
  cleaning: "Reinigen",
  batch: "Loswechsel",
  resin: "Harzwechsel",
  light: "Zwischenreinigung",
  deep: "Großreinigung",
  film: "Filmwechsel",
  paper: "Papierwechsel",
  fibre: "Faserwechsel",
};
type View = keyof typeof views;
function cellType(view: View): Activity {
  if (view === "resin" || view === "batch") return "setup";
  if (view === "deep" || view === "light") return "cleaning";
  return view;
}
function applies(view: View, same: boolean) {
  if (view === "resin" || view === "deep" || view === "fibre") return !same;
  if (view === "batch" || view === "light") return same;
  return true;
}

const help: Record<View, string> = {
  setup:
    "Gleiches Harz auf der Diagonale bedeutet Loswechsel. Alle anderen Felder zeigen den Harzwechsel.",
  cleaning:
    "Bei gleichem Harz gilt die Zwischenreinigung. Beim Harzwechsel ersetzt die Großreinigung sie.",
  batch:
    "Rüsten bei einem neuen Los desselben Harzes. Hier änderst du die Diagonale der Rüstmatrix.",
  resin: "Rüsten beim Wechsel des Harzsystems. Dazu kommt die Großreinigung.",
  light:
    "Reinigen beim Loswechsel mit gleichem Harz. Nach einem Stillstand kann die Reinigung auch innerhalb des Loses anfallen.",
  deep: "Reinigen beim Harzwechsel. Eine Zwischenreinigung fällt dann weg.",
  film: "Zwischen zwei Filmrollen, auch innerhalb desselben Loses.",
  paper:
    "Beim Anbruch einer weiteren Papierrolle. Die Woche bündelt diese Minuten am Anfang des Filmauftrags.",
  fibre:
    "Beim Wechsel des Fasermaterials zwischen zwei Tape-Aufträgen. Die Fasern stammen aus dem kg-Eingang des Rezepts.",
};

function MinuteInput({
  label,
  value,
  save,
}: {
  label: string;
  value?: number;
  save: (v?: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const current = value === undefined ? "" : String(value).replace(".", ",");
  const text = (draft ?? current).trim();
  const invalid =
    draft !== undefined && text !== "" && !/^\d{1,6}([.,]\d{1,2})?$/.test(text);
  return (
    <>
      <input
        aria-label={label}
        inputMode="decimal"
        size={3}
        aria-invalid={invalid}
        maxLength={9}
        value={draft ?? current}
        placeholder="–"
        onChange={(event) => setDraft(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            setDraft(undefined);
          }
          if (event.key === "Enter" && !invalid) event.currentTarget.blur();
        }}
        onBlur={() => {
          const next = text ? Number(text.replace(",", ".")) : undefined;
          if (draft !== undefined && !invalid && next !== value) save(next);
          setDraft(undefined);
        }}
      />
      {invalid && <span role="alert">0 bis 999999,99 min</span>}
    </>
  );
}

export function MatrixEditor({ asset, site, onChange }: MatrixProps) {
  const [view, chooseView] = useState<View>("setup");
  const [crew, chooseCrew] = useState<number>();
  const [added, add] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const people = crew ?? asset.crew;
  const activity = cellType(view);
  const event: RollEvent | undefined =
    activity === "setup" || activity === "cleaning" ? undefined : activity;
  const settings = asset.changeEvents ?? { times: [] };
  const source = axes(asset, activity);
  const fibre = activity === "fibre";
  const labels = new Map(site.materials?.map((m) => [m.id, m.name]));
  const name = (key: string) => (fibre ? (labels.get(key) ?? key) : key);
  const keys = fibre
    ? source
    : [...new Set([...source, ...added])].sort((a, b) =>
        a.localeCompare(b, "de", { numeric: true }),
      );
  // Bound the editable grid even for a sparse, imported matrix with many axes.
  const [rowPage, setRowPage] = useState(0);
  const [columnPage, setColumnPage] = useState(0);
  function block(offset: number) {
    return keys.slice(
      offset < keys.length ? offset : 0,
      (offset < keys.length ? offset : 0) + 12,
    );
  }
  const rows = block(rowPage);
  const columns = block(columnPage);
  const ranges = keys.flatMap((first, i) =>
    i % 12
      ? []
      : [
          <option value={i} key={i}>
            {name(first)} – {name(keys[Math.min(keys.length - 1, i + 11)])}
          </option>,
        ],
  );
  const copy = () => {
    let next = asset;
    for (const from of rows)
      for (const to of columns) {
        if (!applies(view, from === to)) continue;
        const direction = { from, to, people };
        const value = readCell(asset, activity, {
          ...direction,
          people: asset.crew,
        });
        if (
          value !== undefined &&
          readCell(asset, activity, direction) === undefined
        )
          next = { ...next, ...writeCell(next, activity, direction, value) };
      }
    if (next !== asset)
      onChange({
        changeovers: next.changeovers,
        changeEvents: next.changeEvents,
      });
  };
  const timeFor = (from: string, to: string, n: number) =>
    readCell(asset, activity, { from, to, people: n });
  const canCopy =
    people !== asset.crew &&
    rows.some((from) =>
      columns.some(
        (to) =>
          applies(view, from === to) &&
          timeFor(from, to, people) === undefined &&
          timeFor(from, to, asset.crew) !== undefined,
      ),
    );
  const idle = settings.afterIdleMinutes;
  return (
    <div className="sbx-matrix">
      <div className="sbi-pair">
        <label className="sbi-field">
          Wechselart
          <select
            aria-label="Wechselart"
            value={view}
            onChange={(e) => {
              chooseView(e.currentTarget.value as View);
              setRowPage(0);
              setColumnPage(0);
            }}
          >
            <option value="setup">Rüsten</option>
            <option value="cleaning">Reinigen</option>
            <optgroup label="Ausschnitte der Matrizen">
              {(["resin", "batch", "light", "deep"] as const).map((v) => (
                <option key={v} value={v}>
                  {views[v]}
                </option>
              ))}
            </optgroup>
            {rollEvents(asset).map((v) => (
              <option key={v} value={v}>
                {views[v]}
              </option>
            ))}
          </select>
        </label>
        <label className="sbi-field">
          Personen
          <select
            aria-label="Personen beim Wechsel"
            value={people}
            onChange={(e) => chooseCrew(Number(e.currentTarget.value))}
          >
            {Array.from({ length: 30 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
                {i + 1 === asset.crew ? " · geplant" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        {view === "film" && asset.kind === "tape"
          ? "Beim Wechsel des Ober- und Unterfilmpaars vor dem nächsten Tape-Auftrag."
          : help[view]}
      </p>
      {keys.length > 12 && (
        <div className="sbi-pair">
          <label className="sbi-field">
            Zeilen
            <select
              value={rowPage < keys.length ? rowPage : 0}
              onChange={(e) => setRowPage(Number(e.currentTarget.value))}
            >
              {ranges}
            </select>
          </label>
          <label className="sbi-field">
            Spalten
            <select
              value={columnPage < keys.length ? columnPage : 0}
              onChange={(e) => setColumnPage(Number(e.currentTarget.value))}
            >
              {ranges}
            </select>
          </label>
        </div>
      )}
      {keys.length > 0 && (
        <div className="sbx-scroll">
          <table className="sbx-grid" aria-label={views[view] + " in Minuten"}>
            <thead>
              <tr>
                <th scope="col">
                  Von ↓<br />
                  Nach →
                </th>
                {columns.map((key) => (
                  <th key={key} scope="col">
                    {name(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((from) => (
                <tr key={from}>
                  <th scope="row">{name(from)}</th>
                  {columns.map((to) => (
                    <td key={to} data-same={from === to}>
                      {applies(view, from === to) ? (
                        <MinuteInput
                          key={JSON.stringify([view, people])}
                          label={
                            views[view] +
                            " · " +
                            name(from) +
                            " nach " +
                            name(to) +
                            " in Minuten"
                          }
                          value={timeFor(from, to, people)}
                          save={(value) =>
                            onChange(
                              writeCell(
                                asset,
                                activity,
                                { from, to, people },
                                value,
                              ),
                            )
                          }
                        />
                      ) : (
                        <span aria-label="nicht anwendbar">·</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {keys.length > 0 && (
        <p>
          Minuten je Wechsel · Leere Felder (–) sind offen, 0 bedeutet kein
          Zeitbedarf.{" "}
          {!event && "Diese Minuten fallen zusätzlich zu den Rezeptphasen an."}
        </p>
      )}
      {people !== asset.crew && (
        <p>
          Die Werkswoche verwendet die geplante Besetzung der Anlage (
          {asset.crew}). Hier bearbeitest du nur die Zeiten für {people}.
        </p>
      )}
      {canCopy && (
        <button className="sbi-add" type="button" onClick={copy}>
          <Copy size={15} /> Fehlende Zeiten von {asset.crew} Personen
          übernehmen{keys.length > 12 && " (Ausschnitt)"}
        </button>
      )}
      {event && (
        <label className="sbi-field">
          Zeit in der Werkswoche
          <select
            aria-label="Zeit in der Werkswoche"
            value={settings.mode?.[event] ?? "included"}
            onChange={(e) =>
              onChange({
                changeEvents: {
                  ...settings,
                  mode: { ...settings.mode, [event]: e.currentTarget.value },
                },
              })
            }
          >
            <option value="included">Im Rezept enthalten</option>
            <option value="extra">Zusätzlich zum Wechsel</option>
            <option value="parallel">Parallel zum Loswechsel</option>
          </select>
        </label>
      )}
      {event && settings.mode?.[event] === "parallel" && (
        <p>
          Die längste parallele Tätigkeit oder die Summe aus Rüsten und Reinigen
          bestimmt den Stillstand. Zusätzliche Tätigkeiten kommen danach.
        </p>
      )}
      {(view === "light" || view === "cleaning") && (
        <>
          <label className="sbx-idle">
            <input
              type="checkbox"
              checked={idle !== undefined}
              onChange={(e) =>
                onChange({
                  changeEvents: {
                    ...settings,
                    afterIdleMinutes: e.currentTarget.checked ? 120 : undefined,
                  },
                })
              }
            />
            Auch nach Stillstand zwischen Arbeitsgängen reinigen
          </label>
          {idle !== undefined && (
            <Field
              label="Stillstand ab"
              min={1}
              max={10080}
              integer
              unit="min"
              value={idle}
              save={(v) =>
                onChange({ changeEvents: { ...settings, afterIdleMinutes: v } })
              }
            />
          )}
        </>
      )}
      {fibre ? (
        keys.length < 2 && (
          <p>Hinterlege zwei Fasertypen in den Rezepten der Anlage.</p>
        )
      ) : (
        <form
          className="sbi-row sbx-system"
          onSubmit={(e) => {
            e.preventDefault();
            const key = draft.trim();
            if (!key || keys.includes(key)) return;
            add([...added, key]);
            setDraft("");
          }}
        >
          <label className="sbi-control">
            <input
              aria-label="Harzsystem ergänzen"
              maxLength={60}
              placeholder="Harzsystem, z. B. H4"
              value={draft}
              onChange={(e) => setDraft(e.currentTarget.value)}
            />
          </label>
          <button
            type="submit"
            disabled={!draft.trim() || keys.includes(draft.trim())}
          >
            <Plus size={16} /> Ergänzen
          </button>
        </form>
      )}
      {!fibre && added.some((k) => !source.includes(k)) && (
        <p>Ein neues Harzsystem wird mit der ersten Zeitangabe gespeichert.</p>
      )}
    </div>
  );
}
