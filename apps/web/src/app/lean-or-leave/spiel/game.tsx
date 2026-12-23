"use client";
import { useThemeSync } from "@/components/app/theme-selector";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarRange,
  ChartNoAxesColumn,
  CircleHelp,
  Factory,
  FastForward,
  FlaskConical,
  HardHat,
  Pause,
  Play,
  Radio,
  Settings2,
  Snowflake,
  X,
} from "lucide-react";
import { Header } from "../header";
import {
  base,
  dayNames,
  modes,
  num,
  shifts,
  slot,
  startOf,
  totalUnits,
  validate,
  week,
  when,
  type Config,
} from "../parameters";
import {
  action,
  advance,
  capacity,
  cold,
  current,
  onTime,
  openCall,
  restore,
  saveKey,
  score,
  serialize,
  start,
  success,
  yieldCount,
  type State,
} from "../engine";
import {
  Crew,
  Diary,
  Incoming,
  Inspector,
  Lab,
  Lines,
  Orders,
  Results,
  Rules,
  Warehouse,
  type Send,
} from "./panels";
import { Settings } from "./settings";
import "./desk.css";

const tabs = ["Plant", "Orders", "WIP", "Team", "Lab", "Results"];
const icons = [
  Factory,
  CalendarRange,
  Snowflake,
  HardHat,
  FlaskConical,
  ChartNoAxesColumn,
];
const tools = {
  rules: "How to play",
  log: "Shift log",
  setup: "Plant setup",
  reset: "New week",
};
type Tool = keyof typeof tools | number;
const configKey = saveKey + ".config";
const bestKey = saveKey + ".best";
function Metrics({ s }: { s: State }) {
  const wip = current(s),
    delivered = s.shipping.reduce((a, _, i) => a + yieldCount(s, i), 0);
  return (
    <section className="metrics" aria-label="Weekly figures">
      <div>
        <span>Slit tapes</span>
        <strong>{num(delivered)}</strong>
        <progress
          value={delivered}
          max={totalUnits(s.cfg)}
          aria-label="Target"
        />
      </div>
      <div>
        <span>Freezer</span>
        <strong>
          {wip.filter(cold).length}
          <small> / {capacity(s)}</small>
        </strong>
      </div>
      <div>
        <span>OTIF</span>
        <strong>
          {onTime(s)}
          <small> / 3</small>
        </strong>
      </div>
      <div data-low={s.mood < 40}>
        <span>Morale</span>
        <strong>
          {s.mood}
          <small> / 100</small>
        </strong>
      </div>
    </section>
  );
}

export function Game() {
  useThemeSync();
  const [s, set] = useState(() => start());
  const [custom, remember] = useState(base);
  const [best, record] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [tool, show] = useState<Tool | null>(null);
  const [paused, pause] = useState(true);
  const [rate, speed] = useState(0);
  const [tab, go] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const incoming = openCall(s),
    done = s.time === week,
    beginning = !s.time && !s.history.length;
  const running = !paused && !done && !incoming && tool === null;
  const high =
    done && success(s) && s.mode === 2 ? Math.max(best ?? 0, score(s)) : best;

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = restore(localStorage.getItem(saveKey));
        if (saved) set(saved);
        if (saved && saved.mode !== 2) remember(saved.cfg);
        else {
          const raw = localStorage.getItem(configKey);
          if (raw) {
            try {
              const cfg = JSON.parse(raw);
              if (!validate(cfg)) {
                remember(cfg);
                if (!saved) set(start(cfg));
              }
            } catch {
              localStorage.removeItem(configKey);
            }
          }
        }
        const value = Number(localStorage.getItem(bestKey));
        if (value > 0 && Number.isSafeInteger(value)) record(value);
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
      localStorage.setItem(saveKey, serialize(s));
      if (s.mode !== 2) localStorage.setItem(configKey, JSON.stringify(s.cfg));
      if (high !== null) localStorage.setItem(bestKey, String(high));
    } catch {
      const id = requestAnimationFrame(() => setOffline(true));
      return () => cancelAnimationFrame(id);
    }
  }, [s, high, ready, offline]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(
      () => set((old) => advance(old, [6, 24, 96][rate])),
      160,
    );
    const hidden = () => {
      if (document.hidden) pause(true);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [running, rate]);
  useEffect(() => {
    if (incoming || tool !== null) dialog.current?.showModal();
    else dialog.current?.close();
  }, [incoming, tool]);
  useEffect(() => {
    if (!done) return;
    const id = requestAnimationFrame(() => {
      go(5);
      pause(true);
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    return () => cancelAnimationFrame(id);
  }, [done]);
  const send: Send = (type, id, value = 0) =>
    set((old) => action(old, type, id, value));
  function restart(config: Config, mode = s.mode) {
    record(high);
    if (mode !== 2) remember(config);
    set(start(mode === 2 ? base : config, mode));
    pause(true);
    show(null);
    speed(0);
    go(0);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function changeTab(i: number) {
    go(i);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const props = { s, send };
  const shift = Math.min(s.time, week - 1);
  const available = current(s);
  const risk = available.filter((l) => l.life < 12 * 60 && !cold(l)).length;
  const issues = s.machines.filter((m) => m.fault > 0).length;
  return (
    <>
      <Header>
        <button
          aria-label="How to play"
          title="How to play"
          onClick={() => show("rules")}
        >
          <CircleHelp />
        </button>
        <button
          aria-label="Shift log"
          title="Shift log"
          onClick={() => show("log")}
        >
          <BookOpen />
        </button>
        <button
          aria-label="Plant setup"
          title="Plant setup"
          onClick={() => show("setup")}
        >
          <Settings2 />
        </button>
      </Header>
      <main className="console prepreg">
        <div className="daybar">
          <h1>
            {done ? "Week over" : when(s.time)}{" "}
            <span>{done ? "07/07" : shifts[startOf(shift)]}</span>
          </h1>
          <div className="days">
            {dayNames.slice(0, 7).map((day, i) => (
              <span
                key={day}
                title={day}
                aria-current={
                  Math.floor(shift / 1440) === i ? "step" : undefined
                }
                data-past={i * 1440 + 1440 <= s.time}
              >
                {day.slice(0, 2)}
              </span>
            ))}
          </div>
        </div>
        <Metrics s={s} />
        <nav className="tabbar" aria-label="Plant sections">
          {tabs.map((name, i) => {
            const Icon = icons[i];
            return (
              <button
                key={i}
                aria-pressed={tab === i}
                onClick={() => changeTab(i)}
              >
                <Icon size={17} />
                {name}
                {((i === 4 && s.lab.some((n) => s.lots[n].qa !== "open")) ||
                  (i === 3 && issues > 0) ||
                  (i === 2 && risk > 0)) && <i />}
              </button>
            );
          })}
        </nav>
        <div className={"desk " + (tab ? "single" : "")}>
          {tab === 0 && <Lines s={s} running={running} open={show} />}
          {tab === 0 ? (
            <section className="panel dispatchPanel">
              <div className="code">
                <Radio size={16} /> {modes[s.mode]} · Shift{" "}
                {Math.floor(shift / slot) + 1}/21
              </div>
              {beginning ? (
                <>
                  <h2>Save Plant 07</h2>
                  <p>
                    Ralf wants to turn the plant into padel courts. He’s already
                    ordered the turf. Deliver {num(totalUnits(s.cfg))} slit
                    tapes across three orders on time. Finish at break-even or
                    better and keep morale at 40 or above.
                  </p>
                  <div className="row mode">
                    {modes.map((n, i) => (
                      <button
                        key={n}
                        aria-pressed={i === s.mode}
                        onClick={() => restart(custom, i)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <p className="fine">
                    {
                      [
                        "The plant schedules jobs by due date. Answer radio calls and step in whenever you like.",
                        "Try your own settings in Plant setup. No radio calls interrupt your week.",
                        "Everyone starts with the same settings. Only Challenge wins count towards your high score.",
                      ][s.mode]
                    }
                  </p>
                  <button className="minor" onClick={() => show("setup")}>
                    <Settings2 size={16} />{" "}
                    {s.mode === 2 ? "View settings" : "Edit plant setup"}
                  </button>
                </>
              ) : (
                <>
                  <h2>
                    {done
                      ? "End of shift"
                      : running
                        ? "In production"
                        : "Clock paused"}
                  </h2>
                  <progress
                    aria-label="Shift progress"
                    max={slot}
                    value={done ? slot : s.time % slot}
                  />
                  <div className="radio-log" aria-live="polite">
                    <div className="code">Handover · {when(s.log[0].time)}</div>
                    <p>{s.log[0].text}</p>
                  </div>
                  <button className="peek" onClick={() => changeTab(2)}>
                    WIP · {available.length} lots <b>{risk} at risk</b>
                  </button>
                  <button className="peek" onClick={() => changeTab(4)}>
                    Lab <b>{s.lab.length} pending</b>
                  </button>
                  <button className="peek" onClick={() => changeTab(3)}>
                    Maintenance <b>{issues} faults</b>
                  </button>
                  <p className="fine">
                    Select a station to check materials, setup and eligible
                    jobs. Both mixers feed both lines.
                  </p>
                </>
              )}
            </section>
          ) : tab === 1 ? (
            <Orders {...props} />
          ) : tab === 2 ? (
            <Warehouse {...props} />
          ) : tab === 3 ? (
            <Crew {...props} />
          ) : tab === 4 ? (
            <Lab {...props} />
          ) : (
            <Results s={s} />
          )}
        </div>
        {s.mode === 2 && (
          <p className="foot">
            Challenge record · {high === null ? "No wins yet" : num(high)}
          </p>
        )}
        {offline && (
          <p role="status">
            Saving is disabled. Reloading will reset the week.
          </p>
        )}
        <div className="dock">
          {!done && (s.time > 0 || !paused) ? (
            <div className="playback">
              <button
                aria-label={paused ? "Resume" : "Pause"}
                onClick={() => pause(!paused)}
              >
                {paused ? <Play size={16} /> : <Pause size={16} />}
                {paused ? "Resume" : "Pause"}
              </button>
              <button
                aria-label="Game speed"
                title="Game speed"
                onClick={() => speed((rate + 1) % 3)}
              >
                {[1, 4, 16][rate]}×
              </button>
              <button
                onClick={() => {
                  pause(true);
                  set((old) => advance(old, slot - (old.time % slot)));
                }}
              >
                Fast forward <FastForward size={15} />
              </button>
            </div>
          ) : (
            <button
              className="go"
              disabled={!ready}
              onClick={() => {
                if (done) show("reset");
                else {
                  set((old) => advance(old, 1));
                  pause(false);
                  changeTab(0);
                }
              }}
            >
              {done ? "New week" : "Start week"}
              <ArrowRight size={18} />
            </button>
          )}
          <div className="docknote">
            <span>
              {done
                ? "Seven days complete"
                : s.time
                  ? when(s.time) + " · to next call or shift end"
                  : "Mon 06:00 · 7 days · 24/7"}
            </span>
            <button onClick={() => show("reset")}>
              {done ? "Choose mode" : "Restart"}
            </button>
          </div>
        </div>
      </main>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (incoming) e.preventDefault();
          else show(null);
        }}
        aria-label={
          incoming
            ? "Decision required"
            : tool !== null
              ? typeof tool === "number"
                ? "Machine details"
                : tools[tool]
              : undefined
        }
      >
        {incoming ? (
          <Incoming {...props} />
        ) : (
          tool !== null && (
            <>
              <button
                className="close"
                aria-label="Close"
                onClick={() => show(null)}
              >
                <X />
              </button>
              {tool === "rules" ? (
                <Rules />
              ) : tool === "log" ? (
                <Diary s={s} />
              ) : tool === "setup" ? (
                <Settings
                  initial={s.cfg}
                  apply={(c) => restart(c)}
                  started={!beginning}
                  locked={s.mode === 2}
                />
              ) : tool === "reset" ? (
                <>
                  <h2>Start a new week?</h2>
                  <p>
                    {done
                      ? "Your week is complete."
                      : "This will replace the current week."}{" "}
                    Choose a mode. Challenge always uses the default settings.
                  </p>
                  {modes.map((mode, i) => (
                    <button
                      className="option"
                      key={mode}
                      onClick={() => restart(custom, i)}
                    >
                      {mode} <ArrowRight size={17} />
                    </button>
                  ))}
                  <button className="cancel" onClick={() => show(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <Inspector {...props} i={tool} />
              )}
            </>
          )
        )}
      </dialog>
    </>
  );
}
