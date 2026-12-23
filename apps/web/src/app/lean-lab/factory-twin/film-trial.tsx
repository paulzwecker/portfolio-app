"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import {
  filmTrial,
  initialFilm,
  probability,
  repetitions,
  windowMinutes,
} from "./film-model";
import styles from "./film-trial.module.css";

function Distribution({ settings }: { settings: typeof initialFilm }) {
  const { typical, spread } = settings;
  const peak = probability(typical, settings);
  const description = spread
    ? `Triangular distribution from ${typical - spread} to ${typical + spread} minutes, most likely at ${typical} minutes.`
    : `Every changeover takes ${typical} minutes.`;
  return (
    <div role="img" aria-label={description}>
      <div className={styles.bars}>
        <span className={styles.annotation} data-left={typical > 30}>
          {spread ? "Time range" : "Fixed time"}
          <b>
            {spread ? `${typical - spread}–${typical + spread}` : typical} min
          </b>
        </span>
        {Array.from({ length: 61 }, (_, minute) => {
          const chance = probability(minute, settings);
          return (
            <i
              key={minute}
              title={`${minute} min · ${(chance * 100).toFixed(1)}%`}
              style={{ transform: `scaleY(${chance / peak})` }}
            />
          );
        })}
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

function Track({
  label,
  stops,
}: {
  label: string;
  stops: ReturnType<typeof filmTrial>["example"]["film"];
}) {
  const count = stops.filter((s) => s.kind === "change").length;
  return (
    <div className={styles.track}>
      <div>
        <b>{label}</b>
        <span>{count} changes</span>
      </div>
      <div
        className={styles.events}
        role="img"
        aria-label={stops
          .map(
            ({ kind, start, end }) =>
              `${kind === "change" ? "Changeover" : "Waiting for film"} from minute ${Math.round(start)} to ${Math.round(end)}`,
          )
          .join(". ")}
      >
        {stops.map(({ start, end, kind }, i) => (
          <i
            key={i}
            className={kind === "change" ? styles.change : styles.wait}
            title={`${kind === "change" ? "Changeover" : "Waiting for film"} · ${Math.round(start)}–${Math.round(end)} min`}
            style={{
              left: `${(start * 100) / windowMinutes}%`,
              width: `${((end - start) * 100) / windowMinutes}%`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

const baseline = filmTrial(initialFilm);
function difference(next: number, initial: number, digits = 0) {
  const value = Number(next.toFixed(digits)) - Number(initial.toFixed(digits));
  return (value > 0 ? "+" : "") + value.toFixed(digits);
}

export function FilmTrial() {
  const [settings, setSettings] = useState(initialFilm);
  const { example, oee, wait, p90 } = filmTrial(settings);

  const changed =
    settings.length !== initialFilm.length ||
    settings.typical !== initialFilm.typical ||
    settings.spread !== initialFilm.spread;
  function slider(
    field: keyof typeof initialFilm,
    name: string,
    min: number,
    max: number,
    step: number,
  ) {
    const value = settings[field];
    const text =
      field === "length"
        ? value.toLocaleString("en-GB") + " m"
        : (field === "spread" && value > 0 ? "±" : "") + value + " min";
    return (
      <label>
        <span>{name}</span>
        <b>{text}</b>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={name}
          aria-valuetext={text}
          style={{
            backgroundSize: `${(100 * (value - min)) / (max - min)}% 5px, 100% 5px`,
          }}
          onChange={(e) =>
            setSettings({ ...settings, [field]: e.currentTarget.valueAsNumber })
          }
        />
      </label>
    );
  }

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
        {slider("typical", "Typical changeover", 12, 48, 1)}
        {slider("spread", "Time spread", 0, 11, 1)}
        {slider("length", "Paper length", 500, 2000, 100)}
      </div>
      <div className={styles.legend}>
        <b>Sample run</b>
        <span>
          <i className={styles.change} />
          Changeover
        </span>
        <span>
          <i className={styles.wait} />
          Waiting for film
        </span>
      </div>
      <Track label="Film line" stops={example.film} />
      <Track label="Tape line" stops={example.tape} />
      <div className={styles.times}>
        <div className={styles.axis}>
          <span>0 h</span>
          <span>3 h</span>
          <span>6 h</span>
          <span>9 h</span>
          <span>12 h</span>
        </div>
      </div>
      <div className={styles.results} role="status" aria-atomic="true">
        <b>Across {repetitions} runs</b>
        {changed && (
          <span className={styles.comparison}> vs. starting settings</span>
        )}
        <dl>
          <div>
            <dt>Film line OEE</dt>
            <dd>
              {oee.toFixed(1)}
              <small>%</small>
              <span className={styles.delta}>
                {changed ? difference(oee, baseline.oee, 1) + " pp" : " "}
              </span>
            </dd>
          </div>
          <div>
            <dt>Tape line wait</dt>
            <dd>
              {Math.round(wait)} <small>min</small>
              <span className={styles.delta}>
                {changed ? difference(wait, baseline.wait) + " min" : " "}
              </span>
            </dd>
          </div>
          <div>
            <dt>Wait at P90</dt>
            <dd>
              {Math.round(p90)} <small>min</small>
              <span className={styles.delta}>
                {changed ? difference(p90, baseline.p90) + " min" : " "}
              </span>
            </dd>
          </div>
        </dl>
      </div>
      <details className={styles.notes}>
        <summary>How the 12-hour model works</summary>
        <p>
          Each paper roll yields one film roll at 24 m/min. Change times follow
          a triangular distribution with the selected range. A top and bottom
          roll travel together for 60 minutes.
        </p>
        <p>
          The tape line starts with two 1,000 m pairs, runs at 11 m/min and
          takes 12 minutes to change a pair. It waits when the next pair has yet
          to arrive.
        </p>
        <p>
          The timeline shows the first run. The same random draws repeat for
          each setting. OEE and waiting time are averages. At least 90% of runs
          wait no longer than the P90 value, rounded to minutes.
        </p>
        <p>
          In this example, the film line runs at ideal speed with no scrap. OEE
          is the share of time spent coating, including partial rolls. The
          plant’s reference week uses released rolls and a full production
          schedule. Changes in OEE are shown in percentage points (pp).
        </p>
      </details>
    </div>
  );
}
