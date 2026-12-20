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
        <Settings2 size={15} /> Szenario
      </div>
      <h2>Werksetup</h2>
      <p>
        {locked
          ? "Für vergleichbare Ergebnisse läuft die Challenge mit festen Startwerten."
          : "Spielannahmen für die nächste Woche. Eine übernommene Konfiguration bleibt auf diesem Gerät gespeichert."}
      </p>
      <label className="field pick">
        Bereich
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
          ¹ Wartende Film- oder Mutterrollen je Produkt und Stufe. Die nächste
          Rolle kommt bei freiem Platz ins Kühlhaus. Die Outlife startet bei
          Batchende. Kühlung hält die Uhr an.
        </p>
      )}
      {product && !error && (
        <p className="notice">
          Je Film {num(product.plies * product.metres)} m · Harz oben / unten{" "}
          {num(kg(product, 0), 2)} / {num(kg(product, 1), 2)} kg ·{" "}
          {lanes(product)} Slit Tapes je Mutterrolle.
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
              Die laufende Woche wird durch eine neue Woche mit diesen Werten
              ersetzt.
            </p>
          )}
          <button
            className="go"
            disabled={!!error}
            onClick={() =>
              started && !confirm ? setConfirm(true) : apply(draft)
            }
          >
            {confirm ? "Übernehmen und neu starten" : "Werte übernehmen"}{" "}
            <ArrowRight />
          </button>
          <button
            className="cancel"
            onClick={() => {
              setDraft(base);
              setConfirm(false);
            }}
          >
            Standardwerte laden
          </button>
        </>
      )}
    </>
  );
}
