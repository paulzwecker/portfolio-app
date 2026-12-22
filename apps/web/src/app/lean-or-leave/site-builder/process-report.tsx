import { useState, useMemo } from "react";
import {
  ArrowUpRight,
  Users,
  Clock3,
  Route,
  TriangleAlert,
} from "lucide-react";
import {
  simulateProcess,
  type ProcessOptions,
  type ProcessResult,
  type ProcessStatus,
} from "./process-v7";
import type { Workflow } from "./werk-process";
import type { Scenario } from "./project-model";
import { trialTimings } from "./process-week";
import { simulateWeek } from "./week-engine";
import type { Site } from "./model";

export function elapsed(n: number) {
  return n >= 60
    ? Math.floor(n / 60) + " h " + (n % 60 ? (n % 60) + " min" : "")
    : n + " min";
}
const states: Record<ProcessStatus, string> = {
  idle: "Inaktiv",
  ready: "Bereit",
  waiting: "Wartet",
  active: "In Arbeit",
  done: "Erledigt",
  blocked: "Blockiert",
  skipped: "Entfällt",
};
type Props = {
  study?: Scenario;
  model: Workflow;
  site: Site;
  result: ProcessResult;
  options: ProcessOptions;
  inspect: (id: string) => void;
  onLimit: (n: number) => void;
};

export function ProcessReport({
  model,
  study,
  site,
  result,
  options,
  inspect,
  onLimit,
}: Props) {
  const [filter, show] = useState("Alle");
  const [selected, select] = useState<string>();
  const { graph } = model;
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const current = options.crewLimit ?? 4;
  const trials = useMemo(
    () =>
      Array.from(
        new Set([
          Math.max(1, current - 1),
          current,
          Math.min(30, current + 1),
          Math.min(30, current + 2),
        ]),
      ).map((n) => ({
        n,
        trial:
          n === current
            ? result
            : simulateProcess(site, graph, { ...options, crewLimit: n }),
      })),
    [graph, site, options, current, result],
  );
  const relief = useMemo(
    () => simulateProcess(site, graph, { ...options, extraPeople: 1 }),
    [graph, site, options],
  );
  const ordered = [...result.steps].sort(
    (a, b) => (a.ready ?? Infinity) - (b.ready ?? Infinity),
  );
  const waits = ordered
    .filter(
      (x) => x.wait > 0 || (x.state === "blocked" && x.ready !== undefined),
    )
    .sort((a, b) => b.wait - a.wait);
  const target = waits[0];
  const rows =
    filter === "Wartezeiten"
      ? waits
      : filter === "Zeitbestimmend"
        ? ordered.filter((x) => result.criticalPath.includes(x.blockId))
        : filter === "Entscheidungen"
          ? ordered.filter((x) => x.outcome)
          : ordered;
  const choice =
    rows.find((x) => x.blockId === selected) ??
    rows.find((x) => x.blockId === target?.blockId) ??
    rows[0];
  const history = choice
    ? result.events.filter((x) => x.blockId === choice.blockId)
    : [];
  const span = Math.max(1, result.duration);
  const gain =
    result.complete && relief.complete
      ? result.duration - relief.duration
      : null;
  return (
    <section
      className="ps-report"
      aria-label="Engpassanalyse des Prozessmodells"
    >
      {!!result.issues.length && (
        <div className="ps-alert" role="alert">
          <TriangleAlert size={18} />
          {result.issues.slice(0, 4).join(" · ")}
        </div>
      )}
      <div className="ps-split">
        <section className="ps-panel">
          <h3>
            <Users size={17} />
            Welche Besetzung hilft?
          </h3>
          <p>
            Maximal gleichzeitig eingesetzte Personen aus der gewählten Schicht
          </p>
          <div className="ps-trials">
            {trials.map(({ n, trial }) => (
              <button
                key={n}
                aria-pressed={n === current}
                onClick={() => onLimit(n)}
              >
                <span>{n} Pers.</span>
                <span className="ps-meter">
                  <i
                    style={{
                      width: trial.complete
                        ? (100 * trial.duration) /
                            Math.max(
                              1,
                              ...trials.map((x) => x.trial.duration),
                            ) +
                          "%"
                        : "0%",
                    }}
                  />
                </span>
                <b>{trial.complete ? elapsed(trial.duration) : "Blockiert"}</b>
              </button>
            ))}
          </div>
          <p>
            <b>Eine zusätzliche, überall qualifizierte Person</b> ·{" "}
            {gain === null
              ? relief.complete
                ? "Ablauf jetzt möglich"
                : "Ablauf weiter blockiert"
              : gain === 0
                ? "Kein Zeitgewinn"
                : elapsed(Math.abs(gain)) +
                  (gain > 0 ? " schneller" : " länger")}
          </p>
        </section>
        <section className="ps-panel">
          <h3>
            <Clock3 size={17} />
            Ablauf und Wartezeiten
          </h3>
          <div className="ps-numbers">
            <div>
              <span>{result.complete ? "Durchlaufzeit" : "Bis zum Stopp"}</span>
              <b>{elapsed(result.duration)}</b>
            </div>
            <div>
              <span>Personalaufwand</span>
              <b>{elapsed(result.personMinutes)}</b>
            </div>
          </div>
          {target ? (
            <>
              <p>
                {target.state === "blocked" ? "Blockade" : "Längste Wartezeit"}{" "}
                · {elapsed(target.wait)}
              </p>
              <button
                className="ps-link"
                onClick={() => inspect(target.blockId)}
              >
                {blocks.get(target.blockId)?.name}
                <ArrowUpRight size={15} />
              </button>
              <p>{target.reason}</p>
            </>
          ) : (
            <p>
              {result.complete
                ? "Keine Wartezeit auf Ressourcen oder Signale."
                : "Die Modellprüfung verhindert den Lauf."}
            </p>
          )}
        </section>
      </div>
      {study && model.routeId && (
        <WeekEffect study={study} site={site} model={model} inspect={inspect} />
      )}
      <div className="ps-panel">
        <div className="ps-head">
          <h3>
            <Route size={17} />
            Zeitverlauf
          </h3>
          <select
            aria-label="Ablauf filtern"
            value={filter}
            onChange={(e) => {
              show(e.target.value);
              select(undefined);
            }}
          >
            {["Alle", "Zeitbestimmend", "Wartezeiten", "Entscheidungen"].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </div>
        <p>
          Die Zeitachse beginnt bei null. Orange zeigt Warten vor Beginn, Grün
          die belegte Zeit. „Zeitbestimmend“ verfolgt die letzten auslösenden
          Schritte vom Ende zurück.
        </p>
        {rows.length === 0 && <p>Keine passenden Schritte.</p>}
        <div className="ps-timeline">
          <div className="ps-lanes">
            {rows.map((x) => {
              const b = blocks.get(x.blockId)!;
              const start = x.start ?? result.duration;
              const end = x.end ?? result.duration;
              const from = x.ready ?? start;
              return (
                <button
                  key={x.blockId}
                  aria-pressed={choice === x}
                  data-state={x.state}
                  onClick={() => select(x.blockId)}
                >
                  <span>{b.name}</span>
                  <span className="ps-track">
                    {start > from && (
                      <i
                        className="ps-wait"
                        style={{
                          left: (from * 100) / span + "%",
                          width: ((start - from) * 100) / span + "%",
                        }}
                      />
                    )}
                    {x.start !== undefined && (
                      <i
                        style={{
                          left: (start * 100) / span + "%",
                          width: ((end - start) * 100) / span + "%",
                        }}
                      />
                    )}
                  </span>
                  <span>
                    {x.outcome
                      ? x.outcome === "yes"
                        ? "Ja"
                        : "Nein"
                      : x.state === "done"
                        ? elapsed(end - start)
                        : states[x.state]}
                  </span>
                </button>
              );
            })}
          </div>
          {choice && (
            <aside key={choice.blockId}>
              <button
                className="ps-link"
                onClick={() => inspect(choice.blockId)}
              >
                {blocks.get(choice.blockId)?.name}
                <ArrowUpRight size={16} />
              </button>
              <p>
                {states[choice.state]}
                {choice.crew.length ? " · " + choice.crew.join(", ") : ""}
              </p>
              {choice.wait > 0 && (
                <p>
                  <b>{elapsed(choice.wait)} Wartezeit</b> · {choice.reason}
                </p>
              )}
              <ol>
                {history.map((e, i) => (
                  <li key={i}>
                    <time>{elapsed(e.at)}</time>
                    <div>
                      <b>{states[e.state]}</b>
                      <span>{e.reason}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </aside>
          )}
        </div>
      </div>
    </section>
  );
}

function WeekEffect({
  site,
  study,
  model,
  inspect,
}: Pick<Props, "site" | "model" | "inspect"> & { study: Scenario }) {
  const comparison = useMemo(() => {
    const { plan, options } = study;
    const match = trialTimings(site, model, plan);
    if (!match || match.blocked || !match.changes.length) return { match };
    const base = simulateWeek(site, plan, options);
    const test = simulateWeek(site, plan, options, match.trial);
    if (base.issues.length || test.issues.length)
      return { match, error: base.issues[0] ?? test.issues[0] };
    return { match, base, test };
  }, [site, study, model]);
  const { match, base, test, error } = comparison;
  const number = (n: number) => n.toLocaleString("de-DE");
  return (
    <section className="ps-panel" aria-label="Wochenwirkung">
      <h3>
        <Clock3 size={17} />
        Welche Wirkung haben die Zeiten in der Werkswoche?
      </h3>
      {!match ? (
        <p>Im aktuellen Plan ist kein Auftrag auf diesem freigegebenen Weg.</p>
      ) : (
        <>
          <p>
            Vergleich für {match.orders} von {study.plan.orders.length}{" "}
            Aufträgen. Der Versuch übernimmt nur feste Zeiten für Produktion,
            Rollentransport und Prüfungen auf dieser Route. Wege, Schichten und
            Personal bleiben wie im Wochenplan. Der Versuch ändert den Plan
            nicht.
          </p>
          {match.blocked ? (
            <p>
              Abweichende Auftragslängen erfordern eigene Produktionszeiten.
              Hier ist kein Vergleich möglich.
            </p>
          ) : error ? (
            <p role="alert">{error}</p>
          ) : base && test ? (
            <>
              <div className="ps-numbers" aria-live="polite">
                <div>
                  <span>Im Ziel · gesamtes Werk</span>
                  <b>
                    {base.onTime} → {test.onTime} von {base.totalOrders}
                  </b>
                </div>
                <div>
                  <span>Freigegebene Gutfläche</span>
                  <b>
                    {number(base.area)} → {number(test.area)} m²
                  </b>
                </div>
              </div>
              {match.changes.map((x) => (
                <button
                  key={x.id}
                  className="ps-link"
                  onClick={() => inspect(x.id)}
                >
                  {x.name} · {x.before} → {x.after} min{" "}
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </>
          ) : (
            <p>
              Die übertragbaren Zeiten entsprechen dem Wochenplan. Ändere zum
              Beispiel die Dauer eines Zustands in{" "}
              <button className="ps-link" onClick={() => inspect("mix")}>
                Harz herstellen <ArrowUpRight size={14} />
              </button>
            </p>
          )}
          {!!match.skipped.length && (
            <p>
              Ausgelassene Bausteine mit geänderter Zuordnung oder ungeeigneter
              Dauer · {match.skipped.join(", ")}
            </p>
          )}
        </>
      )}
    </section>
  );
}
