"use client";
import { useState } from "react";
import {
  ArrowRight,
  Box,
  FlaskConical,
  GitBranch,
  Move,
  PackageCheck,
  PackageX,
  RotateCcw,
  Send,
  UserRoundCheck,
} from "lucide-react";
import styles from "./experiments.module.css";

type Point = { x: number; y: number };
const start = [
  { x: 1, y: 1 },
  { x: 7, y: 2 },
  { x: 3, y: 4 },
];
const machines = ["Mixer 2", "Film line 2", "Tape line 2"];
const delta = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const distance = (p: Point[]) => 10 * (delta(p[0], p[1]) + delta(p[1], p[2]));
const cols = 9,
  rows = 6;
const clamp = (n: number, count: number) => Math.max(0, Math.min(count - 1, n));

export function MapTrial() {
  const [items, setItems] = useState(start);
  const [active, select] = useState(1);
  const [drag, setDrag] = useState<number>();
  const [blocked, block] = useState(false);
  function put(index: number, point: Point) {
    const target = { x: clamp(point.x, cols), y: clamp(point.y, rows) };
    const taken = items.some((p, i) => i !== index && delta(p, target) === 0);
    block(taken);
    if (!taken) setItems(items.map((p, i) => (i === index ? target : p)));
  }
  const [a, b, c] = items;
  const metres = distance(items);
  return (
    <>
      <div className={styles.row}>
        <h3>Material route</h3>
        <b className={styles.metric}>{metres} m</b>
        <button
          type="button"
          className={styles.reset}
          aria-label="Reset map"
          onClick={() => {
            setItems(start);
            select(1);
            block(false);
          }}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <div
        className={styles.map}
        onClick={(e) => {
          if (e.target !== e.currentTarget || e.button !== 0) return;
          const r = e.currentTarget.getBoundingClientRect();
          put(active, {
            x: Math.floor(((e.clientX - r.left) * cols) / r.width),
            y: Math.floor(((e.clientY - r.top) * rows) / r.height),
          });
        }}
      >
        <svg viewBox="0 0 9 6" preserveAspectRatio="none" aria-hidden="true">
          <g
            transform="translate(.5 .5)"
            strokeLinecap="round"
            fill="none"
            strokeLinejoin="round"
          >
            <path
              d={`M${a.x} ${a.y} H${b.x} V${b.y} H${c.x} V${c.y}`}
              stroke="#ff6542"
              strokeWidth=".085"
            />
            <path
              className={styles.moving}
              d={`M${a.x} ${a.y} H${b.x} V${b.y} H${c.x} V${c.y}`}
              stroke="#ffe8df"
              strokeWidth=".045"
              strokeDasharray=".09 .35"
            />
          </g>
        </svg>
        {items.map(({ x, y }, i) => (
          <button
            type="button"
            key={i}
            style={{
              left: ((x + 0.5) * 100) / cols + "%",
              top: ((y + 0.5) * 100) / rows + "%",
            }}
            aria-label={
              machines[i] + ", column " + (x + 1) + ", row " + (y + 1)
            }
            aria-pressed={i === active}
            data-drag={drag === i}
            onClick={() => select(i)}
            onKeyDown={(e) => {
              const arrows: Record<string, number[]> = {
                ArrowLeft: [-1, 0],
                ArrowRight: [1, 0],
                ArrowUp: [0, -1],
                ArrowDown: [0, 1],
              };
              const offset = arrows[e.key];
              if (!offset) return;
              e.preventDefault();
              select(i);
              put(i, { x: x + offset[0], y: y + offset[1] });
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              select(i);
              setDrag(i);
              block(false);
            }}
            onPointerMove={(e) => {
              if (drag !== i || !e.currentTarget.hasPointerCapture(e.pointerId))
                return;
              const r = e.currentTarget.parentElement!.getBoundingClientRect();
              put(i, {
                x: Math.floor(((e.clientX - r.left) * cols) / r.width),
                y: Math.floor(((e.clientY - r.top) * rows) / r.height),
              });
            }}
            onLostPointerCapture={() => setDrag(undefined)}
          >
            {["M2", "F2", "T2"][i]}
          </button>
        ))}
      </div>
      <div className={styles.key}>
        Mixer 2 <ArrowRight size={14} /> Film line 2 <ArrowRight size={14} />{" "}
        Tape line 2
      </div>
      <p className={styles.result} role="status">
        <Move size={17} />
        {blocked
          ? "That position is occupied. Choose an empty square."
          : metres === distance(start)
            ? `${machines[active]} selected. Tap a square or use the arrow keys.`
            : `${Math.abs(metres - distance(start))} m ${metres < distance(start) ? "shorter" : "longer"} per trip. Each square is 10 m.`}
      </p>
    </>
  );
}

const paths = [
  {
    name: "Pass",
    state: "Released",
    icon: PackageCheck,
    verb: "Release batch",
    result: "The lab sends its approval. The batch can move to the film line.",
  },
  {
    name: "Suspect",
    state: "On hold",
    icon: PackageX,
    verb: "Hold batch",
    result:
      "The lot is blocked. Quality receives a request to check a second sample.",
  },
];
export function ProcessTrial() {
  const [outcome, setOutcome] = useState(0);
  const [detail, show] = useState(false);
  const route = paths[outcome];
  return (
    <>
      <div className={styles.row}>
        <h3>Lab result</h3>
        <div className={styles.choices} role="group" aria-label="Lab result">
          {paths.map(({ name }, i) => (
            <button
              type="button"
              key={name}
              onClick={() => setOutcome(i)}
              aria-pressed={i === outcome}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.diagram}>
        <button
          type="button"
          aria-expanded={detail}
          className={styles.trigger}
          onClick={() => show(!detail)}
        >
          <FlaskConical size={17} />
          Test sample <span>{detail ? "−" : "+"}</span>
        </button>
        {detail && (
          <div className={styles.checks}>
            <span>
              <Box />
              Collect
            </span>
            <ArrowRight />
            <span>
              <UserRoundCheck />
              Inspect
            </span>
            <ArrowRight />
            <span>
              <Send />
              Report
            </span>
          </div>
        )}
        <div className={styles.decision}>
          <GitBranch size={16} /> In spec?
        </div>
        <div className={styles.branches}>
          {paths.map(({ name, icon: Icon, verb }, i) => (
            <div key={name} data-active={outcome === i}>
              <small>{i ? "No" : "Yes"}</small>
              <div>
                <Icon size={20} />
                {verb}
              </div>
            </div>
          ))}
        </div>
      </div>
      <p role="status" className={styles.result}>
        <span>
          <b>{route.state}. </b>
          {route.result}
        </span>
      </p>
    </>
  );
}
