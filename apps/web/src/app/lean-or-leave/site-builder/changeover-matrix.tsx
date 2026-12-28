import { FieldPreview } from "./assistant-preview";
import { targetId } from "./assistant-model";
import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import {
  resinCleaningCrews,
  axes,
  readCell,
  rollEvents,
  writeCell,
  type Activity,
  type RollEvent,
} from "./changeovers";
import { Field } from "./fields";
import type { Asset, Site } from "./model";
import { cellField, setDistribution } from "./distribution-keys";
import { SourceDistribution } from "./source-distribution";
import type { Variable } from "./distribution-catalog";

export type MatrixProps = {
  initialCleaning?: boolean;
  initialCell?: Variable["cell"];
  asset: Asset;
  site: Site;
  onChange: (
    patch: Pick<Asset, "changeovers" | "changeEvents" | "uncertainty">,
  ) => void;
};

const views = {
  setup: "Setup",
  cleaning: "Cleaning",
  batch: "Lot change",
  resin: "Resin change",
  light: "Interim cleaning",
  deep: "Deep cleaning",
  film: "Film change",
  paper: "Paper change",
  fibre: "Fibre change",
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
    "The diagonal shows lot changes with the same resin. Other cells show resin changes.",
  cleaning:
    "Use interim cleaning for the same resin. Deep cleaning replaces it when the resin changes.",
  batch:
    "Setup for a new lot of the same resin. Edit the diagonal of the setup matrix here.",
  resin:
    "Setup for a new resin system. Deep cleaning time is added separately.",
  light:
    "Cleaning between lots of the same resin. A stop may also trigger cleaning mid-lot.",
  deep: "Cleaning on a resin change replaces interim cleaning.",
  film: "Between film rolls, even within a lot.",
  paper:
    "When starting a fresh paper roll. The weekly model groups these minutes at the start of the film order.",
  fibre:
    "When fibre changes between tape orders. The recipe specifies fibres in kg.",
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
  const current = value === undefined ? "" : String(value);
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
      {invalid && <span role="alert">0 to 999999.99 min</span>}
    </>
  );
}

export function MatrixEditor({
  asset,
  site,
  onChange,
  initialCell,
  initialCleaning,
}: MatrixProps) {
  const [view, chooseView] = useState<View>(
    initialCell?.activity ?? (initialCleaning ? "deep" : "setup"),
  );
  const [crew, chooseCrew] = useState(
    initialCell?.people ??
      (initialCleaning ? asset.changeEvents?.resinCleaningCrew : undefined),
  );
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
        a.localeCompare(b, "en", { numeric: true }),
      );
  // Bound the editable grid even for a sparse, imported matrix with many axes.
  const offset = (key?: string) =>
    key ? Math.max(0, Math.floor(keys.indexOf(key) / 12) * 12) : 0;
  const [rowPage, setRowPage] = useState(() => offset(initialCell?.from));
  const [columnPage, setColumnPage] = useState(() => offset(initialCell?.to));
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
        ) {
          next = { ...next, ...writeCell(next, activity, direction, value) };
          const profile =
            asset.uncertainty?.[cellField(activity, from, to, asset.crew)];
          if (profile)
            next.uncertainty = setDistribution(
              next.uncertainty,
              cellField(activity, from, to, people),
              {
                ...profile,
                origin: "assumption",
                note: "Copied from the " + asset.crew + "-person crew.",
              },
            );
        }
      }
    if (next !== asset)
      onChange({
        changeovers: next.changeovers,
        changeEvents: next.changeEvents,
        uncertainty: next.uncertainty,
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
  const cleaning = settings.resinCleaningCrew;
  const crews = asset.kind === "mixer" ? resinCleaningCrews(asset) : [];
  const missing = cleaning !== undefined && !crews.includes(cleaning);
  return (
    <div className="sbx-matrix">
      <div className="sbi-pair">
        <label className="sbi-field">
          Change type
          <select
            aria-label="Change type"
            value={view}
            onChange={(e) => {
              chooseView(e.currentTarget.value as View);
              setRowPage(0);
              setColumnPage(0);
            }}
          >
            <option value="setup">Setup</option>
            <option value="cleaning">Cleaning</option>
            <optgroup label="Matrix sections">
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
          people
          <select
            aria-label="Changeover crew"
            value={people}
            onChange={(e) => chooseCrew(Number(e.currentTarget.value))}
          >
            {Array.from({ length: 30 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
                {i + 1 === asset.crew ? " · planned" : ""}
                {cleaning && cleaning !== asset.crew && cleaning === i + 1
                  ? " · resin cleaning"
                  : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {asset.kind === "mixer" && (
        <div>
          <label className="sbi-field">
            Crew for cleaning between resin systems
            <select
              aria-label="Resin change cleaning crew"
              value={cleaning ?? ""}
              onChange={(e) => {
                const value = Number(e.currentTarget.value) || undefined;
                onChange({
                  changeEvents: { ...settings, resinCleaningCrew: value },
                });
                chooseCrew(value);
                chooseView("deep");
              }}
            >
              <option value="">Follow machine crew · {asset.crew}</option>
              {missing && (
                <option disabled value={cleaning}>
                  {cleaning} · Missing times
                </option>
              )}
              {crews.map((n) => (
                <option key={n} value={n}>
                  {n} · Dedicated crew size
                </option>
              ))}
            </select>
          </label>
          <FieldPreview id={targetId("resinCleaningCrew", asset.id)} />
          <p>
            Choose a crew size with cleaning times for every resin change. Setup
            and same-resin cleaning follow the machine crew.
          </p>
        </div>
      )}
      <p>
        {view === "film" && asset.kind === "tape"
          ? "When replacing the top and bottom film pair before the next tape order."
          : help[view]}
      </p>
      {keys.length > 12 && (
        <div className="sbi-pair">
          <label className="sbi-field">
            Rows
            <select
              value={rowPage < keys.length ? rowPage : 0}
              onChange={(e) => setRowPage(Number(e.currentTarget.value))}
            >
              {ranges}
            </select>
          </label>
          <label className="sbi-field">
            Columns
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
          <table className="sbx-grid" aria-label={views[view] + " in minutes"}>
            <thead>
              <tr>
                <th scope="col">
                  From ↓<br />
                  To →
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
                  {columns.map((to) => {
                    const minutes = timeFor(from, to, people);
                    return (
                      <td key={to} data-same={from === to}>
                        {applies(view, from === to) ? (
                          <div className="sbx-time">
                            <MinuteInput
                              key={JSON.stringify([view, people])}
                              label={
                                views[view] +
                                " · " +
                                name(from) +
                                " to " +
                                name(to) +
                                " in minutes"
                              }
                              value={minutes}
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
                            {minutes !== undefined && (
                              <SourceDistribution
                                rate="Per change"
                                label={
                                  views[view] +
                                  " · " +
                                  name(from) +
                                  " to " +
                                  name(to) +
                                  " · " +
                                  people +
                                  " people"
                                }
                                field={cellField(activity, from, to, people)}
                                nominal={minutes}
                                settings={asset.uncertainty}
                                save={(uncertainty) =>
                                  onChange({ uncertainty })
                                }
                              />
                            )}
                          </div>
                        ) : (
                          <span aria-label="not applicable">·</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {keys.length > 0 && (
        <p>
          Minutes per change · Empty cells (–) still need values. Use 0 for no
          time. Select the curve beside a time to set its distribution.{" "}
          {!event && "These minutes are in addition to the recipe phases."}
        </p>
      )}
      {(people !== asset.crew ||
        (cleaning !== undefined && cleaning !== asset.crew)) && (
        <p>
          The production week uses the scheduled crew for this machine (
          {asset.crew}).{" "}
          {cleaning !== undefined && cleaning !== asset.crew && (
            <>Cleaning after a resin change uses {cleaning} people. </>
          )}
          Here you edit times for {people}.
        </p>
      )}
      {canCopy && (
        <>
          <button className="sbi-add" type="button" onClick={copy}>
            <Copy size={15} /> Copy missing times from {asset.crew} people
            {keys.length > 12 && " (section)"}
          </button>
          {asset.uncertainty && (
            <p>Copied distributions start as assumptions for the new crew.</p>
          )}
        </>
      )}
      {event && (
        <label className="sbi-field">
          Time in production week
          <select
            aria-label="Time in production week"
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
            <option value="included">Included in recipe</option>
            <option value="extra">Added to changeover</option>
            <option value="parallel">Parallel to lot change</option>
          </select>
        </label>
      )}
      {event && settings.mode?.[event] === "parallel" && (
        <p>
          Downtime is the longer of the longest parallel task and the total
          setup and cleaning time. Other tasks follow.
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
            Also clean after a stop between operations
          </label>
          {idle !== undefined && (
            <Field
              label="Minimum stop"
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
        keys.length < 2 && <p>Add two fibre types to the equipment recipes.</p>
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
              aria-label="Add resin system"
              maxLength={60}
              placeholder="Resin system, e.g. H4"
              value={draft}
              onChange={(e) => setDraft(e.currentTarget.value)}
            />
          </label>
          <button
            type="submit"
            disabled={!draft.trim() || keys.includes(draft.trim())}
          >
            <Plus size={16} /> Add
          </button>
        </form>
      )}
      {!fibre && added.some((k) => !source.includes(k)) && (
        <p>The first time entry saves the new resin system.</p>
      )}
    </div>
  );
}
