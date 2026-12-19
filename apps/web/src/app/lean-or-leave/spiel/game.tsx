"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CircleHelp,
  FastForward,
  Pause,
  Play,
  Radio,
  RotateCcw,
  X,
} from "lucide-react";
import { Header } from "../header";
import { days, type Choice } from "../story";
import {
  advance,
  begin,
  clock,
  decide,
  euros,
  eventAt,
  initialPlan,
  minutes,
  next,
  restore,
  saveKey,
  score,
  serialize,
  start,
  success,
  target,
  totals,
  type Plan,
  type State,
} from "../engine";
import {
  Machine,
  Inspector,
  PlanPanel,
  Incoming,
  Report,
  Diary,
  Rules,
} from "./panels";

type Tool = "rules" | "history" | "reset" | Choice;
const titles = {
  rules: "Spielregeln",
  history: "Schichtbuch",
  reset: "Neustart",
  0: "Linie 1",
  1: "Linie 2",
};
function Metrics({ s }: { s: State }) {
  const t = totals(s);
  return (
    <section className="metrics" aria-label="Wochenwerte">
      <div>
        <span>Slit Tapes</span>
        <strong>
          {t.good}
          <small> / {target}</small>
        </strong>
        <progress
          value={Math.min(target, t.good)}
          max={target}
          aria-label="Lieferziel"
        />
      </div>
      <div data-low={s.cash < 0}>
        <span>Budget</span>
        <strong>{euros(s.cash)}</strong>
      </div>
      <div data-low={s.mood < 40}>
        <span>Laune</span>
        <strong>
          {s.mood}
          <small> / 100</small>
        </strong>
      </div>
      <div>
        <span>Ausschuss</span>
        <strong>{t.rejects}</strong>
      </div>
    </section>
  );
}

export function Game() {
  const [s, set] = useState(start);
  const [best, record] = useState<number | null>(null);
  const [plan, update] = useState<Plan>(initialPlan);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [tool, show] = useState<Tool | null>(null);
  const [paused, pause] = useState(false);
  const [fast, speed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const incoming = s.pending.length > 0;
  const live = s.phase === "running";
  const running = live && !paused && !incoming && tool === null;
  const shift = s.shifts[s.day];
  const latest = shift?.choices.at(-1);
  const reply = latest
    ? eventAt(s.day, latest.event).options[latest.answer].reply
    : null;
  const won = success(s);
  const high = won ? Math.max(best ?? 0, score(s)) : best;

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = restore(localStorage.getItem(saveKey));
        set(saved.state);
        record(saved.best);
        pause(saved.state.phase === "running" && !saved.state.pending.length);
      } catch {
        setOffline(true);
      }
      setReady(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => {
    if (!ready || offline) return;
    try {
      localStorage.setItem(saveKey, serialize(s, high));
    } catch {
      const id = requestAnimationFrame(() => setOffline(true));
      return () => cancelAnimationFrame(id);
    }
  }, [s, high, ready, offline]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(
      () => set((old) => advance(old, fast ? 12 : 3)),
      130,
    );
    const hidden = () => {
      if (document.hidden) pause(true);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [running, fast]);
  useEffect(() => {
    if (incoming || tool !== null) dialog.current?.showModal();
    else dialog.current?.close();
  }, [incoming, tool]);
  useEffect(() => {
    if (s.phase === "running") return;
    const showReport =
      s.phase !== "plan" && window.matchMedia("(max-width: 800px)").matches;
    window.scrollTo({
      top: showReport ? document.documentElement.scrollHeight : 0,
      behavior: "instant",
    });
  }, [s.phase]);

  function restart() {
    record(high);
    set(start());
    update(initialPlan);
    pause(false);
    show(null);
    speed(false);
  }
  function resume() {
    set(begin(s, plan));
    pause(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  return (
    <>
      <Header>
        <button
          aria-label="Spielregeln"
          title="Spielregeln"
          onClick={() => show("rules")}
        >
          <CircleHelp />
        </button>
        <button
          aria-label="Schichtbuch"
          title="Schichtbuch"
          onClick={() => show("history")}
        >
          <BookOpen />
        </button>
        <button
          aria-label="Neustart"
          title="Neustart"
          onClick={() => show("reset")}
        >
          <RotateCcw />
        </button>
      </Header>
      <main className="console">
        <div className="daybar">
          <h1>
            {days[s.day].day} <span>{clock(s.minute)}</span>
          </h1>
          <div className="days">
            {days.map(({ day }, i) => (
              <span
                key={day}
                aria-current={i === s.day ? "step" : undefined}
                data-past={i < s.day}
              >
                {day.slice(0, 2)}
              </span>
            ))}
          </div>
        </div>
        <Metrics s={s} />
        <div className="desk">
          <section className="machines" aria-label="Fertigungslinien">
            {s.lines.map((l, i) => (
              <Machine
                key={i}
                i={i}
                line={l}
                running={running}
                open={() => show(i as Choice)}
              />
            ))}
          </section>
          <section
            className={"panel " + (live ? "live" : "")}
            aria-label="Schichtleitung"
          >
            {s.phase === "plan" ? (
              <PlanPanel
                s={s}
                plan={plan}
                update={update}
                begin={resume}
                ready={ready}
              />
            ) : live ? (
              <>
                <div className="line-title">
                  <span className="code">
                    <i className="lamp" />
                    {incoming
                      ? "Entscheidung"
                      : paused
                        ? "Pause"
                        : "Produktion"}
                  </span>
                  <b>{clock(s.minute)} / 14:00</b>
                </div>
                <progress
                  value={s.minute}
                  max={minutes}
                  aria-label="Schichtfortschritt"
                />
                <h2>{totals(s).good - shift.before.good} gute Rollen</h2>
                <div className="radio-log" aria-live="polite">
                  <div className="code">
                    <Radio size={16} />{" "}
                    {latest
                      ? `Werksfunk · ${clock(latest.time)}`
                      : "Funk bereit"}
                  </div>
                  <p>
                    {reply ??
                      "Die Uhr stoppt bei jedem Funkspruch und beim ersten Loswechsel. Auch im Schnellvorlauf."}
                  </p>
                </div>
                <div className="playback">
                  <button
                    onClick={() => pause(!paused)}
                    aria-label={paused ? "Weiter" : "Pause"}
                  >
                    {paused ? <Play size={18} /> : <Pause size={18} />}
                    {paused ? "Weiter" : "Pause"}
                  </button>
                  <button
                    aria-label="Abspieltempo"
                    title="Abspieltempo"
                    onClick={() => speed(!fast)}
                  >
                    {fast ? "4×" : "1×"}
                  </button>
                  <button onClick={() => set((old) => advance(old, minutes))}>
                    Vorspulen <FastForward size={17} />
                  </button>
                </div>
              </>
            ) : (
              <Report
                s={s}
                best={high}
                proceed={() => {
                  if (s.phase === "final") restart();
                  else {
                    set(next(s));
                    update(initialPlan);
                    pause(false);
                  }
                }}
              />
            )}
          </section>
        </div>
        {offline && (
          <p role="status">
            Speichern ist deaktiviert. Die Woche bleibt bis zum Neuladen
            spielbar.
          </p>
        )}
        <p className="foot">
          Wochenziel · {target} Rollen · Budget ≥ 0 € · Laune ≥ 40
        </p>
      </main>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (incoming) e.preventDefault();
          else show(null);
        }}
        aria-label={
          incoming
            ? "Entscheidung erforderlich"
            : tool !== null
              ? titles[tool]
              : undefined
        }
      >
        {incoming ? (
          <Incoming
            key={s.pending[0]}
            s={s}
            answer={(n) => {
              set(decide(s, n));
              pause(false);
            }}
          />
        ) : (
          tool !== null && (
            <>
              <button
                className="close"
                aria-label="Schließen"
                onClick={() => show(null)}
              >
                <X />
              </button>
              {tool === "rules" ? (
                <Rules />
              ) : tool === "history" ? (
                <Diary s={s} />
              ) : tool === "reset" ? (
                <>
                  <h2>Neu starten?</h2>
                  <p>
                    Die aktuelle Woche geht verloren. Dein Rekord bleibt
                    erhalten.
                  </p>
                  <button className="go" onClick={restart}>
                    Woche neu starten <ArrowRight />
                  </button>
                  <button className="cancel" onClick={() => show(null)}>
                    Abbrechen
                  </button>
                </>
              ) : (
                <Inspector s={s} i={tool} />
              )}
            </>
          )
        )}
      </dialog>
    </>
  );
}
