import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { changeoverRows, validChangeovers } from "./changeovers";
import { MatrixEditor, type MatrixProps } from "./changeover-matrix";
import type { Changeover, Uncertainty } from "./model";
import { cellField, setDistribution } from "./distribution-keys";
import { SourceDistribution } from "./source-distribution";
import "./changeovers.css";

type Draft = {
  from: string;
  to: string;
  people: number;
  setup: string;
  cleaning: string;
  previous?: Changeover;
  distributions?: Uncertainty;
};

function parseMinutes(text: string) {
  return /^\d+([.,]\d+)?$/.test(text.trim())
    ? Number(text.trim().replace(",", "."))
    : NaN;
}

const format = new Intl.NumberFormat("en-GB", {
  maximumSignificantDigits: 12,
}).format;

export function ChangeoverEditor(props: MatrixProps) {
  return props.site.recipeVersion === 6 ? (
    <MatrixEditor key={props.asset.id} {...props} />
  ) : (
    <LegacyEditor {...props} />
  );
}

function LegacyEditor({ asset, site, onChange, initialCell }: MatrixProps) {
  const rules = asset.changeovers ?? [];
  const [chosen, choose] = useState(initialCell?.people);
  function draftFor(
    from: string,
    to: string,
    people: number,
    rule?: Changeover,
  ): Draft {
    return {
      from,
      to,
      people,
      setup: rule ? String(rule.setup) : "",
      cleaning: rule ? String(rule.cleaning) : "",
      previous: rule,
      distributions: Object.fromEntries(
        (["setup", "cleaning"] as const).flatMap((activity) => {
          const d = asset.uncertainty?.[cellField(activity, from, to, people)];
          return d ? [[activity, d]] : [];
        }),
      ),
    };
  }
  const [pending, setDraft] = useState<Draft | undefined>(() => {
    if (!initialCell) return;
    const { from, to, people } = initialCell;
    const rule = rules.find(
      (r) => r.from === from && r.to === to && r.people === people,
    );
    if (rule) return draftFor(from, to, people, rule);
  });
  // Undo can remove the rule being edited.
  const draft =
    pending?.previous && !rules.includes(pending.previous)
      ? undefined
      : pending;
  const systemsId = useId();
  const people = chosen ?? (asset.crew || 1);
  const crew = (
    <label className="sbi-field">
      Changeover crew
      <select
        aria-label="Changeover crew"
        value={draft?.people ?? people}
        onChange={(event) => {
          const n = Number(event.currentTarget.value);
          if (draft) setDraft({ ...draft, people: n });
          else choose(n);
        }}
      >
        {Array.from({ length: 30 }, (_, i) => {
          const n = i + 1;
          const count = rules.filter((rule) => rule.people === n).length;
          return (
            <option key={n} value={n}>
              {n}
              {!draft && count
                ? " · " + count + (count === 1 ? " entry" : " entries")
                : ""}
            </option>
          );
        })}
      </select>
    </label>
  );

  if (draft) {
    const systems = new Set(
      site.assets.flatMap(
        (a) => a.changeovers?.flatMap((r) => [r.from, r.to]) ?? [],
      ),
    );
    const { previous } = draft;
    const next = {
      from: draft.from.trim(),
      to: draft.to.trim(),
      people: draft.people,
      setup: parseMinutes(draft.setup),
      cleaning: parseMinutes(draft.cleaning),
    };
    const updated = previous
      ? rules.map((r) => (r === previous ? next : r))
      : [...rules, next];
    const valid = validChangeovers(updated);
    const complete = next.from && next.to && draft.setup && draft.cleaning;
    function saveRules(changeovers: Changeover[], includeDraft: boolean) {
      let uncertainty = asset.uncertainty;
      for (const activity of ["setup", "cleaning"] as const) {
        if (previous)
          uncertainty = setDistribution(
            uncertainty,
            cellField(activity, previous.from, previous.to, previous.people),
          );
        if (includeDraft && draft?.distributions?.[activity])
          uncertainty = setDistribution(
            uncertainty,
            cellField(activity, next.from, next.to, next.people),
            draft.distributions[activity],
          );
      }
      onChange({ changeovers, uncertainty });
    }
    const field = (
      key: "from" | "to" | "setup" | "cleaning",
      label: string,
    ) => {
      const time = key === "setup" || key === "cleaning";
      return (
        <label className="sbi-field">
          {label}
          <span className="sbi-control">
            <input
              required
              value={draft[key]}
              inputMode={time ? "decimal" : "text"}
              aria-invalid={time && !!draft[key] && !Number.isFinite(next[key])}
              list={time ? undefined : systemsId}
              onChange={(event) =>
                setDraft({ ...draft, [key]: event.currentTarget.value })
              }
            />
          </span>
        </label>
      );
    };
    return (
      <form
        className="sbi-card sbx-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          saveRules(updated, true);
          choose(next.people);
          setDraft(undefined);
        }}
      >
        <strong>{previous ? "Edit changeover" : "New changeover"}</strong>
        <datalist id={systemsId}>
          {[...systems].map((system) => (
            <option key={system} value={system} />
          ))}
        </datalist>
        <div className="sbi-pair">
          {field("from", "From resin")}
          {field("to", "To resin")}
        </div>
        {crew}
        <div className="sbi-pair">
          {(["setup", "cleaning"] as const).map((activity) => (
            <div key={activity}>
              {field(
                activity,
                activity === "setup" ? "Setup (min)" : "Cleaning (min)",
              )}
              {Number.isFinite(next[activity]) && (
                <SourceDistribution
                  rate="Per change"
                  label={activity === "setup" ? "Setup" : "Cleaning"}
                  field={activity}
                  nominal={next[activity]}
                  compact={false}
                  settings={draft.distributions}
                  save={(distributions) =>
                    setDraft({ ...draft, distributions })
                  }
                />
              )}
            </div>
          ))}
        </div>
        {valid ? (
          <strong aria-live="polite">
            Total {format(next.setup + next.cleaning)} min
          </strong>
        ) : complete ? (
          <p role="alert">
            {validChangeovers([next])
              ? "An entry already exists for this direction and crew size."
              : "Times must be zero or more."}
          </p>
        ) : (
          <p>Enter both times. Use 0 if no time is needed.</p>
        )}
        <div className="sbi-row">
          {previous && (
            <button
              type="button"
              className="sbi-danger"
              aria-label="Remove changeover"
              onClick={() => {
                saveRules(
                  rules.filter((r) => r !== previous),
                  false,
                );
                setDraft(undefined);
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
          <button type="button" onClick={() => setDraft(undefined)}>
            Cancel
          </button>
          <button type="submit" className="sbi-add" disabled={!valid}>
            Apply
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="sbx-matrix">
      {crew}
      {rules.length > 0 ? (
        <div>
          <div className="sbx-row">
            <span>From → to</span>
            <span>Setup</span>
            <span>Cleaning</span>
            <span>Σ min</span>
          </div>
          {changeoverRows(rules, people).map(({ from, to, rule }) => (
            <button
              type="button"
              className="sbx-row"
              key={JSON.stringify([from, to])}
              aria-label={
                from +
                " to " +
                to +
                " · " +
                (rule
                  ? "Setup " +
                    format(rule.setup) +
                    " and cleaning " +
                    format(rule.cleaning) +
                    " minutes in total " +
                    format(rule.setup + rule.cleaning) +
                    " min · Edit"
                  : "Add times")
              }
              onClick={() => setDraft(draftFor(from, to, people, rule))}
            >
              <span>
                {from} → {to}
              </span>
              <span>{rule ? format(rule.setup) : "—"}</span>
              <span>{rule ? format(rule.cleaning) : "—"}</span>
              <b>{rule ? format(rule.setup + rule.cleaning) : "—"}</b>
            </button>
          ))}
          <p>Select a row to edit times in minutes or fill gaps (—).</p>
        </div>
      ) : (
        <p>
          Set setup and cleaning times for each resin transition and crew size.
          Include changes between lots of the same resin.
        </p>
      )}
      <button
        type="button"
        className="sbi-add"
        onClick={() =>
          setDraft({ from: "", to: "", people, setup: "", cleaning: "" })
        }
      >
        <Plus size={16} /> Add changeover
      </button>
    </div>
  );
}
