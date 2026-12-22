import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ChartNoAxesCombined, LoaderCircle, Pin } from "lucide-react";
import { standardWeek } from "./week-defaults";
import { DEFAULT_SEED } from "./commitment";
import {
  compareHorizon,
  type HorizonInput,
  type HorizonResult,
  type YearMessage,
} from "./horizon";
import type { WeekStudy } from "./week-study";
import "./horizon.css";

type Reference = { source: string; study: WeekStudy };
const Context = createContext<{
  reference?: Reference;
  keep: (v?: Reference) => void;
} | null>(null);

// The provider lives above the editor tabs but is remounted for a different
// project. The snapshot never enters local storage, exports or cloud drafts.
export function HorizonSession({ children }: { children: ReactNode }) {
  const [reference, keep] = useState<Reference>();
  return (
    <Context.Provider value={{ reference, keep }}>{children}</Context.Provider>
  );
}

const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 })
  .format;
const value = (n: number | undefined, unit: string) =>
  n === undefined ? "–" : number(n) + (unit ? " " + unit : "");
function delta(a: number | undefined, b: number | undefined, unit: string) {
  if (a === undefined || b === undefined) return "–";
  const d = Math.round((b - a) * 10) / 10;
  return (d > 0 ? "+" : "") + value(d, unit === "%" ? "Pkt." : unit);
}

function OutputTrend({ a, b, weeks }: HorizonResult) {
  const [position, setPosition] = useState(0);
  const weekly = weeks > 1;
  const scale = Math.max(1, ...a.buckets, ...b.buckets);
  const label = weekly
    ? "Woche " + (position + 1)
    : ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][position];
  const points = (values: number[]) =>
    values
      .map((v, i) =>
        [(100 * i) / (values.length - 1), 100 - (100 * v) / scale].join(","),
      )
      .join(" ");
  const x = (100 * position) / (a.buckets.length - 1);
  return (
    <div className="wh-trend">
      <div className="wh-hint">
        <strong>{label}</strong>
        <span>Basis {value(a.buckets[position], "m²")}</span>
        <span>Variante {value(b.buckets[position], "m²")}</span>
      </div>
      <div className="wh-chart">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={points(a.buckets)}
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={points(b.buckets)}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={x}
            x2={x}
            y1="0"
            y2="100"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <input
          type="range"
          min={0}
          max={a.buckets.length - 1}
          value={position}
          aria-label={weekly ? "Freigaben je Woche" : "Freigaben je Tag"}
          aria-valuetext={
            label +
            " · Basis " +
            number(a.buckets[position]) +
            " m² · Variante " +
            number(b.buckets[position]) +
            " m²"
          }
          onChange={(e) => setPosition(Number(e.currentTarget.value))}
        />
      </div>
      <div className="wh-scale">
        <span>{weekly ? "Woche 1" : "Montag"}</span>
        <span>{weekly ? "Woche 52" : "Sonntag"}</span>
      </div>
    </div>
  );
}

function Results({ result }: { result: HorizonResult }) {
  const { a, b, weeks } = result;
  const issues = [...new Set([...a.issues, ...b.issues])];
  const [disposition, select] = useState<"kept" | "scrap">("scrap");
  const left = new Map(a.remainders.map((r) => [r.key, r]));
  const right = new Map(b.remainders.map((r) => [r.key, r]));
  const remainders = new Map([...left, ...right]);
  type Column = number | undefined;
  const row = (name: string, x: Column, y: Column, unit = "", key = name) => (
    <tr key={key}>
      <th scope="row">{name}</th>
      <td>{value(x, unit)}</td>
      <td>{value(y, unit)}</td>
      <td>{delta(x, y, unit)}</td>
    </tr>
  );
  const headers = (
    <thead>
      <tr>
        <th scope="col">Kennzahl</th>
        <th scope="col">Basis</th>
        <th scope="col">Variante</th>
        <th scope="col">Differenz</th>
      </tr>
    </thead>
  );
  return (
    <div
      role="region"
      aria-label={weeks === 52 ? "Jahresergebnis" : "Wochenvergleich"}
    >
      <div className="wh-summary">
        <strong>{delta(a.area, b.area, "m²")}</strong> freigegebene Slit Tapes
        in {weeks === 52 ? "52 Wochen" : "einer Woche"}
      </div>
      {issues.length > 0 && (
        <p className="ww-alert">{issues.slice(0, 2).join(" ")}</p>
      )}
      <div className="ww-grid">
        <table>
          {headers}
          <tbody>
            {row("Gutfläche", a.area, b.area, "m²")}
            {row("Direktverkauf", a.sale, b.sale, "kg")}
            {row("OTIF", a.otif, b.otif, "%")}
            {row("OEE · Slitter", a.oee, b.oee, "%")}
          </tbody>
        </table>
      </div>
      <p>
        {number(a.orders)} Aufträge · {number(a.deliveries)} in der Basis und{" "}
        {number(b.deliveries)} in der Variante vollständig und termingerecht.
      </p>
      <OutputTrend key={weeks} {...result} />
      <details>
        <summary>Papierwechsel und Materialreste</summary>
        <p>
          Die Mindestmenge je Material entscheidet, ob ein Rest verwertbar ist.
          Verwertbare Reste sind noch keinem Folgeauftrag zugeteilt.
        </p>
        <div className="wh-heading">
          <div role="group" aria-label="Materialreste">
            <button
              aria-pressed={disposition === "scrap"}
              onClick={() => select("scrap")}
            >
              Entsorgt
            </button>
            <button
              aria-pressed={disposition === "kept"}
              onClick={() => select("kept")}
            >
              Verwertbar
            </button>
          </div>
        </div>
        <div className="ww-grid">
          <table>
            {headers}
            <tbody>
              {row("Papierwechsel", a.paperChanges, b.paperChanges)}
              {[...remainders.values()].map(({ key, name, unit }) =>
                row(
                  name,
                  left.get(key)?.[disposition] ?? 0,
                  right.get(key)?.[disposition] ?? 0,
                  unit,
                  key,
                ),
              )}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>OEE, offene Lose und Berechnung</summary>
        <div className="ww-grid">
          <table>
            {headers}
            <tbody>
              {row("Verfügbarkeit", a.availability, b.availability, "%")}
              {row("Leistung", a.performance, b.performance, "%")}
              {row("Freigabeanteil", a.quality, b.quality, "%")}
              {row(
                "OEE bei Freigabe aller offenen Rollen",
                a.upper,
                b.upper,
                "%",
              )}
              {row("Wechselzeiten im Werk", a.setupHours, b.setupHours, "h")}
              {row("Offene Lose", a.open, b.open)}
              {row("Blockierte Lose", a.blocked, b.blocked)}
              {row("Outtime überschritten", a.loss, b.loss)}
              {(a.rework !== undefined || b.rework !== undefined) &&
                row("Nacharbeiten erledigt", a.rework, b.rework)}
            </tbody>
          </table>
        </div>
        <p>
          Die OEE ist eine Schätzung für alle Slitter. Sie multipliziert
          Verfügbarkeit, Leistung und Freigabeanteil. Die Verfügbarkeit setzt
          die Rezeptlaufzeit einschließlich regulärer Phasen ins Verhältnis zu
          den geplanten Schichtminuten. Die Leistung vergleicht die geschnittene
          Bahnlänge beim Nenntempo der Anlage mit dieser Laufzeit.
        </p>
        <p>
          Die Freigabe ersetzt hier den Qualitätsnachweis. Wir gewichten jede
          Rolle mit ihren Minuten beim Nenntempo. Noch ungeprüfte Rollen zählen
          erst nach Freigabe zur Gutmenge. Die obere Grenze zeigt das Potenzial
          offener Freigaben. Fehlende oder widersprüchliche Bezugswerte
          erscheinen als Strich.
        </p>
        <p>
          OTIF zählt Aufträge, die bis zum Termin vollständig und innerhalb der
          vereinbarten Mengentoleranz fertig sind. Bei Slit Tapes gilt die
          Freigabe als Lieferzeitpunkt, beim Direktverkauf die Übergabe. Ohne
          Zielmenge zählt der vollständige Auftrag.
        </p>
      </details>
    </div>
  );
}

function Year({ input }: { input: HorizonInput }) {
  const [reply, receive] = useState<{
    input: HorizonInput;
    data: YearMessage;
  }>();
  const message = reply?.input === input ? reply.data : undefined;
  useEffect(() => {
    let worker: Worker | undefined;
    let active = true;
    function error() {
      if (active)
        receive({
          input,
          data: {
            error:
              "Die Jahresrechnung konnte nicht gestartet werden. Wechsle zur Woche und starte das Jahr erneut.",
          },
        });
      worker?.terminate();
    }
    try {
      worker = new Worker(new URL("./horizon.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }: MessageEvent<YearMessage>) => {
        if (active) receive({ input, data });
        if (!("comparing" in data)) worker?.terminate();
      };
      worker.onerror = error;
      worker.onmessageerror = error;
      worker.postMessage(input);
    } catch {
      queueMicrotask(error);
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [input]);
  if (message && "result" in message)
    return <Results result={message.result} />;
  if (message && "error" in message) return <p role="alert">{message.error}</p>;
  return (
    <div role="status" className="wh-running">
      <LoaderCircle size={16} /> {message ? "Variante" : "Basis"} läuft · 52
      Wochen
    </div>
  );
}

function Week({ input }: { input: HorizonInput }) {
  const result = useMemo(() => compareHorizon(input, 1), [input]);
  return <Results result={result} />;
}

export function HorizonComparison({
  site,
  plan,
  options,
  source = "site",
}: WeekStudy & { source?: string }) {
  const session = useContext(Context);
  const pinned =
    session?.reference?.source === source ? session.reference.study : undefined;
  const [year, change] = useState(false);
  const input = useMemo(
    () => ({
      baseline: pinned ?? { site, plan, options: standardWeek() },
      variant: { site, plan, options },
    }),
    [site, plan, options, pinned],
  );
  return (
    <section
      className="ww-card wh-comparison"
      aria-label="Zeitraum vergleichen"
    >
      <div className="wh-heading">
        <h3>
          <ChartNoAxesCombined size={17} /> Wirkung der Änderung
        </h3>
        <div role="group" aria-label="Simulationszeitraum">
          <button aria-pressed={!year} onClick={() => change(false)}>
            Woche
          </button>
          <button aria-pressed={year} onClick={() => change(true)}>
            Jahr · 52 Wochen
          </button>
        </div>
      </div>
      <p>
        {pinned
          ? "Beide Läufe verwenden die Aufträge und Termine der gemerkten Basis. Die Variante übernimmt die aktuellen Werkseinstellungen und Kampagnen."
          : "Die Basis verwendet Schichtmodell A und die aktuelle Werkskarte. Die Variante entspricht deinem gewählten Versuch."}
      </p>
      {session && (
        <div className="wh-tools">
          <button
            onClick={() =>
              session.keep({ source, study: structuredClone(input.variant) })
            }
          >
            <Pin size={14} />
            {pinned ? "Basis aktualisieren" : "Als Basis merken"}
          </button>
          {pinned && (
            <button onClick={() => session.keep()}>Zur Basis A</button>
          )}
          <span>Gilt in diesem Tab bis zum Projektwechsel oder Neuladen.</span>
        </div>
      )}
      {year && (
        <p>
          Woche 1 bleibt unverändert. Die folgenden 51 Wochen verwenden
          denselben Auftragsbestand für beide Läufe. Lose und Wartezeiten laufen
          über die Wochengrenzen weiter. Start ohne laufende Lose · 364 Tage ·
          Startwert {input.baseline.plan.seed ?? DEFAULT_SEED}.
        </p>
      )}
      {year ? <Year input={input} /> : <Week input={input} />}
    </section>
  );
}
