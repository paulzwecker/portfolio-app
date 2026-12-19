"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  HardHat,
  Leaf,
  PackageCheck,
  RotateCcw,
  Smile,
  Wallet,
  X,
  FastForward,
  ClipboardList,
  AlertTriangle,
  Gauge,
  Play,
  Pause,
} from "lucide-react";
import { Header } from "../header";
import { Workshop } from "../workshop";
import {
  incidents,
  names,
  speeds,
  bufferSize,
  start,
  simulate,
  settings,
  success,
  target,
  restore,
  score,
  tips,
  type Factory,
  type Plan,
  type Draft,
  type Shift,
  type Station,
  type Tempo,
} from "../engine";

const key = "lean-or-leaf.v1";
const defaults: Draft = { helper: 1, tempo: 1, choice: null };
const euros = (n: number) => n.toLocaleString("de-DE") + " €";
const digits = (n: number) => String(n).padStart(2, "0");
const clock = (min: number) =>
  digits(6 + Math.floor(min / 60)) + ":" + digits(min % 60);
const delta = (n: number) => (n > 0 ? "+" : "") + n;
const paces = [
  "Tempo −9 % · Laune +8",
  "Regulärer Takt",
  "Tempo +16 % · −140 € · Laune −13",
];
type Modal = "rules" | "history" | "reset";

function Goals({ state }: { state: Factory }) {
  return (
    <div className="metrics">
      <div>
        <PackageCheck />
        <span>Gutteile</span>
        <strong>
          {state.good}
          <small> / {target}</small>
        </strong>
        <progress
          value={Math.min(target, state.good)}
          max={target}
          aria-label="Auftrag"
        />
      </div>
      <div className={state.cash < 0 ? "danger" : ""}>
        <Wallet />
        <span>Budget</span>
        <strong>{euros(state.cash)}</strong>
      </div>
      <div className={state.mood < 40 ? "danger" : ""}>
        <Smile />
        <span>Laune</span>
        <strong>
          {state.mood}
          <small> / 100</small>
        </strong>
      </div>
      <div>
        <Gauge />
        <span>Ausschuss</span>
        <strong>
          {state.rejects}
          <small> Stk.</small>
        </strong>
      </div>
    </div>
  );
}

function Summary({ shift }: { shift: Shift }) {
  const { before, after, plan, setup } = shift;
  const good = after.good - before.good,
    rejects = after.rejects - before.rejects;
  return (
    <div className="results">
      <div className="kicker">
        <ClipboardList size={16} /> Schichtbericht · {incidents[before.day].day}
      </div>
      <h2>{good} gute Sets</h2>
      <p>{tips(shift)}</p>
      <dl>
        <div>
          <dt>Ausschuss</dt>
          <dd>{rejects} Stück</dd>
        </div>
        <div>
          <dt>Budgetänderung</dt>
          <dd>{delta(after.cash - before.cash)} €</dd>
        </div>
        <div>
          <dt>Teamlaune</dt>
          <dd>{delta(after.mood - before.mood)}</dd>
        </div>
        <div>
          <dt>Engpass nach Kapazität</dt>
          <dd>{names[setup.bottleneck]}</dd>
        </div>
        <div>
          <dt>Springer · Tempo</dt>
          <dd>
            {names[plan.helper]} · {speeds[plan.tempo]}
          </dd>
        </div>
      </dl>
      <p className="hint">
        Noch {Math.max(0, target - after.good)} Sets bis zur Lieferung.
      </p>
    </div>
  );
}

function Final({ state, best }: { state: Factory; best: number | null }) {
  const won = success(state);
  return (
    <section className="results">
      <div className="kicker">
        <Leaf size={17} /> Zeugnis der Werkleitung
      </div>
      <h2>{won ? "Lieferung geschafft!" : "Das wird ein Montag …"}</h2>
      <p>
        {won
          ? "Der Lkw rollt. Der Vertrieb ist sprachlos. Genieß die Ruhe."
          : state.good < target
            ? "Der Vertrieb fragt, ob wir die fehlenden Sets als Selbstbausatz verschicken können."
            : state.cash < 0
              ? "Das Controlling möchte dich sprechen. Bring bitte einen Taschenrechner mit."
              : "Dein Team hat für Montag einen Betriebsausflug gebucht. Ohne dich."}
      </p>
      <dl>
        <div>
          <dt>Lieferung</dt>
          <dd>
            {state.good} / {target} {state.good >= target ? "✓" : "✗"}
          </dd>
        </div>
        <div>
          <dt>Budget ≥ 0 €</dt>
          <dd>
            {euros(state.cash)} {state.cash >= 0 ? "✓" : "✗"}
          </dd>
        </div>
        <div>
          <dt>Laune ≥ 40</dt>
          <dd>
            {state.mood} {state.mood >= 40 ? "✓" : "✗"}
          </dd>
        </div>
        <div>
          <dt>Wochenpunkte</dt>
          <dd>{score(state)}</dd>
        </div>
        <div>
          <dt>Beste gewonnene Woche</dt>
          <dd>{best ?? "–"}</dd>
        </div>
      </dl>
    </section>
  );
}

function Diary({ history }: { history: Shift[] }) {
  return (
    <>
      <h2>Schichtbuch</h2>
      {!history.length && <p>Noch keine abgeschlossene Schicht.</p>}
      {history.map(({ before, after, plan }) => (
        <div key={before.day} className="entry">
          <strong>
            {incidents[before.day].day} · {after.good - before.good} Gutteile
          </strong>
          <p>{incidents[before.day].options[plan.choice].label}</p>
          <p>
            {names[plan.helper]} · {speeds[plan.tempo]} ·{" "}
            {after.rejects - before.rejects} Ausschuss ·{" "}
            {delta(after.cash - before.cash)} €
          </p>
        </div>
      ))}
    </>
  );
}
function Rules() {
  return (
    <>
      <h2>So läuft die Woche</h2>
      <p>
        Produziere in fünf Schichten mindestens{" "}
        <b>{target} einwandfreie Pflanzsets</b>. Freitag müssen mindestens 0 €
        und 40 Punkte Teamlaune übrig sein. Du darfst das Budget zwischendurch
        überziehen.
      </p>
      <h3>Jeden Morgen</h3>
      <p>
        Entscheide über die Meldung. Schicke deinen Springer an eine Station. Er
        verkürzt dort den Takt um 24 %. Der orange Punkt zeigt die Station mit
        der geringsten Schichtkapazität.
      </p>
      <h3>Die Linie</h3>
      <p>
        Eine Schicht dauert acht Stunden ab 06 Uhr. Jede Station arbeitet,
        solange Material und Platz vorhanden sind. Die beiden Puffer fassen je
        zwölf Teile und bleiben über Nacht gefüllt. Taktfortschritte starten
        morgens neu.
      </p>
      <h3>Geld und Laune</h3>
      <p>
        Jedes fehlerhafte Set kostet 5 €. Unter 40 Punkten Laune dauern alle
        Arbeitsschritte am Folgetag 12 % länger. Der Eilgang kostet zusätzlich
        Geld und Nerven.
      </p>
      <h3>Dein Rekord</h3>
      <p>
        Je 10 Punkte pro Gutteil und Launepunkt, plus Restbudget, minus 10 pro
        Ausschussteil. Nur gewonnene Wochen zählen für den Rekord.
        Abgeschlossene Schichten bleiben in diesem Browser gespeichert.
      </p>
    </>
  );
}

function replay(plans: Plan[]) {
  const shifts: Shift[] = [];
  for (const plan of plans)
    shifts.push(simulate(shifts.at(-1)?.after ?? start(), plan));
  return shifts;
}

export function Game() {
  const [history, setHistory] = useState<Shift[]>([]);
  const [best, setBest] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [plan, setPlan] = useState<Draft>(defaults);
  const [report, setReport] = useState(false);
  const [run, setRun] = useState<Shift | null>(null);
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = restore(localStorage.getItem(key));
        setHistory(replay(saved.plans));
        setBest(saved.best);
      } catch {
        setOffline(true);
      }
      setReady(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  function save(shifts: Shift[], record: number | null) {
    setHistory(shifts);
    setBest(record);
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ plans: shifts.map((s) => s.plan), best: record }),
      );
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }

  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);

  const latest = history.at(-1);
  const state = latest?.after ?? start();
  const done = state.day === incidents.length;
  const shift = run ?? (report || done ? latest : undefined);
  const today = shift?.before.day ?? state.day;
  const incident = incidents[today];
  const setup = shift?.setup ?? settings(state, plan);
  const frame = run?.frames[tick];
  const view = frame ?? state;
  const running = Boolean(run && !paused && !modal);
  const selected = shift?.plan ?? plan;
  const conclusion = !report && done;
  const highlight = () => {
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  };

  function finish(result: Shift) {
    save(
      [...history, result],
      success(result.after) ? Math.max(best ?? 0, score(result.after)) : best,
    );
    setRun(null);
    setReport(true);
    setPaused(false);
    highlight();
  }
  const advance = useEffectEvent(() => {
    if (!run || !running) return;
    if (tick >= run.setup.minutes) finish(run);
    else setTick(Math.min(tick + 6, run.setup.minutes));
  });
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(advance, 85);
    return () => window.clearInterval(id);
  }, [running]);

  function reset() {
    setRun(null);
    save([], best);
    setPlan(defaults);
    setReport(false);
    setPaused(false);
    setTick(0);
    setModal(null);
    highlight();
  }
  function begin() {
    if (plan.choice === null || !ready) return;
    const result = simulate(state, { ...plan, choice: plan.choice });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish(result);
      return;
    }
    setTick(0);
    setPaused(false);
    setRun(result);
    highlight();
  }

  return (
    <>
      <Header>
        <button title="Spielregeln" onClick={() => setModal("rules")}>
          <CircleHelp />
        </button>
        <button title="Schichtbuch" onClick={() => setModal("history")}>
          <BookOpen />
        </button>
        <button title="Neustart" onClick={() => setModal("reset")}>
          <RotateCcw />
        </button>
      </Header>
      <main className="game">
        <div className="shiftline">
          <h1>{conclusion ? "Wochenbilanz" : incident.day}</h1>
          <div className="days" aria-label={`Schicht ${today + 1} von 5`}>
            {incidents.map(({ day }, i) => (
              <span
                key={day}
                data-complete={i < state.day}
                aria-current={i === today ? "step" : undefined}
              >
                {i < state.day ? <Check size={16} /> : day.slice(0, 2)}
              </span>
            ))}
          </div>
        </div>
        <Goals state={view} />
        <div className="desk">
          <section className="line card" aria-label="Produktionslinie">
            <div className="status">
              <span>
                <i className={running ? "live" : ""} />
                Werk 01 ·{" "}
                {run
                  ? paused
                    ? "Pause"
                    : "Produktion"
                  : shift
                    ? "Schichtende"
                    : "Planung"}
              </span>
              <b>{clock(frame?.minute ?? (shift ? setup.minutes : 0))} Uhr</b>
            </div>
            <Workshop snapshot={frame} running={running} />
            <div className="buffers">
              <span>
                Vor Montage{" "}
                <b>
                  {view.first}/{bufferSize}
                </b>
              </span>
              <span>
                Vor Prüfung{" "}
                <b>
                  {view.second}/{bufferSize}
                </b>
              </span>
            </div>
            <div className="controls">
              <h3>
                <HardHat size={19} />{" "}
                {shift ? "Stationen" : "Springer einsetzen"}
              </h3>
              <div className="stations">
                {names.map((name, i) => {
                  const slow = setup.bottleneck === i;
                  const stop = setup.stops[i] - (frame?.minute ?? 0);
                  return (
                    <button
                      key={name}
                      disabled={!!shift}
                      aria-pressed={selected.helper === i}
                      onClick={() => setPlan({ ...plan, helper: i as Station })}
                    >
                      <strong>
                        {name}
                        {slow && <i aria-label="Engpass" />}
                      </strong>
                      <span>
                        {frame
                          ? stop > 0
                            ? `Stopp · ${stop} min`
                            : `${frame.completed[i]} Stk.`
                          : `${setup.cycle[i]} s/Takt`}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="hint">
                <i /> Engpass · {names[setup.bottleneck]}
                {setup.stops.some(Boolean)
                  ? " · " +
                    setup.stops
                      .map((n, i) => (n ? names[i] + " −" + n + " min" : ""))
                      .filter(Boolean)
                      .join(", ")
                  : ""}
              </p>
              {!shift && (
                <>
                  <h3>
                    <Gauge size={18} /> Linientempo
                  </h3>
                  <div className="tempo">
                    {speeds.map((speed, i) => (
                      <button
                        key={speed}
                        aria-pressed={plan.tempo === i}
                        onClick={() => setPlan({ ...plan, tempo: i as Tempo })}
                      >
                        {speed}
                      </button>
                    ))}
                  </div>
                  <p className="hint">
                    {paces[plan.tempo]} · {setup.defects} % Ausschussrisiko
                  </p>
                </>
              )}
            </div>
          </section>
          <section
            className="decision card"
            ref={panel}
            tabIndex={-1}
            aria-label="Schichtleitung"
          >
            {conclusion ? (
              <>
                <Final state={state} best={best} />
                <button className="go" onClick={reset}>
                  Neue Woche <RotateCcw />
                </button>
              </>
            ) : report && latest ? (
              <>
                <Summary shift={latest} />
                <button
                  className="go"
                  onClick={() => {
                    setReport(false);
                    setPlan(defaults);
                    highlight();
                  }}
                >
                  {done
                    ? "Zur Wochenbilanz"
                    : "Weiter zum " + incidents[state.day].day}{" "}
                  <ArrowRight />
                </button>
              </>
            ) : run && frame ? (
              <div className="track">
                <div className="kicker">
                  <Gauge size={17} /> Schicht {today + 1} ·{" "}
                  {clock(frame.minute)} Uhr
                </div>
                <h2>
                  {paused ? "Pause" : `${view.good - state.good} gute Sets`}
                </h2>
                <progress
                  value={frame.minute}
                  max={setup.minutes}
                  aria-label="Schichtfortschritt"
                />
                <p>
                  {incident.options[run.plan.choice].label} ·{" "}
                  {speeds[run.plan.tempo]}
                </p>
                <div className="running-actions">
                  <button
                    className="outline"
                    onClick={() => setPaused(!paused)}
                  >
                    {paused ? <Play /> : <Pause />}
                    {paused ? "Weiter" : "Pause"}
                  </button>
                  <button className="go" onClick={() => finish(run)}>
                    Zum Ende <FastForward />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="kicker">
                  <AlertTriangle size={17} /> Meldung {today + 1} von 5
                </div>
                <h2>{incident.title}</h2>
                <p>{incident.story}</p>
                {today === 4 && (
                  <p className="friday">
                    {state.serviced
                      ? "Das neue Lager hält. Holger vermisst das Quietschen."
                      : "Das Lager hat aufgegeben. Die Presse steht heute 150 Minuten."}
                  </p>
                )}
                <div className="choices">
                  {incident.options.map((o, i) => (
                    <button
                      key={o.label}
                      aria-pressed={plan.choice === i}
                      onClick={() => setPlan({ ...plan, choice: i as 0 | 1 })}
                    >
                      <span className="radio">
                        {plan.choice === i && <Check size={14} />}
                      </span>
                      <span>
                        <strong>{o.label}</strong>
                        <small>{o.effect}</small>
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  className="go"
                  disabled={!ready || plan.choice === null}
                  onClick={begin}
                >
                  {plan.choice === null
                    ? "Entscheidung wählen"
                    : "Schicht starten"}{" "}
                  <ArrowRight />
                </button>
              </>
            )}
          </section>
        </div>
        {offline && (
          <p role="status">
            Speichern ist in diesem Browser deaktiviert. Der Spielstand gilt bis
            zum Neuladen.
          </p>
        )}
        <p className="foot">Ziel · {target} Sets · Budget ≥ 0 € · Laune ≥ 40</p>
      </main>
      <dialog
        ref={dialog}
        onCancel={() => setModal(null)}
        aria-label={
          modal === "rules"
            ? "Spielregeln"
            : modal === "history"
              ? "Schichtbuch"
              : "Neustart"
        }
      >
        <button
          className="close"
          aria-label="Schließen"
          onClick={() => setModal(null)}
        >
          <X />
        </button>
        {modal === "rules" ? (
          <Rules />
        ) : modal === "history" ? (
          <Diary history={history} />
        ) : modal === "reset" ? (
          <>
            <h2>Woche neu starten?</h2>
            <p>
              Die laufende Woche geht verloren. Dein Rekord bleibt erhalten.
            </p>
            <button className="go" onClick={reset}>
              Neu starten <RotateCcw />
            </button>
            <button className="outline" onClick={() => setModal(null)}>
              Abbrechen
            </button>
          </>
        ) : null}
      </dialog>
    </>
  );
}
