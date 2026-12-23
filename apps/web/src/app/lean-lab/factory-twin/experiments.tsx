"use client";
import { useState } from "react";
import {
  ArrowRight,
  Box,
  FlaskConical,
  Gauge,
  GitBranch,
  Move,
  PackageCheck,
  PackageX,
  RotateCcw,
  Send,
  UserRoundCheck,
} from "lucide-react";
import styles from "./experiments.module.css";

type Load = { m1: number; m2: number };

export function CapacityTrial({ runs }: { runs: Load[] }) {
  const [moved, setMoved] = useState(0);
  const { m1, m2 } = runs[moved];
  return (
    <>
      <div className={styles.row}>
        <h3>Annual capacity</h3>
        <button
          type="button"
          className={styles.reset}
          onClick={() => setMoved(0)}
          aria-label="Reset capacity"
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <div className={styles.meters}>
        {[m2, m1].map((load, i) => {
          const baseline = i ? runs[0].m1 : runs[0].m2;
          return (
            <div
              key={i}
              className={styles.meter}
              role="img"
              aria-label={`Mixer ${2 - i} · ${load.toFixed(1)}% booked`}
            >
              <svg viewBox="0 0 180 106" aria-hidden="true">
                <path
                  d="M17 92a73 73 0 0 1 146 0"
                  stroke="var(--line)"
                  strokeWidth="13"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M17 92a73 73 0 0 1 146 0"
                  pathLength="120"
                  stroke={load > 100 ? "var(--accent)" : "var(--ink)"}
                  className={styles.gauge}
                  style={{ strokeDasharray: `${load} 120` }}
                  strokeWidth="13"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M142 62l22 -13"
                  stroke="var(--strong)"
                  strokeWidth="2"
                />
                <text
                  x="90"
                  y="69"
                  fill="var(--ink)"
                  textAnchor="middle"
                  fontSize="26"
                  fontWeight="650"
                  letterSpacing="-1.3"
                >
                  {load.toFixed(1)}%
                </text>
                <text
                  x="90"
                  y="89"
                  fill="var(--muted)"
                  textAnchor="middle"
                  fontSize="13"
                >
                  Mixer {2 - i}
                </text>
              </svg>
              <span>
                {load > 100
                  ? "Over capacity"
                  : load === baseline
                    ? "Available"
                    : "Within capacity"}
              </span>
            </div>
          );
        })}
      </div>
      <label className={styles.range}>
        <span>
          Weekly H2 lots moved <b>{moved}</b>
        </span>
        <input
          type="range"
          min={0}
          max={runs.length - 1}
          value={moved}
          onChange={(e) => setMoved(e.currentTarget.valueAsNumber)}
          aria-label="Weekly H2 lots moved from Mixer 2 to Mixer 1"
          aria-valuetext={`${moved} moved. Mixer 2 at ${m2.toFixed(1)}%. Mixer 1 at ${m1.toFixed(1)}%.`}
        />
        <small>
          <span>Mixer 2</span>
          <ArrowRight aria-hidden="true" size={16} />
          <span>Mixer 1</span>
        </small>
      </label>
      <p className={styles.result} role="status">
        <Gauge size={18} />
        {m2 > 100
          ? "Mixer 2 needs more hours than it has. Move another lot to Mixer 1."
          : `Both mixers are within capacity. Mixer ${m1 > m2 ? 1 : 2} now has the higher load.`}
      </p>
    </>
  );
}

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
