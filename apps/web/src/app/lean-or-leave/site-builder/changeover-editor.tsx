import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { changeoverRows, validChangeovers } from "./changeovers";
import { MatrixEditor, type MatrixProps } from "./changeover-matrix";
import type { Asset, Changeover, Site } from "./model";
import "./changeovers.css";

type Draft = {
  from: string;
  to: string;
  people: number;
  setup: string;
  cleaning: string;
  previous?: Changeover;
};

function parseMinutes(text: string) {
  return /^\d+([.,]\d+)?$/.test(text.trim())
    ? Number(text.trim().replace(",", "."))
    : NaN;
}

const format = new Intl.NumberFormat("de-DE", {
  maximumSignificantDigits: 12,
}).format;

export function ChangeoverEditor(props: MatrixProps) {
  return props.site.recipeVersion === 6 ? (
    <MatrixEditor key={props.asset.id} {...props} />
  ) : (
    <LegacyEditor
      {...props}
      onChange={(changeovers) => props.onChange({ changeovers })}
    />
  );
}

function LegacyEditor({
  asset,
  site,
  onChange,
}: {
  asset: Asset;
  site: Site;
  onChange: (rules: Changeover[]) => void;
}) {
  const rules = asset.changeovers ?? [];
  const [chosen, choose] = useState<number>();
  const [pending, setDraft] = useState<Draft>();
  // Undo can remove the rule being edited.
  const draft =
    pending?.previous && !rules.includes(pending.previous)
      ? undefined
      : pending;
  const systemsId = useId();
  const people = chosen ?? (asset.crew || 1);
  const crew = (
    <label className="sbi-field">
      Personen beim Wechsel
      <select
        aria-label="Personen beim Wechsel"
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
                ? " · " + count + (count === 1 ? " Eintrag" : " Einträge")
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
          onChange(updated);
          choose(next.people);
          setDraft(undefined);
        }}
      >
        <strong>{previous ? "Wechsel bearbeiten" : "Neuer Wechsel"}</strong>
        <datalist id={systemsId}>
          {[...systems].map((system) => (
            <option key={system} value={system} />
          ))}
        </datalist>
        <div className="sbi-pair">
          {field("from", "Harz von")}
          {field("to", "Harz nach")}
        </div>
        {crew}
        <div className="sbi-pair">
          {field("setup", "Rüsten (min)")}
          {field("cleaning", "Reinigen (min)")}
        </div>
        {valid ? (
          <strong aria-live="polite">
            Gesamt {format(next.setup + next.cleaning)} min
          </strong>
        ) : complete ? (
          <p role="alert">
            {validChangeovers([next])
              ? "Für diese Richtung und Personenzahl gibt es bereits einen Eintrag."
              : "Bitte Zeiten ab 0 Minuten eingeben."}
          </p>
        ) : (
          <p>Beide Zeiten eintragen. 0 bedeutet kein Zeitbedarf.</p>
        )}
        <div className="sbi-row">
          {previous && (
            <button
              type="button"
              className="sbi-danger"
              aria-label="Wechsel entfernen"
              onClick={() => {
                onChange(rules.filter((r) => r !== previous));
                setDraft(undefined);
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
          <button type="button" onClick={() => setDraft(undefined)}>
            Abbrechen
          </button>
          <button type="submit" className="sbi-add" disabled={!valid}>
            Übernehmen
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
            <span>Von → nach</span>
            <span>Rüsten</span>
            <span>Reinigen</span>
            <span>Σ min</span>
          </div>
          {changeoverRows(rules, people).map(({ from, to, rule }) => (
            <button
              type="button"
              className="sbx-row"
              key={JSON.stringify([from, to])}
              aria-label={
                from +
                " nach " +
                to +
                " · " +
                (rule
                  ? "Rüsten " +
                    format(rule.setup) +
                    " und Reinigen " +
                    format(rule.cleaning) +
                    " Minuten, gesamt " +
                    format(rule.setup + rule.cleaning) +
                    " min bearbeiten"
                  : "Zeiten ergänzen")
              }
              onClick={() =>
                setDraft({
                  from,
                  to,
                  people,
                  setup: rule ? String(rule.setup).replace(".", ",") : "",
                  cleaning: rule ? String(rule.cleaning).replace(".", ",") : "",
                  previous: rule,
                })
              }
            >
              <span>
                {from} → {to}
              </span>
              <span>{rule ? format(rule.setup) : "—"}</span>
              <span>{rule ? format(rule.cleaning) : "—"}</span>
              <b>{rule ? format(rule.setup + rule.cleaning) : "—"}</b>
            </button>
          ))}
          <p>
            Zeiten in Minuten. Eine Zeile auswählen, um Zeiten zu ändern oder
            fehlende Werte (—) zu ergänzen.
          </p>
        </div>
      ) : (
        <p>
          Lege Rüst- und Reinigungszeiten je Harzwechsel und Personenzahl fest.
          Auch gleiches Harz ist möglich.
        </p>
      )}
      <button
        type="button"
        className="sbi-add"
        onClick={() =>
          setDraft({ from: "", to: "", people, setup: "", cleaning: "" })
        }
      >
        <Plus size={16} /> Wechsel hinzufügen
      </button>
    </div>
  );
}
