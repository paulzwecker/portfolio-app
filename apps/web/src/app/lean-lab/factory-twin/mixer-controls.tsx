"use client";

import { ArrowRight, Timer } from "lucide-react";
import { Fragment, useState } from "react";
import type { MixerSchedules } from "./mixer-schedule";
import styles from "./mixer-trial.module.css";

type Batch = MixerSchedules["oven"][number];
const stages = ["Prepare", "Mix", "Fill"] as const;
type Stage = (typeof stages)[number];

function describe(stage: Stage, run: Batch) {
  const { fetch, heat, setup, dose, blend, fill, clean } = run;
  switch (stage) {
    case "Prepare":
      return {
        rows: [fetch, heat, setup],
        start: 0,
        end: dose.start,
        tick: 5,
        marker: "Mix starts",
        insight:
          setup.start > 0
            ? `Setup waits ${setup.start} min while the operator fetches material.`
            : dose.start > setup.end
              ? `M1 waits ${dose.start - setup.end} min for the oven.`
              : `Setup takes ${setup.end} min and sets the start time.`,
        rules: [
          "One operator fetches material first. Free operators can set up M1 in parallel.",
          "Setup takes 12 minutes alone or 8 with two operators.",
          heat
            ? "The oven runs unattended. Mixing needs both warm material and a ready mixer."
            : "Recipe A skips preheating. Mixing needs both material and a ready mixer.",
        ],
      };
    case "Mix":
      return {
        rows: [dose, blend],
        start: dose.start,
        end: fill.start,
        tick: 120,
        marker: "Fill starts",
        insight: `The operator is free from minute ${blend.start} while M1 blends.`,
        rules: [
          "One qualified operator dispenses the ingredients.",
          "The mixer then runs automatically. Extra operators cannot speed up the cycle.",
          "Filling starts as soon as the blend is ready.",
        ],
      };
    case "Fill":
      return {
        rows: [fill, clean],
        start: fill.start,
        end: clean.end,
        tick: 15,
        marker: "M1 ready",
        insight: `The batch is filled at minute ${fill.end}. Cleaning keeps M1 busy for another ${clean.end - fill.end} min.`,
        rules: [
          "One operator fills the containers and then cleans M1.",
          "The batch can leave as soon as filling ends.",
          "The next batch must wait until cleaning is complete.",
        ],
      };
  }
}

function Timeline({ view }: { view: ReturnType<typeof describe> }) {
  const { rows, start, end, tick, marker } = view;
  const percent = (minutes: number) => `${(minutes * 100) / (tick * 4)}%`;
  return (
    <div
      className={styles.chart}
      role="group"
      aria-label="Minutes from batch start"
    >
      <span>Minutes</span>
      <div className={styles.scale}>
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n}>{start + n * tick}</span>
        ))}
      </div>
      <div className={styles.grid}>
        <div className={styles.line} style={{ left: percent(end - start) }}>
          <strong>
            {marker} · {end} min
          </strong>
        </div>
      </div>
      {rows.map((row) => {
        if (!row)
          return (
            <Fragment key="Preheat">
              <div className={styles.label}>
                Preheat<small>Bypassed</small>
              </div>
              <div className={styles.skipped} />
            </Fragment>
          );
        const { label, crew } = row;
        const duration = row.end - row.start;
        const resource = crew.length
          ? (crew.length > 1 ? "Operators " : "Operator ") + crew.join(" + ")
          : label === "Preheat"
            ? "Oven"
            : "Automatic";
        return (
          <Fragment key={label}>
            <div className={styles.label}>
              {label}
              <small>{resource}</small>
            </div>
            <div className={styles.track}>
              <div
                className={styles.bar}
                data-machine={!crew.length}
                data-narrow={duration < tick}
                style={{
                  left: percent(row.start - start),
                  width: percent(duration),
                }}
                role="img"
                aria-label={`${label} · ${resource}, minute ${row.start} to ${row.end}`}
              >
                <strong>
                  {duration}
                  <span> min</span>
                </strong>
              </div>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

export function MixerControls({ schedules }: { schedules: MixerSchedules }) {
  const [recipe, setRecipe] = useState<keyof MixerSchedules>("oven");
  const [operators, setOperators] = useState(2);
  const [stage, setStage] = useState<Stage>("Prepare");
  const [rules, setRules] = useState(false);
  const view = describe(stage, schedules[recipe][operators - 1]);
  return (
    <div className={styles.trial}>
      <div className={styles.caption}>
        <span>M1</span>
        <div>
          <h3>Mixer batch</h3>
          <span>Sample schedule</span>
        </div>
      </div>
      <div className={styles.controls}>
        <div role="group" aria-label="Recipe">
          Recipe
          <div className={styles.choices}>
            <button
              type="button"
              aria-pressed={recipe === "direct"}
              onClick={() => setRecipe("direct")}
            >
              A · Direct
            </button>
            <button
              type="button"
              aria-pressed={recipe === "oven"}
              onClick={() => setRecipe("oven")}
            >
              B · Oven
            </button>
          </div>
        </div>
        <div role="group" aria-label="Qualified operators">
          Qualified operators
          <div className={styles.choices}>
            {[1, 2, 3].map((n) => (
              <button
                type="button"
                key={n}
                aria-pressed={operators === n}
                onClick={() => setOperators(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={styles.flow} role="group" aria-label="Batch stage">
        {stages.map((s, i) => (
          <Fragment key={s}>
            {i > 0 && <ArrowRight size={15} aria-hidden="true" />}
            <button
              type="button"
              aria-pressed={stage === s}
              onClick={() => setStage(s)}
            >
              {s}
            </button>
          </Fragment>
        ))}
      </div>
      <div className={styles.mode} role="group" aria-label="Schedule view">
        <button
          type="button"
          aria-pressed={!rules}
          onClick={() => setRules(false)}
        >
          Timeline
        </button>
        <button
          type="button"
          aria-pressed={rules}
          onClick={() => setRules(true)}
        >
          Rules
        </button>
        <span>{view.rows.filter(Boolean).length} active steps</span>
      </div>
      {rules ? (
        <ol className={styles.rules}>
          {view.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
      ) : (
        <Timeline key={stage} view={view} />
      )}
      <div className={styles.insight} role="status" aria-atomic="true">
        <Timer aria-hidden="true" size={17} />
        <span>{view.insight}</span>
      </div>
    </div>
  );
}
