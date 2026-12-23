import { useState } from "react";
import { ArrowRight, Settings2 } from "lucide-react";
import {
  base,
  groups,
  kg,
  lanes,
  num,
  read,
  validate,
  write,
  type Config,
} from "../parameters";

export function Settings({
  initial,
  apply,
  started,
  locked,
}: {
  initial: Config;
  apply: (c: Config) => void;
  started: boolean;
  locked: boolean;
}) {
  const [draft, setDraft] = useState<Config>(initial);
  const [confirm, setConfirm] = useState(false);
  const [group, select] = useState(0);
  const error = validate(draft);
  const section = groups[group],
    product = draft.products[group - 1];
  function modify(path: string, value: number) {
    const next = structuredClone(draft);
    write(next, path, value);
    setDraft(next);
    setConfirm(false);
  }
  return (
    <>
      <div className="code">
        <Settings2 size={15} /> Scenario
      </div>
      <h2>Plant setup</h2>
      <p>
        {locked
          ? "Challenge uses fixed settings so you can compare scores."
          : "Set up your next week. Your settings are saved on this device when you apply them."}
      </p>
      <label className="field pick">
        Section
        <select
          value={group}
          onChange={(e) => {
            select(+e.target.value);
            setConfirm(false);
          }}
        >
          {groups.map((g, i) => (
            <option key={i} value={i}>
              {g.title}
            </option>
          ))}
        </select>
      </label>
      <p className="fine">{section.info}</p>
      <fieldset className="fields" disabled={locked}>
        {section.fields.map((x) => {
          const v = read(draft, x.path);
          return (
            <label className="field" key={x.path}>
              {x.label}
              {x.options ? (
                <select
                  value={v}
                  onChange={(e) => modify(x.path, +e.target.value)}
                >
                  {x.options.map((o, i) => (
                    <option key={o} value={i + x.min}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  inputMode={x.step < 1 ? "decimal" : "numeric"}
                  min={x.min}
                  max={x.max}
                  step={x.step}
                  value={Number.isFinite(v) ? v : ""}
                  onChange={(e) => modify(x.path, e.target.valueAsNumber)}
                />
              )}
            </label>
          );
        })}
      </fieldset>
      {group === 0 && (
        <p className="fine">
          ¹ Count waiting film or master rolls per product and stage. The next
          roll goes into the freezer if there’s space. The outlife clock starts
          when a batch finishes. Freezing pauses it.
        </p>
      )}
      {product && !error && (
        <p className="notice">
          Each film {num(product.plies * product.metres)} m · Resin on top /
          bottom {num(kg(product, 0), 2)} / {num(kg(product, 1), 2)} kg ·{" "}
          {lanes(product)} slit tapes per master roll.
        </p>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {!locked && (
        <>
          {confirm && (
            <p className="notice">
              This will replace your current week with a new one using these
              settings.
            </p>
          )}
          <button
            className="go"
            disabled={!!error}
            onClick={() =>
              started && !confirm ? setConfirm(true) : apply(draft)
            }
          >
            {confirm ? "Apply and restart" : "Apply settings"} <ArrowRight />
          </button>
          <button
            className="cancel"
            onClick={() => {
              setDraft(base);
              setConfirm(false);
            }}
          >
            Load defaults
          </button>
        </>
      )}
    </>
  );
}
