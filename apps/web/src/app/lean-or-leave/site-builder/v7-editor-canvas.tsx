import { Fragment, useEffect, useId, useRef, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Clock3,
  Factory,
  Flag,
  GitBranch,
  GitFork,
  GitMerge,
  Layers,
  Link2,
  Mail,
  Minus,
  Move,
  Plus,
  Settings2,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { Point } from "./model";
import type {
  ProcessBlock,
  ProcessGroup,
  ProcessKind,
  ProcessStep,
} from "./process-v7";
import { conditions } from "./v7-editor-fields";
import { DiagramViewport } from "./diagram-viewport";
import {
  diagramLayout,
  type GroupFrame,
  type Projection,
  type Tile,
} from "./v7-editor-layout";

export const kinds: Record<ProcessKind, [string, LucideIcon, string]> = {
  activity: ["Activity", Settings2, "Process or set up"],
  transport: ["Transport", Truck, "Move material"],
  message: ["Notification", Mail, "Send information"],
  decision: ["Decision", GitBranch, "Choose the yes or no path"],
  wait: ["Wait", Clock3, "Wait for time or a signal"],
  split: ["Fork", GitFork, "Start work in parallel"],
  join: ["Join", GitMerge, "Wait for active paths"],
  event: ["Event", Flag, "Set a time or signal"],
};

function subtitle(item: ProcessBlock) {
  if (item.kind === "decision")
    return item.condition ? conditions[item.condition] : "Missing rule";
  if (item.states?.length) return item.states.length + " States";
  if (item.times?.length)
    return item.times.map((t) => t.minutes).join(" / ") + " min";
  if (item.signal) return item.signal;
  if (item.kind === "split") return "All outputs";
  if (item.kind === "join") return "All active inputs";
  return (
    (item.minutes ?? 0) +
    " min" +
    (item.people
      ? " · " + item.people + (item.people === 1 ? " person" : " people")
      : "")
  );
}

// Leave space for incoming arrows at the top of a portrait frame.
function titleWidth(width: number, wide: boolean) {
  return wide ? width - 58 : Math.min(220, width / 2 - 20);
}

// Expanded groups can be much wider than their siblings. Route the fan-out
// before the first obstruction, or the fan-in after the last one. For a bypass
// use the nearest free space between rows instead of crossing the branch.
function inlineConnectors(
  points: Map<string, Point>,
  w: number,
  h: number,
  wide: boolean,
  frames: GroupFrame[],
) {
  const length = wide ? w : h,
    span = wide ? h : w;
  const start = (p: Point) => (wide ? p.x : p.y);
  const side = (p: Point) => (wide ? p.y : p.x);
  const xy = (a: number, b: number) => (wide ? a + "," + b : b + "," + a);
  const box = (p: Point, width: number, height: number) => ({
    start: start(p),
    end: start(p) + (wide ? width : height),
    min: side(p),
    max: side(p) + (wide ? height : width),
  });
  const all = [
    ...[...points.values()].map((p) => box(p, w, h)),
    ...frames.map((f) => box(f, f.width, f.height)),
  ];
  if (!wide)
    for (const f of frames) all.push(box(f, titleWidth(f.width, wide) + 8, 40));
  return (a: Point, b: Point) => {
    const first = start(a) + length,
      last = start(b) - 5;
    if (last < first + 36) return;
    const low = side(a) + span / 2,
      high = side(b) + span / 2;
    const between = all.filter(
      (p) =>
        p.start < last &&
        p.end > first &&
        !(p.start <= first && low >= p.min && low <= p.max) &&
        !(p.end >= last && high >= p.min && high <= p.max),
    );
    const obstacles = between.filter(
      (p) => p.min <= Math.max(low, high) && p.max >= Math.min(low, high),
    );
    const origin = "M" + xy(first, low);
    const exit = " " + xy(last, high);
    if (!obstacles.length) {
      const mid = (first + last) / 2;
      return origin + " C" + xy(mid, low) + " " + xy(mid, high) + exit;
    }
    const clear = (value: number, p: (typeof all)[number]) =>
      value < p.min - 6 || value > p.max + 6;
    const left = first + 18,
      right = last - 18;
    for (const turn of [left, right]) {
      if (
        obstacles.every(
          (p) =>
            (p.start > turn && clear(high, p)) ||
            (p.end < turn && clear(low, p)),
        )
      )
        return origin + " L" + xy(turn, low) + " " + xy(turn, high) + exit;
    }
    const lanes = between.flatMap((p) => [p.min - 13, p.max + 13]);
    const distance = (v: number) => Math.abs(low - v) + Math.abs(high - v);
    const lane = lanes
      .sort((a, b) => distance(a) - distance(b))
      .find((v) => between.every((p) => clear(v, p)));
    if (lane === undefined) return;
    return (
      origin +
      " L" +
      [xy(left, low), xy(left, lane), xy(right, lane), xy(right, high)].join(
        " ",
      ) +
      exit
    );
  };
}

// Reserve disjoint side lanes for simultaneous jumps over intermediate
// rows. A bypass must not look like the other branch rejoins early.
function connectors(
  points: Map<string, Point>,
  w: number,
  h: number,
  rightBound: number,
  leftBound: number,
  wide: boolean,
  frames: GroupFrame[],
) {
  const lanes: Array<[number, number][]> = [];
  const route = frames.length && inlineConnectors(points, w, h, wide, frames);
  return (from: string, to: string) => {
    const a = points.get(from)!,
      b = points.get(to)!;
    const path = route && route(a, b);
    if (path) return path;
    const x = a.x + w / 2,
      end = b.x + w / 2,
      y = a.y + h,
      gap = b.y - y;
    if (wide && b.x - a.x - w >= 15) {
      const first = a.x + w,
        last = b.x - 5,
        top = a.y + h / 2,
        bottom = b.y + h / 2;
      if (last - first > 90) {
        const channel = Math.min(a.y, b.y) - 16;
        return `M${first},${top}h18 V${channel} H${last - 18} V${bottom} H${last}`;
      }
      const mid = (first + last) / 2;
      return `M${first},${top} C${mid},${top} ${mid},${bottom} ${last},${bottom}`;
    }
    if (gap > 65 || gap < -h - 1) {
      const low = Math.min(y, b.y),
        high = Math.max(y, b.y);
      let slot = lanes.findIndex((lane) =>
        lane.every(([start, stop]) => low > stop || high < start),
      );
      if (slot < 0) slot = lanes.length;
      (lanes[slot] ??= []).push([low, high]);
      const margin = 6 + (Math.floor(slot / 2) % 3) * 7;
      const channel = slot % 2 ? leftBound + margin : rightBound - margin;
      return `M${x},${y}v12 H${channel} V${b.y - 18} H${end} V${b.y - 5}`;
    }
    if (gap < 12) {
      const right = a.x < b.x;
      const start = right ? a.x + w : a.x,
        stop = right ? b.x - 5 : b.x + w + 5;
      return `M${start},${a.y + h / 2} L${stop},${b.y + h / 2}`;
    }
    const mid = y + gap / 2;
    return `M${x},${y} C${x},${mid} ${end},${mid} ${end},${b.y - 5}`;
  };
}

export function ProcessLevels({
  path,
  caption,
  openGroup,
}: {
  path: ProcessGroup[];
  caption?: string;
  openGroup: (id?: string) => void;
}) {
  return (
    <nav className="ve-crumbs" aria-label="Process levels">
      <button type="button" onClick={() => openGroup()}>
        <Factory />
        {caption ? "Process" : "Entire plant"}
      </button>
      {caption && !path.length && (
        <span className="ve-caption" title={caption}>
          {caption}
        </span>
      )}
      {path.map((g) => (
        <span key={g.id}>
          <ChevronRight aria-hidden />
          <button type="button" onClick={() => openGroup(g.id)}>
            {g.name}
          </button>
        </span>
      ))}
    </nav>
  );
}

export function V7Canvas({
  view,
  steps,
  selected,
  select,
  move,
  linking,
  port,
  fitKey,
  labels,
  toggleInline,
  linked,
}: {
  view: Projection;
  steps?: ProcessStep[];
  selected?: string;
  select: (tile: Tile) => void;
  move?: (item: Tile, position: Point) => void;
  linking?: string;
  port?: (from: string, to?: string) => void;
  fitKey?: string;
  labels?: Map<string, string>;
  toggleInline?: (id: string) => void;
  linked?: ReadonlySet<string>;
}) {
  const prefix = useId();
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 760px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const [wire, draw] = useState<{ from: Point; to: Point }>();
  const wiring = useRef(false);
  const drag = useRef<{
    key: string;
    start: Point;
    origin: Point;
    last?: Point;
  }>(undefined);
  const [ghost, preview] = useState<{ key: string; point: Point }>();
  const { w, h, points, frames, x, y, width, height } = diagramLayout(
    view,
    wide,
  );
  const focusToggle = useRef<string | undefined>(undefined);
  const groupToggle = (
    item: ProcessGroup,
    open: boolean,
    left: number,
    top: number,
  ) =>
    toggleInline && (
      <button
        type="button"
        className="ve-fold"
        aria-label={(open ? "Collapse" : "Expand") + " group · " + item.name}
        aria-expanded={open}
        title={open ? "Collapse group" : "Expand group here"}
        style={{ left: left - 40, top: top + 6 }}
        ref={(button) => {
          if (button && focusToggle.current === item.id) {
            focusToggle.current = undefined;
            button.focus({ preventScroll: true });
          }
        }}
        onClick={(event) => {
          focusToggle.current = event.detail ? undefined : item.id;
          toggleInline(item.id);
        }}
      >
        {open ? <Minus /> : <Plus />}
      </button>
    );
  if (ghost) points.set(ghost.key, ghost.point);
  const linePath = connectors(points, w, h, x + width, x, wide, frames);
  const lookup = new Map(steps?.map((step) => [step.blockId, step]));
  const active = (id: string) => {
    const status = lookup.get(id)?.state;
    return !!status && status !== "idle" && status !== "skipped";
  };
  return (
    <div className="ve-scene">
      <DiagramViewport
        label="Flow diagram"
        x={x}
        y={y}
        width={width}
        height={height}
        fitKey={JSON.stringify([
          fitKey,
          wide,
          frames.map((f) => f.tile.key),
          view.tiles.map((t) => t.key),
        ])}
      >
        {(scale) => (
          <div style={{ width, height }} className="ve-canvas">
            {frames.map(({ x, y, width, height, tile }) => (
              <div
                key={tile.key}
                className="ve-frame"
                aria-hidden="true"
                style={{ left: x, top: y, width, height }}
              />
            ))}
            <svg width={width} height={height} aria-hidden="true">
              <defs>
                {["control", "material", "information", "muted"].map((kind) => (
                  <marker
                    key={kind}
                    id={prefix + "-arrow-" + kind}
                    markerWidth="7"
                    markerHeight="7"
                    refX="5"
                    refY="3"
                    orient="auto"
                    markerUnits="userSpaceOnUse"
                  >
                    <path
                      className={"ve-marker ve-" + kind}
                      d="M0,0 L6,3 L0,6 Z"
                    />
                  </marker>
                ))}
              </defs>
              {view.lines.map(({ from, to, edges }, i) => {
                const a = points.get(from)!,
                  b = points.get(to)!;
                const taken = steps
                  ? edges.filter(
                      (e) =>
                        active(e.from) &&
                        active(e.to) &&
                        (!e.when || lookup.get(e.from)?.outcome === e.when),
                    )
                  : edges;
                const edge = edges[0];
                const strokes = taken.length
                  ? [...new Set(taken.map((e) => e.kind ?? "control"))]
                  : ["muted"];
                const path = linePath(from, to);
                const branch = edges.length === 1 && edge.when;
                const endX = b.x + w / 2;
                const mark = branch
                  ? branch === "yes"
                    ? "Yes"
                    : "No"
                  : edges.length > 1
                    ? edges.length + "×"
                    : "";
                return (
                  <g key={i}>
                    {strokes.map((kind, index) => {
                      const n = (index - (strokes.length - 1) / 2) * 8;
                      return (
                        <path
                          key={kind}
                          d={path}
                          transform={
                            wide
                              ? "translate(0," + n + ")"
                              : "translate(" + n + ",0)"
                          }
                          className={"ve-line ve-" + kind}
                          markerEnd={"url(#" + prefix + "-arrow-" + kind + ")"}
                        />
                      );
                    })}
                    {mark &&
                      (wide ? b.x > a.x + w + 38 : b.y >= a.y + h + 31) && (
                        <g
                          transform={
                            wide
                              ? "translate(" +
                                (b.x - 24) +
                                "," +
                                (b.y + h / 2 - 14) +
                                ")"
                              : "translate(" +
                                (endX + 20) +
                                "," +
                                (b.y - 13) +
                                ")"
                          }
                        >
                          <rect
                            x="-15"
                            y="-10"
                            rx="4"
                            width="30"
                            height="19"
                            fill="var(--paper)"
                          />
                          <text
                            className="ve-edge-label"
                            textAnchor="middle"
                            y={4}
                          >
                            {mark}
                          </text>
                        </g>
                      )}
                  </g>
                );
              })}
              {wire && (
                <path
                  d={`M${wire.from.x},${wire.from.y} L${wire.to.x},${wire.to.y}`}
                  className="ve-line ve-information"
                />
              )}
            </svg>
            {frames.map(({ x, y, width, tile }) => {
              const { item } = tile;
              const Icon = linked?.has(item.id) ? Link2 : Layers;
              return (
                <Fragment key={tile.key + "-header"}>
                  <button
                    type="button"
                    className="ve-frame-name"
                    style={{
                      left: x + 8,
                      top: y + 6,
                      maxWidth: titleWidth(width, wide),
                    }}
                    aria-label={"Open group · " + item.name}
                    title={"Open " + item.name + " to arrange its contents"}
                    onClick={() => select(tile)}
                  >
                    <Icon />
                    <span>{item.name}</span>
                    <ChevronRight />
                  </button>
                  {groupToggle(item, true, x + width, y)}
                </Fragment>
              );
            })}
            {view.tiles.map((tile, index) => {
              const detailId = steps ? prefix + "-" + index : undefined;
              const { item, key, members } = tile;
              const pos = points.get(key)!;
              const isBlock = "kind" in item;
              const [label, Icon] = isBlock
                ? kinds[item.kind]
                : linked?.has(item.id)
                  ? ["Linked", Link2]
                  : ["Group", Layers];
              const done = members.filter((b) => active(b.id));
              const blocked = done.some(
                (b) => lookup.get(b.id)?.state === "blocked",
              );
              const step = isBlock ? lookup.get(item.id) : undefined;
              const disabled = linking === item.id;
              const draggable = !!move && !linking;
              let detail = isBlock
                ? (labels?.get(item.id) ?? subtitle(item))
                : members.length + (members.length === 1 ? " step" : " steps");
              if (steps) {
                if (!done.length)
                  detail = step?.state === "skipped" ? "Skipped" : "Inactive";
                else if (blocked) detail = "Blocked";
                else if (!isBlock)
                  detail = done.length + " of " + members.length + " active";
                else if (step?.outcome)
                  detail = step.outcome === "yes" ? "Yes" : "No";
                else if (step?.start !== undefined && step?.end !== undefined)
                  detail =
                    step.start +
                    "–" +
                    step.end +
                    " min" +
                    (step.wait ? " · " + step.wait + " min waiting" : "");
              }
              return (
                <Fragment key={key}>
                  <button
                    type="button"
                    className="ve-tile"
                    data-block-id={isBlock ? item.id : undefined}
                    data-diagram-free={draggable ? "" : undefined}
                    style={{ width: w, height: h, left: pos.x, top: pos.y }}
                    data-selected={selected === item.id}
                    data-blocked={blocked}
                    data-kind={isBlock ? item.kind : "group"}
                    data-foldable={
                      !isBlock && !!members.length && !!toggleInline
                    }
                    data-inactive={!!steps && !done.length}
                    data-drag={draggable}
                    disabled={disabled}
                    aria-label={
                      isBlock ? item.name : "Open group · " + item.name
                    }
                    aria-describedby={detailId}
                    title={item.name + " · " + detail}
                    onClick={(e) => {
                      if (!e.detail || !drag.current?.last) select(tile);
                      drag.current = undefined;
                    }}
                    onPointerDown={(e) => {
                      drag.current = undefined;
                      if (!draggable || !e.isPrimary || e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = {
                        key,
                        start: { x: e.clientX, y: e.clientY },
                        origin: pos,
                      };
                    }}
                    onPointerMove={(e) => {
                      const d = drag.current;
                      if (
                        !d ||
                        d.key !== key ||
                        !e.currentTarget.hasPointerCapture(e.pointerId)
                      )
                        return;
                      const dx = e.clientX - d.start.x,
                        dy = e.clientY - d.start.y;
                      if (!d.last && Math.hypot(dx, dy) < 6) return;
                      const round = (n: number) =>
                        Math.max(
                          -1_000_000,
                          Math.min(1_000_000, Math.round(n / 4) * 4),
                        );
                      d.last = {
                        x: round(d.origin.x + dx / scale),
                        y: round(d.origin.y + dy / scale),
                      };
                      preview({ key, point: d.last });
                    }}
                    onPointerUp={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId))
                        return;
                      const d = drag.current;
                      if (d?.last && d.key === key) move?.(tile, d.last);
                      preview(undefined);
                    }}
                    onPointerCancel={() => {
                      preview(undefined);
                      drag.current = undefined;
                    }}
                  >
                    <span>
                      <Icon />
                      {label}
                      {isBlock ? (
                        draggable && <Move className="ve-hint" />
                      ) : (
                        <ChevronRight />
                      )}
                    </span>
                    <strong>{item.name}</strong>
                    <small id={detailId}>{detail}</small>
                  </button>
                  {!isBlock &&
                    members.length > 0 &&
                    groupToggle(item, false, pos.x + w, pos.y)}
                  {port && isBlock && !linking && (
                    <button
                      type="button"
                      className="ve-port"
                      aria-label={"Connect from " + item.name}
                      title="Click or drag to connect"
                      style={{
                        left: pos.x + (wide ? w : w / 2),
                        top: pos.y + (wide ? h / 2 : h),
                      }}
                      onPointerDown={(e) => {
                        if (!e.isPrimary || e.button !== 0) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        wiring.current = false;
                      }}
                      onPointerMove={(e) => {
                        if (!e.currentTarget.hasPointerCapture(e.pointerId))
                          return;
                        const rect = e.currentTarget
                          .closest("[data-diagram-world]")!
                          .getBoundingClientRect();
                        const from = {
                          x: pos.x + (wide ? w : w / 2),
                          y: pos.y + (wide ? h / 2 : h),
                        };
                        const to = {
                          x: (e.clientX - rect.left) / scale,
                          y: (e.clientY - rect.top) / scale,
                        };
                        if (
                          !wiring.current &&
                          Math.hypot(to.x - from.x, to.y - from.y) * scale < 10
                        )
                          return;
                        wiring.current = true;
                        draw({ from, to });
                      }}
                      onPointerUp={(e) => {
                        if (!e.currentTarget.hasPointerCapture(e.pointerId))
                          return;
                        const target = document
                          .elementFromPoint(e.clientX, e.clientY)
                          ?.closest<HTMLElement>("[data-block-id]");
                        if (
                          wiring.current &&
                          target &&
                          target.closest(".ve-canvas") ===
                            e.currentTarget.closest(".ve-canvas")
                        )
                          port(item.id, target.dataset.blockId);
                        draw(undefined);
                      }}
                      onPointerCancel={() => draw(undefined)}
                      onClick={(e) => {
                        if (!e.detail || !wiring.current) port(item.id);
                      }}
                    >
                      <span />
                    </button>
                  )}
                </Fragment>
              );
            })}
            {!view.tiles.length && (
              <div className="ve-empty">
                <Boxes />
                Start building
                {move && (
                  <span>
                    Choose a component from the library or add a block.
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </DiagramViewport>
      <div className="ve-legend">
        <span>Workflow</span>
        <span>Material</span>
        <span>Information</span>
      </div>
    </div>
  );
}
