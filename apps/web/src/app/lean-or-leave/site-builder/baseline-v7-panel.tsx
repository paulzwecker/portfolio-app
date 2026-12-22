import { useMemo, useState } from "react";
import { ArrowRight, CalendarRange, ChartNoAxesCombined } from "lucide-react";
import {
  baselineV7Study,
  forecastLoad,
  forecastWeeks,
  referenceWeek,
} from "./baseline-v7";
import type { Site } from "./model";
import type { WeekStudy } from "./week-study";
import "./baseline-v7.css";

const format = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 })
  .format;
const percent = (value: number) => format(value) + " %";
const hours = (minutes: number) => format(minutes / 60) + " h";
const delta = (value: number) => (value > 0 ? "+" : "") + format(value);

const experiments = [
  { label: "Basis", options: {} },
  { label: "+1 Springer", options: { crewBonus: 1 } },
  { label: "+2 Springer", options: { crewBonus: 2 } },
  { label: "1 Fahrzeug", options: { vehicles: 1 } },
  {
    label: "24/7",
    options: { production24: true, logistics24: true, lab24: true },
  },
];

type Props = { site?: Site; onExplore?: (study: WeekStudy) => void };
function attempt<T>(calculate: () => T) {
  try {
    return { data: calculate() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Werksdaten prüfen." };
  }
}

function BaseWeek({
  study,
  onExplore,
}: {
  study: WeekStudy;
  onExplore?: Props["onExplore"];
}) {
  const [test, choose] = useState(0);
  const base = useMemo(() => attempt(() => referenceWeek(study)), [study]);
  const scenario = useMemo(
    () => ({
      ...study,
      options: { ...study.options, ...experiments[test].options },
    }),
    [study, test],
  );
  const trial = useMemo(
    () => (test === 0 ? base : attempt(() => referenceWeek(scenario))),
    [base, scenario, test],
  );
  const current = trial.data;
  if (!base.data)
    return (
      <p className="ww-alert" role="alert">
        {base.error}
      </p>
    );
  return (
    <section className="ww-card" aria-label="Basiswoche">
      <h3>
        <CalendarRange size={17} /> Referenzwoche
      </h3>
      <p>
        {base.data.orders} Aufträge · {base.data.lots} Lose · synthetischer
        Bedarf. Die Varianten nutzen dieselben Aufträge und Termine.
      </p>
      <div
        role="group"
        aria-label="Gegenprobe für die Woche"
        className="bv7-switch"
      >
        {experiments.map(({ label }, i) => (
          <button
            type="button"
            key={label}
            onClick={() => choose(i)}
            aria-pressed={test === i}
          >
            {label}
          </button>
        ))}
      </div>
      {!current ? (
        <div role="alert">{trial.error}</div>
      ) : (
        <>
          <dl className="bv7-stats" aria-live="polite">
            <div>
              <dt>OTIF · Freigabe</dt>
              <dd>{percent(current.otif)}</dd>
              <small>
                {current.onTime} von {current.orders} im Ziel
              </small>
            </div>
            <div>
              <dt>Gutfläche</dt>
              <dd>{format(current.area)} m²</dd>
              <small>Slit Tapes</small>
            </div>
            {current.lines
              .filter((line) => line.id === "F2" || line.id === "T2")
              .map((line) => (
                <div key={line.id}>
                  <dt>OEE-Schätzung · {line.id}</dt>
                  <dd>{percent(line.percent)}</dd>
                  <small>
                    {hours(line.ideal)} von {hours(line.planned)}
                  </small>
                </div>
              ))}
          </dl>
          {test > 0 && (
            <div className="bv7-impact" role="status">
              Gegenüber der Basis &nbsp;{" "}
              {delta(current.onTime - base.data.onTime)} Aufträge im Ziel ·{" "}
              {delta(current.area - base.data.area)} m²
            </div>
          )}
          <p>
            {scenario.options.vehicles === 1
              ? "Ein Fahrzeug"
              : "Zwei Fahrzeuge"}{" "}
            für Kühlkette und Versand ·{" "}
            {scenario.options.crewBonus > 0
              ? scenario.options.crewBonus + " Springer je Schicht"
              : "reguläre Besetzung"}{" "}
            ·{" "}
            {scenario.options.production24
              ? "alle Dienste durchgehend"
              : "Wochenendpause außer Mischern"}
            .
          </p>
          <div className="bv7-wait" role="status">
            <b>Warten auf Personal</b>
            <span>
              {test > 0 && "Basis " + format(base.data.staffWait) + " min → "}
              {format(current.staffWait)} min
            </span>
          </div>
          <p>
            Die Summe zählt jede wartende Tätigkeit einzeln. Proben binden
            Personal. Die Rüstzeiten folgen der Sollbesetzung.
          </p>
          {onExplore && (
            <button
              type="button"
              className="bv7-open"
              onClick={() => onExplore(scenario)}
            >
              Woche erkunden <ArrowRight size={15} />
            </button>
          )}
          <details>
            <summary>Wie entstehen OTIF und OEE?</summary>
            <p>
              Der Wochenlauf startet Montag um 06 Uhr ohne laufende Lose. Die
              Mischer fertigen volle Chargen, angestrebt sind vier Lose je
              Kampagne. Die Aufträge sind 96 Stunden nach Freigabe zur
              Produktion fällig, spätestens am Ende der Woche. OTIF zählt
              vollständige Aufträge innerhalb von ±10 % der Menge. Für Slit
              Tapes zählt die Freigabe, für Harz die Übergabe an den Versand.
              Die Ankunft beim Kunden bleibt offen.
            </p>
            <p>
              Jede freigegebene Rolle liefert Idealminuten aus Länge und
              Rezepttempo. Beide Filmseiten zählen auf der Filmline einzeln. Für
              die OEE-Schätzung teilen wir die Summe durch die geplante
              Öffnungszeit. Die Freigabe ersetzt hier den Qualitätsnachweis. Ein
              längeres Zeitfenster kann den Prozentwert auch bei gleicher
              Gutmenge senken.
            </p>
            <div className="ww-grid">
              <table>
                <thead>
                  <tr>
                    <th>Linie</th>
                    <th>Gutmeter</th>
                    <th>Idealzeit</th>
                    <th>OEE</th>
                  </tr>
                </thead>
                <tbody>
                  {current.lines.map((line) => (
                    <tr key={line.id}>
                      <th scope="row">{line.id}</th>
                      <td>{format(line.metres)}</td>
                      <td>{hours(line.ideal)}</td>
                      <td>{percent(line.percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function LoadPlan({ site }: { site: Site }) {
  const [moved, move] = useState(0);
  const { data: rows, error } = useMemo(
    () => attempt(() => forecastLoad(site, moved)),
    [site, moved],
  );
  const top = rows?.[0];
  const scale = Math.max(110, Math.ceil((top?.percent ?? 0) / 10) * 10);
  return (
    <section className="ww-card" aria-label="Kapazitätsplanung im Folgejahr">
      <h3>
        <ChartNoAxesCombined size={17} /> Buchungen im Folgejahr
      </h3>
      <p>
        Gleicher Produktmix wie in der Basis plus sechs H2-Lose und ein H3-Los
        pro Woche auf M2. Dieser Plan bleibt bei Versuchen zur Referenzwoche
        unverändert.
      </p>
      <label className="bv7-move">
        H2 von M2 auf M1 verlagern
        <select
          value={moved}
          onChange={(e) => move(Number(e.currentTarget.value))}
        >
          {Array.from({ length: 7 }, (_, i) => (
            <option value={i} key={i}>
              {i === 0
                ? "Keine Verlagerung"
                : i === 1
                  ? "1 Los pro Woche"
                  : i + " Lose pro Woche"}
            </option>
          ))}
        </select>
      </label>
      {!rows || !top ? (
        <div role="alert">{error}</div>
      ) : (
        <>
          <div role="status" className="bv7-impact" data-over={top.gap > 0}>
            <strong>
              {top.id} · {percent(top.percent)}
            </strong>
            <span>
              {hours(Math.abs(top.gap))} {top.gap > 0 ? "fehlen" : "frei"} in{" "}
              {forecastWeeks} Wochen
            </span>
          </div>
          <div className="bv7-load">
            <div className="bv7-row bv7-scale" aria-hidden="true">
              <span />
              <div>
                <span style={{ left: 10000 / scale + "%" }}>100 %</span>
              </div>
              <span>Bedarf</span>
            </div>
            {rows.map((r) => (
              <div className="bv7-row" key={r.id} data-over={r.gap > 0}>
                <b>{r.id}</b>
                <div className="bv7-track" aria-hidden="true">
                  <div style={{ width: (r.percent * 100) / scale + "%" }} />
                  <i style={{ left: 10000 / scale + "%" }} />
                </div>
                <span>{percent(r.percent)}</span>
              </div>
            ))}
          </div>
          <p>
            {top.id} braucht {hours(top.work)} für {format(top.cycles)}{" "}
            {top.id.startsWith("M") ? "Chargen" : "Läufe"} und{" "}
            {hours(top.setup)} für Wechsel. Verfügbar sind {hours(top.capacity)}
            .
          </p>
          <details>
            <summary>Kapazitätsrechnung und Grenzen</summary>
            <p>
              Der Plan wiederholt den Wochenbedarf einschließlich der Zusatzlose{" "}
              {forecastWeeks}-mal. Ein Wechsel zwischen zwei Wochen zählt mit.
              Innerhalb jeder Woche laufen die Lose je Harz zusammen. Für die
              Mischer stehen 168 Stunden pro Woche bereit, für die Linien 144.
              Über 100 % entsteht ein rechnerischer Fehlbedarf.
            </p>
            <p>
              Nur H2-A Carbon mit gleicher Auftragsmenge und freigegebenem Weg
              wechselt den Mischer. Filmline und Folgestufen bleiben gleich. Die
              Rechnung prüft den Stundenbedarf der Hauptanlagen. Wartezeiten,
              Personal, Dienste und Störungen können die ausführbare Menge
              weiter begrenzen.
            </p>
            <div className="ww-grid">
              <table>
                <thead>
                  <tr>
                    <th>Anlage</th>
                    <th>Rezept</th>
                    <th>Wechsel</th>
                    <th>Kapazität</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">{r.id}</th>
                      <td>{hours(r.work)}</td>
                      <td>{hours(r.setup)}</td>
                      <td>{hours(r.capacity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

export function BaselineV7({ site, onExplore }: Props) {
  const { data: study, error } = useMemo(
    () => attempt(() => baselineV7Study(site)),
    [site],
  );
  if (!study)
    return (
      <div role="alert" className="ww-alert">
        {error}
      </div>
    );
  return (
    <div className="bv7">
      <BaseWeek study={study} onExplore={onExplore} />
      <LoadPlan site={study.site} />
      <span className="bv7-context">
        Modellversuch mit Beispielaufträgen. Der Wochenkalender und die
        Kapazitätsrechnung sind von der Detailvorschau der Funktionsblöcke
        getrennt.
      </span>
    </div>
  );
}
