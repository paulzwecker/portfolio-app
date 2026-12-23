"use client";

import { useState } from "react";
import styles from "./twin.module.css";

type Week = {
  staffWait: number;
  area: number;
  orders: number;
  onTime: number;
};

export function StaffingTrial({ runs }: { runs: Week[] }) {
  const [extra, setExtra] = useState(0);
  const week = runs[extra];
  const baseline = runs[0];
  return (
    <div className={styles.experiment}>
      <fieldset>
        <legend>Extra operators per shift</legend>
        <div className={styles.choices}>
          {runs.map((_, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={i === extra}
              onClick={() => setExtra(i)}
            >
              {i ? "+" + i : "Baseline"}
            </button>
          ))}
        </div>
      </fieldset>
      <div role="status" aria-atomic="true">
        <dl>
          <div className={styles.wait}>
            <dt>Waiting for staff</dt>
            <dd>
              {week.staffWait} min
              <div className={styles.track} aria-hidden="true">
                <div
                  style={{
                    width: (100 * week.staffWait) / baseline.staffWait + "%",
                  }}
                />
              </div>
            </dd>
          </div>
          <div>
            <dt>Released slit tape</dt>
            <dd>{week.area.toLocaleString("en-GB")} m²</dd>
          </div>
          <div>
            <dt>Orders on time and in full</dt>
            <dd>
              {week.onTime} of {week.orders}
            </dd>
          </div>
        </dl>
        <p className={styles.finding}>
          {extra === 0
            ? "Try adding one operator. How much waiting time can you save?"
            : extra === 1
              ? "The queue is unchanged. What happens with a second operator?"
              : `The crew saves ${baseline.staffWait - week.staffWait} minutes of waiting. Output and on-time orders stay the same.`}
        </p>
      </div>
    </div>
  );
}

type Load = { m1: number; m2: number };

export function CapacityTrial({ runs }: { runs: Load[] }) {
  const [moved, setMoved] = useState(0);
  const { m1, m2 } = runs[moved];
  const scale = Math.max(110, ...runs.flatMap(({ m1, m2 }) => [m1, m2]));
  return (
    <div className={styles.experiment}>
      <label className={styles.range}>
        <span>
          Weekly H2 lots moved <b>{moved}</b>
        </span>
        <input
          type="range"
          min={0}
          max={runs.length - 1}
          value={moved}
          onChange={(event) => setMoved(event.currentTarget.valueAsNumber)}
          aria-label="Weekly H2 lots moved from Mixer 2 to Mixer 1"
        />
      </label>
      <div role="status" aria-atomic="true">
        <dl>
          {[m2, m1].map((load, index) => (
            <div className={styles.load} key={index} data-over={load > 100}>
              <dt>Mixer {2 - index}</dt>
              <dd>
                {load.toFixed(1)}%
                <div className={styles.track} aria-hidden="true">
                  <div style={{ width: (100 * load) / scale + "%" }} />
                  <i style={{ left: 10000 / scale + "%" }} />
                </div>
              </dd>
            </div>
          ))}
        </dl>
        <p className={styles.finding}>
          {m2 > 100
            ? "Mixer 2 needs more hours than it has. Move another lot to Mixer 1."
            : `Both mixers are within capacity. Mixer ${m1 > m2 ? 1 : 2} now has the higher load.`}
        </p>
      </div>
    </div>
  );
}
