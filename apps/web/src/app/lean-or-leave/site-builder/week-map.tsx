import { useEffect, useId, useMemo, useState } from "react";
import {
  ChevronsLeft,
  ChevronsRight,
  FlaskConical,
  Forklift,
  Package,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { clock, duration } from "./batch-engine";
import { clamp, project } from "./geometry";
import {
  isMachine,
  names,
  type Asset,
  type Box,
  type Point,
  type Site,
} from "./model";
import {
  WEEK,
  type WeekEvent,
  type EventKind,
  type WeekResult,
} from "./week-model";
import { icons } from "./symbols";
import "./week-map.css";

const size = { width: 1000, height: 410 };
const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const structural = (a: Asset) =>
  a.kind === "hall" || a.kind === "road" || a.kind === "wall";
const center = (a: Box) => ({ x: a.x + a.width / 2, y: a.y + a.height / 2 });

function projection(assets: Asset[], focus: Asset[], zoom?: Asset) {
  const area = focus.length ? focus : assets;
  const x = Math.min(...area.map((a) => a.x));
  const y = Math.min(...area.map((a) => a.y));
  const w = Math.max(...area.map((a) => a.x + a.width)) - x;
  const h = Math.max(...area.map((a) => a.y + a.height)) - y;
  const scale = Math.min(
    (size.width - 64) / Math.max(w, 1),
    (size.height - 56) / Math.max(h, 1),
  );
  const c = zoom
    ? { ...center(zoom), scale: scale * 2.15 }
    : { x: x + w / 2, y: y + h / 2, scale };
  const boxes = new Map<string, Box>();
  for (const a of assets) {
    boxes.set(a.id, {
      ...project(a, c, size),
      width: a.width * c.scale,
      height: a.height * c.scale,
    });
  }
  return boxes;
}

function Background({ asset, box }: { asset: Asset; box: Box }) {
  if (asset.kind === "hall")
    return (
      <g>
        <rect
          {...box}
          fill="var(--paper)"
          stroke="var(--rule)"
          strokeWidth={2}
          rx="3"
        />
        {box.width > 125 && box.y > 26 && (
          <g transform={`translate(${box.x},${box.y - 23})`}>
            <rect
              width={Math.min(190, box.width)}
              height={24}
              rx={3}
              fill="var(--silver)"
            />
            <text x="8" y="16" fill="white" fontSize="13" fontWeight="650">
              {asset.name.slice(
                0,
                Math.floor(Math.min(190, box.width) / 8) - 2,
              )}
            </text>
          </g>
        )}
      </g>
    );
  if (asset.kind === "wall") return <rect {...box} fill="var(--technical)" />;
  const { x, y, width: w, height: h } = box;
  return (
    <g>
      <rect {...box} fill="var(--rule)" />
      <path
        d={
          w > h
            ? "M" + x + " " + (y + h / 2) + "h" + w
            : "M" + (x + w / 2) + " " + y + "v" + h
        }
        stroke="#fff"
        strokeWidth={1.6}
        strokeDasharray="9 7"
      />
    </g>
  );
}

// A fixed return and a repositioning trip are both empty. Samples and
// some direct transfers carry no unit count.
const emptyTrip = (event: WeekEvent) =>
  event.kind === "move" && event.units === 0;

// Only the origin, destination and timing are observed. The arc is a
// schematic connection, not a reconstruction of actual roads.
function Movement({
  from,
  to,
  fraction,
  event,
  label,
}: {
  from: Point;
  to: Point;
  fraction: number;
  event: WeekEvent;
  label: string;
}) {
  const sample = event.kind === "sample";
  const empty = emptyTrip(event);
  const stroke = empty ? "var(--technical)" : sample ? "#70499c" : "#e5552f";
  const lift = Math.min(
    sample ? 160 : 65,
    Math.hypot(to.x - from.x, to.y - from.y) * (sample ? 0.42 : 0.28),
  );
  const middle = (from.y + to.y) / 2;
  const control = {
    x: (from.x + to.x) / 2,
    // Keep an empty return clear of a simultaneous delivery on this route.
    y: empty
      ? Math.min(size.height - 14, middle + lift)
      : Math.max(-Math.min(from.y, to.y) * 0.45, middle - lift),
  };
  const t = fraction,
    s = 1 - t;
  const x = from.x * s * s + 2 * s * t * control.x + to.x * t * t;
  const y = from.y * s * s + 2 * s * t * control.y + to.y * t * t;
  const Icon = empty ? Forklift : sample ? FlaskConical : Package;
  return (
    <g role="img" aria-label={label} pointerEvents="none">
      <title>{label}</title>
      <path
        d={`M${from.x} ${from.y}Q${control.x} ${control.y} ${to.x} ${to.y}`}
        fill="none"
        stroke={empty ? "var(--muted)" : stroke}
        strokeWidth={empty ? 1.5 : 2.5}
        strokeDasharray={empty ? "5 7" : sample ? "3 6" : "9 5"}
      />
      <circle
        cx={x}
        cy={y}
        r={14}
        fill={stroke}
        stroke="#fff"
        strokeWidth={2}
      />
      <g
        transform={`translate(${x} ${y}) scale(${empty && to.x < from.x ? -1 : 1} 1)`}
      >
        <Icon x={-9} y={-9} width={18} height={18} stroke="white" />
      </g>
    </g>
  );
}

const styles = {
  work: ["Production", "#087568"],
  setup: ["Setup / cleaning", "#3174a4"],
  blocked: ["Blocked", "#bf481c"],
  staff: ["Short-staffed", "#976600"],
  closed: ["Scheduled break", "var(--technical)"],
  lab: ["Lab", "#70499c"],
  move: ["Transport", "#bf481c"],
  storage: ["Storage", "#3174a4"],
  thaw: ["Thawing area", "#3174a4"],
  wait: ["Wait", "#976600"],
  handling: ["Roll handling", "#346577"],
  sample: ["Sample", "#70499c"],
  loss: ["Loss", "#ae2d42"],
  idle: ["Idle", "var(--technical)"],
} as const satisfies Record<EventKind | "idle", readonly [string, string]>;
const phases = {
  empty: "Empty approach",
  loaded: "Loaded trip",
  pickup: "Pickup",
  dropoff: "Drop-off",
};
function eventStatus(event?: WeekEvent): readonly [string, string] {
  if (!event) return styles.idle;
  if (event.maintenance) return ["Maintenance", styles.blocked[1]];
  if (event.kind === "closed" && event.label.endsWith("Technical stop"))
    return ["Technical stop", styles.blocked[1]];
  if (event.signal || event.label.startsWith("Notification ·"))
    return ["Signal", styles.lab[1]];
  if (event.transportPhase)
    return [
      phases[event.transportPhase],
      emptyTrip(event) ? "var(--technical)" : styles.move[1],
    ];
  if (emptyTrip(event)) return ["Empty return", "var(--technical)"];
  if (event.stopIndex !== undefined) return ["Defect cut", styles.blocked[1]];
  return styles[event.kind];
}
const priority: EventKind[] = [
  "work",
  "setup",
  "lab",
  "thaw",
  "storage",
  "blocked",
  "staff",
  "closed",
  "wait",
  "move",
  "sample",
  "loss",
];
const atTime = (e: WeekEvent, t: number) =>
  e.start <= t && (t < e.end || (e.start === e.end && t === e.start));

// A trip interrupted by a closed shift resumes at its last position.
export function tripProgress(e: WeekEvent, time: number) {
  const start = e.progressStart ?? 0;
  return (
    start +
    ((e.progressEnd ?? 1) - start) *
      clamp((time - e.start) / (e.end - e.start), 0, 1)
  );
}

function usage(events: WeekEvent[], from: number) {
  // Busy share of calendar time, even if several orders report the same interval.
  let busy = 0,
    end = from;
  for (const e of events)
    if (e.kind === "work" && e.stopIndex === undefined && !e.signal) {
      busy += Math.max(
        0,
        Math.min(from + WEEK, e.end) - Math.max(end, e.start),
      );
      end = Math.max(end, e.end);
    }
  return Math.round((100 * busy) / WEEK);
}
function indexWeek(site: Site, run: WeekResult, from: number) {
  const until = from + WEEK;
  const trips: WeekEvent[] = [];
  const events = new Map<string, WeekEvent[]>();
  const points = new Set<number>([from, until]);
  const focus = new Set<string>();
  for (const e of run.events) {
    if (e.start >= until || e.end < from || (e.end === from && e.start < from))
      continue;
    if (
      (e.kind === "move" || e.kind === "sample") &&
      e.from &&
      e.to &&
      e.end > e.start
    )
      trips.push(e);
    const list = events.get(e.assetId) ?? [];
    list.push(e);
    events.set(e.assetId, list);
    if (e.start >= from) points.add(e.start);
    if (e.end <= until) points.add(e.end);
    focus.add(e.assetId);
    if (e.from) focus.add(e.from);
    if (e.to) focus.add(e.to);
  }
  const times = [...points].sort((a, b) => a - b);
  const stations = site.assets.filter(
    (a) => !structural(a) && (isMachine(a) || focus.has(a.id)),
  );
  const utilization = new Map(
    stations.map((a) => [a.id, usage(events.get(a.id) ?? [], from)]),
  );
  const places = site.assets.filter((a) => structural(a));
  const other = site.assets.filter(
    (a) => !structural(a) && !isMachine(a) && !focus.has(a.id),
  );
  const choices = stations.filter((a) => focus.has(a.id));
  const first =
    choices.find(
      (a) =>
        isMachine(a) &&
        events.get(a.id)?.some((e) => atTime(e, from) && e.kind === "work"),
    ) ??
    choices.find((a) => isMachine(a)) ??
    choices[0] ??
    stations[0];
  const hasReturns = trips.some((e) => emptyTrip(e) && !e.transportPhase);
  const hasApproaches = trips.some((e) => e.transportPhase === "empty");
  return {
    events,
    times,
    stations,
    places,
    utilization,
    first,
    other,
    hasReturns,
    hasApproaches,
    trips,
  };
}
function activeAt(
  events: WeekEvent[],
  time: number,
  opening = 0,
  focus?: WeekEvent,
) {
  const active = events.filter((e) => atTime(e, time));
  const main =
    focus && active.includes(focus)
      ? focus
      : active.reduce<WeekEvent | undefined>(
          (best, e) =>
            !best || priority.indexOf(e.kind) < priority.indexOf(best.kind)
              ? e
              : best,
          undefined,
        );
  const progress =
    main && main.end > main.start ? tripProgress(main, time) : undefined;
  const slots = active.reduce(
    (count, e) =>
      count + (e.kind === "storage" || e.kind === "thaw" ? (e.units ?? 0) : 0),
    opening,
  );
  return { main, slots, active, progress };
}
type Status = ReturnType<typeof activeAt>;
function stationColor(pct: number) {
  return pct >= 75
    ? "var(--silver)"
    : pct >= 50
      ? "var(--technical)"
      : pct >= 25
        ? "#949eac"
        : pct > 0
          ? "#c4cbd7"
          : "#e6e9ee";
}

function Station({
  asset: a,
  box,
  selected,
  pct,
  status,
  capacity,
  choose,
}: {
  asset: Asset;
  box: Box;
  selected: boolean;
  pct?: number;
  status: Status;
  capacity?: number;
  choose: () => void;
}) {
  const Icon = icons[a.kind];
  const [label, color] = eventStatus(status.main);
  const heat = pct !== undefined;
  const state = heat
    ? pct + " %"
    : capacity !== undefined
      ? status.slots + " / " + capacity
      : a.kind === "rewinder" && status.main?.kind === "work"
        ? "Rework"
        : label;
  const title = names[a.kind] + " · " + a.name + " · " + state;
  const c = heat ? stationColor(pct) : color;
  const bg = heat ? c : status.main ? c : "var(--inset)";
  const ink = heat
    ? pct < 50
      ? "#16191f"
      : "white"
    : status.main
      ? "white"
      : "var(--muted)";
  const w = Math.max(2, box.width),
    h = Math.max(2, box.height);
  const detail = h > 31 && w > state.length * 6.5 + 6;
  const art = h >= 62 && w > 50;
  const machine = isMachine(a);
  const titleY = h / 2 + (detail ? -2 : 5) + (art ? 13 : 0);
  const max = Math.floor((w - 3) / 8);
  const name =
    w - 4 >= a.name.length * 7.3
      ? a.name
      : max >= 4
        ? a.name.slice(0, max - 1) + "…"
        : "";
  const text = heat && !detail ? state : name;
  const iconSize = Math.min(21, w - 5, h - 5);
  return (
    <g
      transform={`translate(${box.x} ${box.y})`}
      className="wmap-station"
      onClick={choose}
      role="button"
      aria-label={title}
      aria-pressed={selected}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          choose();
        }
      }}
    >
      <title>{title}</title>
      <rect
        width={w}
        height={h}
        rx={Math.min(5, w / 5)}
        fill={bg}
        stroke={selected ? "#ff7249" : status.main ? c : "var(--rule)"}
        strokeWidth={selected ? 3 : 1.2}
      />
      {art && (
        <Icon
          x={w / 2 - 11}
          y={h / 2 - 27}
          width={22}
          height={22}
          stroke={ink}
        />
      )}
      {text && w > 18 && h > 13 ? (
        <text
          x={w / 2}
          y={titleY}
          fill={ink}
          textAnchor="middle"
          fontSize={Math.min(15, (w - 2) / (text.length * 0.62))}
          fontWeight="750"
        >
          {text}
        </text>
      ) : (
        iconSize > 8 && (
          <Icon
            x={(w - iconSize) / 2}
            y={(h - iconSize) / 2}
            width={iconSize}
            height={iconSize}
            stroke={ink}
          />
        )
      )}
      {detail && (
        <text
          x={w / 2}
          y={titleY + 15}
          fill={ink}
          textAnchor="middle"
          fontSize={12}
          fontWeight="600"
        >
          {state}
        </text>
      )}
      {!heat &&
        machine &&
        status.progress !== undefined &&
        w > 10 &&
        h > 10 && (
          <g>
            <rect
              y={h - 4.5}
              x={3}
              width={w - 6}
              height={2.5}
              fill="#ffffff38"
              rx={1.25}
            />
            <rect
              y={h - 4.5}
              x={3}
              width={(w - 6) * status.progress}
              height={2.5}
              fill="#ffd7a8"
              rx={1.25}
            />
          </g>
        )}
      {capacity !== undefined && capacity > 0 && status.slots > 0 && (
        <rect
          y={h - 4}
          x={2}
          width={Math.max(0, w - 4) * Math.min(1, status.slots / capacity)}
          height={3}
          rx={1.5}
          fill="#b9e8ff"
        />
      )}
    </g>
  );
}
type Props = {
  site: Site;
  run: WeekResult;
  minute: number;
  initialStation?: string;
  week?: number;
  focus?: WeekEvent;
  seek: (t: number) => void;
};

export function WeekMap({
  site,
  run,
  minute,
  seek,
  initialStation,
  week = 1,
  focus,
}: Props) {
  const from = (week - 1) * WEEK,
    until = from + WEEK;
  const [picked, pick] = useState(initialStation ?? "");
  const [heat, setHeat] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [playing, play] = useState(false);
  const [speed, pace] = useState(1000);
  const pattern = useId();
  const {
    events,
    times,
    stations,
    places,
    utilization,
    first,
    other,
    hasReturns,
    hasApproaches,
    trips,
  } = useMemo(() => indexWeek(site, run, from), [site, run, from]);
  const station = stations.find((a) => a.id === picked) ?? first;
  const boxes = useMemo(
    () => projection(site.assets, stations, zoom ? station : undefined),
    [site.assets, stations, zoom, station],
  );
  const t = clamp(minute, from, until);
  const running = playing && t < until;
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(
      () => seek(Math.min(until, t + speed / 600)),
      100,
    );
    return () => window.clearTimeout(id);
  }, [running, t, speed, seek, until]);
  const jump = (n: number) => {
    play(false);
    seek(clamp(n, from, until));
  };
  const next = times.find((point) => point > t);
  const previous = times.findLast((point) => point < t);
  const states = new Map(
    stations.map((a) => [
      a.id,
      activeAt(events.get(a.id) ?? [], t, run.opening?.[a.id], focus),
    ]),
  );
  const controls = station ? states.get(station.id) : undefined;
  const selected = controls?.main;
  const lots = useMemo(
    () => new Map(run.lots.map((l) => [l.id, l])),
    [run.lots],
  );
  const lot =
    selected && !selected.maintenance ? lots.get(selected.lotId) : undefined;
  const supportActivity = (e: WeekEvent) => {
    if (e.maintenance) return "Maintenance";
    if (lots.has(e.lotId)) return;
    if (e.lotId.startsWith("KB.")) return "Kanban";
    if (e.lotId.startsWith("NA.")) return "Rework";
  };
  const activity = selected && supportActivity(selected);
  const eventLabel = (e: WeekEvent) => {
    const support = supportActivity(e);
    if (e.transportPhase) {
      const stationName = (id?: string) =>
        stations.find((s) => s.id === id)?.name ?? id;
      const path =
        e.from && e.to
          ? stationName(e.from) + " → " + stationName(e.to)
          : stationName(e.assetId);
      return [support, e.resource, e.driverId, eventStatus(e)[0], path]
        .filter(Boolean)
        .join(" · ");
    }
    if (emptyTrip(e)) {
      const dropoff = stations.find((s) => s.id === e.from);
      return (
        (support ? support + " · " : "") +
        (e.resource ?? "Vehicle") +
        " returning empty" +
        (dropoff ? " after delivery to " + dropoff.name : "")
      );
    }
    return support && !e.label.includes(support)
      ? support + " · " + e.label
      : e.label;
  };
  const stationNext = station
    ? events.get(station.id)?.find((e) => e.start > t && e.start < until)
    : undefined;
  const capacity = (a: Asset) =>
    a.kind === "room" || a.kind === "freezer" ? run.capacity[a.id] : undefined;
  const limit = station ? capacity(station) : undefined;
  const day = Math.min(6, Math.floor((t - from) / 1440));
  const shift = Math.floor(t / 480);
  const moves = trips.filter((e) => atTime(e, t));
  const status = eventStatus(selected);
  const progress = controls?.progress;
  return (
    <section className="wmap" aria-label="Plant map over time">
      <header>
        <div>
          <b>{clock(t)}</b>
          <span>
            {t === until
              ? "Week complete"
              : ["Early shift", "Late shift", "Night shift"][shift % 3]}
          </span>
        </div>
        <div className="wmap-modes">
          <button aria-pressed={!heat} onClick={() => setHeat(false)}>
            Status
          </button>
          <button aria-pressed={heat} onClick={() => setHeat(true)}>
            Utilisation
          </button>
        </div>
      </header>
      <div className="wmap-area">
        <svg
          viewBox={`0 0 ${size.width} ${size.height}`}
          aria-label="Equipment and transport"
        >
          <defs>
            <pattern
              id={pattern}
              width={16}
              height={16}
              patternUnits="userSpaceOnUse"
            >
              <circle cx="2" cy="2" r="1" fill="var(--ink)" opacity=".13" />
            </pattern>
          </defs>
          {places.map((a) => (
            <Background key={a.id} asset={a} box={boxes.get(a.id)!} />
          ))}
          <rect width="100%" height="100%" fill={"url(#" + pattern + ")"} />
          {other.map((a) => {
            const { x, y, width, height } = boxes.get(a.id)!;
            const Icon = icons[a.kind];
            const n = Math.min(width - 4, height - 4, 17);
            return (
              <g key={a.id}>
                <title>{names[a.kind] + " · " + a.name}</title>
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  rx={4}
                  fill="var(--inset)"
                  stroke="var(--rule)"
                />
                {n > 6 && (
                  <Icon
                    x={x + (width - n) / 2}
                    y={y + (height - n) / 2}
                    width={n}
                    height={n}
                    stroke="var(--muted)"
                  />
                )}
              </g>
            );
          })}
          {stations.map((a) => (
            <Station
              key={a.id}
              asset={a}
              box={boxes.get(a.id)!}
              selected={a === station}
              status={states.get(a.id)!}
              choose={() => pick(a.id)}
              capacity={capacity(a)}
              pct={heat && isMachine(a) ? utilization.get(a.id) : undefined}
            />
          ))}
          {moves.map((e, i) => {
            const from = boxes.get(e.from!),
              to = boxes.get(e.to!);
            return (
              from &&
              to && (
                <Movement
                  key={i}
                  from={center(from)}
                  to={center(to)}
                  fraction={tripProgress(e, t)}
                  event={e}
                  label={eventLabel(e) + " · " + e.lotId}
                />
              )
            );
          })}
        </svg>
        <button
          title={zoom ? "Show all equipment" : "Zoom in on selected station"}
          aria-pressed={zoom}
          disabled={!station}
          onClick={() => setZoom(!zoom)}
        >
          {zoom ? <ZoomOut size={17} /> : <ZoomIn size={17} />}
        </button>
      </div>
      <div className="wmap-legend">
        {heat ? (
          <>
            <span className="wmap-ramp" /> Production by machine · 0 to 100% of
            the week
          </>
        ) : (
          <>
            {(["work", "setup", "wait", "blocked", "lab", "idle"] as const).map(
              (key) => (
                <span key={key}>
                  <i style={{ background: styles[key][1] }} />
                  {styles[key][0]}
                </span>
              ),
            )}
          </>
        )}
        <span>
          <Package size={14} color="var(--action)" /> Material
        </span>
        {hasApproaches && (
          <span>
            <Forklift size={15} /> Empty approach to next pickup
          </span>
        )}
        {hasReturns && (
          <span>
            <Forklift size={15} /> Empty return · fixed travel time
          </span>
        )}
      </div>
      <div className="wmap-controls">
        <div className="wmap-transport">
          <button
            aria-label="Previous shift"
            title="Previous shift"
            disabled={t <= from}
            onClick={() => jump((Math.ceil(t / 480) - 1) * 480)}
          >
            <ChevronsLeft size={18} />
          </button>
          <button
            aria-label="Previous event"
            title="Previous event"
            disabled={previous === undefined}
            onClick={() => jump(previous!)}
          >
            <SkipBack size={16} />
          </button>
          <button
            className="wmap-play"
            aria-label={running ? "Pause" : "Play week"}
            title={running ? "Pause" : "Play week"}
            onClick={() => {
              if (t === until) seek(from);
              play(!running);
            }}
          >
            {running ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
          </button>
          <button
            aria-label="Next event"
            title="Next event"
            disabled={next === undefined}
            onClick={() => jump(next!)}
          >
            <SkipForward size={16} />
          </button>
          <button
            aria-label="Next shift"
            title="Next shift"
            disabled={t === until}
            onClick={() => jump((shift + 1) * 480)}
          >
            <ChevronsRight size={18} />
          </button>
          <select
            aria-label="Playback speed"
            value={speed}
            onChange={(e) => pace(Number(e.target.value))}
          >
            {[1, 10, 100, 1000, 7200].map((rate) => (
              <option key={rate} value={rate}>
                {rate.toLocaleString("en-GB")}×
              </option>
            ))}
          </select>
        </div>
        <div className="wmap-track">
          <input
            aria-label="Time in week"
            min={from}
            max={until}
            step="1"
            value={Math.floor(t)}
            aria-valuetext={clock(t)}
            type="range"
            onChange={(e) => jump(Number(e.target.value))}
          />
          <div>
            {dayNames.map((name, i) => (
              <button
                key={i}
                aria-pressed={day === i}
                title={name + " 06:00"}
                onClick={() => jump(from + i * 1440)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
      {station && (
        <div className="wmap-inspect">
          <div className="wmap-select">
            <select
              aria-label="Station on map"
              value={station.id}
              onChange={(e) => pick(e.target.value)}
            >
              {stations.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {names[a.kind]}
                </option>
              ))}
            </select>
            <strong style={{ color: status[1] }}>
              {selected?.kind === "work" && activity === "Rework"
                ? "Rework"
                : status[0]}
            </strong>
            {isMachine(station) && (
              <span>
                {utilization.get(station.id)} % of the week in{" "}
                {station.kind === "rewinder" ? "Rework" : "Production"}
              </span>
            )}
            {limit !== undefined && (
              <span>
                {controls?.slots} of {limit} slots reserved
              </span>
            )}
          </div>
          <div className="wmap-event">
            {selected ? (
              <>
                <b>
                  {emptyTrip(selected) || selected.transportPhase
                    ? eventLabel(selected)
                    : selected.label}{" "}
                  · {selected.lotId}
                </b>
                <span>
                  {lot?.product ??
                    (activity === "Rework"
                      ? "Rework from roll stock"
                      : activity === "Kanban"
                        ? "Kanban replenishment"
                        : (selected.resource ?? activity))}{" "}
                  {(selected.itemId || selected.itemIds?.length) &&
                    " · " + (selected.itemIds?.join(", ") ?? selected.itemId)}
                </span>
                <span>
                  {clock(selected.start)} – {clock(selected.end)} ·{" "}
                  {duration(selected.end - selected.start)}{" "}
                  {progress !== undefined &&
                    " · " + Math.floor(progress * 100) + " %"}
                </span>
                {progress !== undefined && (
                  <progress value={progress} max={1} aria-label="Progress" />
                )}
                {!selected.driverId && !!selected.crew?.length && (
                  <span>Team · {selected.crew.join(", ")}</span>
                )}
                {!!controls && controls.active.length > 1 && (
                  <span>
                    Other activities ·{" "}
                    {controls.active
                      .filter((e) => e !== selected)
                      .slice(0, 3)
                      .map((e) => {
                        const support = supportActivity(e);
                        return support && !e.maintenance
                          ? support + " " + e.lotId
                          : e.lotId;
                      })
                      .join(", ")}
                    {controls.active.length > 4 && " …"}
                  </span>
                )}
              </>
            ) : (
              <span>No activity in progress</span>
            )}
            {stationNext && (
              <button onClick={() => jump(stationNext.start)}>
                Go to {clock(stationNext.start)} · {eventLabel(stationNext)} →
              </button>
            )}
          </div>
        </div>
      )}
      <footer>
        Schematic connections ·{" "}
        {moves.length
          ? moves
              .slice(0, 3)
              .map((e) => eventLabel(e) + " (" + e.lotId + ")")
              .join(" · ")
          : "No movement"}
      </footer>
    </section>
  );
}
