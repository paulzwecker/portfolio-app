"use client";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import {
  distribution,
  filmTrial,
  firstSet,
  initialFilm,
  repetitions,
  speeds,
  tapeCount,
  windowMinutes,
  type FilmSettings,
  type Stop,
} from "./film-model";
import styles from "./film-trial.module.css";

function Distribution({ settings }: { settings: FilmSettings }) {
  const { height } = distribution(settings);
  const p90 = settings.median + settings.spread;
  // The axis is a window onto a continuous distribution. The simulation
  // also samples changes beyond its right edge.
  const y = (minute: number) => 97 - 92 * height(minute);
  const curve = Array.from(
    { length: 301 },
    (_, i) => (i ? "L" : "M") + i * 2 + " " + y(i / 5).toFixed(2),
  ).join("");
  return (
    <div
      role="img"
      aria-label={`Film changeover time, median ${settings.median} minutes, 90th percentile ${p90} minutes.`}
    >
      <div className={styles.bars}>
        <svg
          className={styles.curve}
          viewBox="0 0 600 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tailfill" x2="0" y2="1">
              <stop stopColor="var(--accent)" stopOpacity=".44" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity=".06" />
            </linearGradient>
          </defs>
          <path d={curve + "V100H0Z"} fill="url(#tailfill)" />
          <path
            d={curve}
            stroke="var(--accent)"
            strokeWidth="2.5"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
          {[settings.median, p90].map((t) => (
            <path
              key={t}
              d={`M${t * 10} 98V${y(t).toFixed(2)}`}
              strokeDasharray="3 2"
              stroke="var(--strong)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <span className={styles.annotation}>
          1 in 10 takes over<b>{p90} min</b>
        </span>
      </div>
      <div className={styles.axis}>
        <span>0</span>
        <span>15</span>
        <span>30</span>
        <span>45</span>
        <span>60 min</span>
      </div>
    </div>
  );
}
function DayAxis() {
  return (
    <div className={styles.axis}>
      {[0, 6, 12, 18, 24].map((h) => (
        <span key={h}>{h} h</span>
      ))}
    </div>
  );
}
type Example = ReturnType<typeof filmTrial>["example"];
function BufferChart({ buffer }: { buffer: Example["buffer"] }) {
  const events = buffer
    .flatMap(({ arrival, install }) => [
      { time: arrival, delta: 1 },
      { time: install, delta: -1 },
    ])
    .sort((a, b) => a.time - b.time);
  let level = 0;
  const points: { time: number; level: number }[] = [];
  for (const event of events) {
    level += event.delta;
    const last = points.at(-1);
    if (last?.time === event.time) last.level = level;
    else points.push({ time: event.time, level });
  }
  const peak = Math.max(1, ...points.map((a) => a.level));
  const path =
    "M0 5" +
    points
      .map(({ time, level }) => ` H${time} V${55 - (50 * level) / peak}`)
      .join("") +
    ` H${windowMinutes}`;
  return (
    <>
      <div className={styles.reserve}>
        Ready sets · 0 to {peak} · sample run
      </div>
      <div className={styles.stock}>
        <svg
          role="img"
          aria-label="Sets waiting for installation over 24 hours"
          viewBox={`0 0 ${windowMinutes} 60`}
          width="100%"
          height="100%"
          preserveAspectRatio="none"
        >
          <path d={path + `V55H0Z`} fill="var(--accent)" opacity=".28" />
          <path
            d={path}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <DayAxis />
    </>
  );
}
function describe(event: Stop) {
  return `${event.label} · ${Math.round(event.start)}–${Math.round(event.end)} min`;
}
function Track({ label, stops }: { label: string; stops: Stop[] }) {
  const count = stops.filter((s) => s.kind !== "wait").length;
  return (
    <div className={styles.track}>
      <div>
        <b>{label}</b>
        <span>
          {count} {count === 1 ? "change" : "changes"}
        </span>
      </div>
      <div
        className={styles.events}
        role="img"
        aria-label={label + " events. " + stops.map(describe).join(". ")}
      >
        {stops.map((e, i) => (
          <i
            key={i}
            title={describe(e)}
            className={styles[e.kind]}
            style={{
              left: (e.start / windowMinutes) * 100 + "%",
              width: ((e.end - e.start) / windowMinutes) * 100 + "%",
            }}
          />
        ))}
      </div>
    </div>
  );
}
const baseline = filmTrial(initialFilm);
const fmt = (n: number) => n.toLocaleString("en-GB");
export function FilmTrial() {
  const [settings, setSettings] = useState(initialFilm);
  const out = filmTrial(settings);
  const { example, capacity } = out;
  const changed = Object.keys(settings).some(
    (key) =>
      settings[key as keyof FilmSettings] !==
      initialFilm[key as keyof FilmSettings],
  );
  function slider(
    field: keyof FilmSettings,
    name: string,
    min: number,
    max: number,
    step = 1,
  ) {
    const value = settings[field];
    const text =
      (field === "spread" ? "+" : "") +
      fmt(value) +
      (field === "length" || field === "creel" ? " m" : " min");
    return (
      <label>
        <span>{name}</span>
        <b>{text}</b>
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          step={step}
          onChange={(e) =>
            setSettings({ ...settings, [field]: e.currentTarget.valueAsNumber })
          }
          aria-label={name}
          aria-valuetext={text}
          style={{
            backgroundSize:
              ((value - min) / (max - min)) * 100 + "% 5px,100% 5px",
          }}
        />
      </label>
    );
  }
  function metric(key: "filmOee" | "tapeOee" | "wait", label: string) {
    const percent = key !== "wait",
      digits = percent ? 1 : 0,
      n = out[key].toFixed(digits);
    const delta = (Number(n) - Number(baseline[key].toFixed(digits))).toFixed(
      digits,
    );
    return (
      <div>
        <dt>{label}</dt>
        <dd>
          {n}
          <small>{percent ? "%" : " min"}</small>
          <span className={styles.delta}>
            {changed
              ? (Number(delta) > 0 ? "+" : "") +
                delta +
                (percent ? " pp" : " min")
              : " "}
          </span>
        </dd>
      </div>
    );
  }
  const tapes = tapeCount(settings.length);
  const closeRates = Math.abs(capacity.film - capacity.tape) < 0.01;
  return (
    <div className={styles.trial}>
      <div className={styles.header}>
        <h3>Film line changeovers</h3>
        <button
          type="button"
          aria-label="Reset simulation"
          title="Reset simulation"
          onClick={() => setSettings(initialFilm)}
        >
          <RotateCcw size={17} aria-hidden="true" />
        </button>
      </div>
      <Distribution settings={settings} />
      <div className={styles.controls}>
        {slider("median", "Typical changeover", 8, 30)}
        {slider("spread", "Time spread", 3, 28)}
        {slider("length", "Paper length", 500, 2000, 100)}
        {slider("creel", "Creel length", 5000, 8000, 100)}
      </div>
      <div className={styles.legend}>
        <b>
          Sample run
          <small>
            {tapes} × {fmt(settings.length / tapes)} m per new set
          </small>
        </b>
        <span>
          <i className={styles.change} />
          Changeover
        </span>
        <span>
          <i className={styles.creel} />
          Creel change
        </span>
        <span>
          <i className={styles.wait} />
          Film wait
        </span>
      </div>
      <Track label="Film line" stops={example.film} />
      <Track label="Tape line" stops={example.tape} />
      <div className={styles.times}>
        <DayAxis />
      </div>
      <div className={styles.results} role="status" aria-atomic="true">
        <div className={styles.headline}>
          <b>Across {repetitions} runs</b>
          <strong>Long-run limit · {capacity.bottleneck}</strong>
        </div>
        <dl>
          {metric("filmOee", "Film line OEE")}
          {metric("tapeOee", "Tape line OEE")}
          {metric("wait", "Tape line wait")}
        </dl>
        {changed && (
          <span className={styles.comparison}>
            Changes vs. starting settings
          </span>
        )}
      </div>
      <details className={styles.notes}>
        <summary>How the 24-hour model works</summary>
        <p>
          <b>What sets the pace?</b>{" "}
          {closeRates
            ? `The lines are within 0.01 m/min of each other. The ${capacity.bottleneck.toLowerCase()} is slightly slower.`
            : `The film line can supply ${capacity.film.toFixed(2)} m of paired film per minute. The tape line can use ${capacity.tape.toFixed(2)} m/min.`}{" "}
          The lower sustained rate limits output. A late delivery can still
          cause a wait.
        </p>
        <p>
          One {fmt(firstSet)} m set is ready to mount. Both films come from one
          line at {speeds.film} m/min. A pair travels together for 60 min. If
          the buffer can cover delivery with two slow changes, the line makes
          two top rolls followed by two bottom rolls. Otherwise it alternates.
        </p>
        <p>
          The tape line runs at {speeds.tape} m/min. Each new pair yields{" "}
          {tapes} × {fmt(settings.length / tapes)} m. Creels can change between
          tapes on the same pair. The counts include each mount (12 min),
          additional tape roll change (3 min) and creel change (40 min). A creel
          is replaced if the next tape would not fit.
        </p>
        <p>
          Typical time is the median. Spread is the extra time to the 90th
          percentile. A shifted lognormal distribution starts at 4 min and
          extends beyond the chart. The timeline shows the first of{" "}
          {repetitions} repeatable runs. Mean OEE assumes ideal speed and no
          scrap. These example settings are independent of the full plant.
        </p>
        <BufferChart buffer={example.buffer} />
      </details>
    </div>
  );
}
