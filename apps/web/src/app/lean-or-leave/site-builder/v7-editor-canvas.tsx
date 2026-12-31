import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Clock3,
  Database,
  Factory,
  Flag,
  GitBranch,
  GitFork,
  GitMerge,
  Layers,
  Link2,
  Mail,
  PanelTopClose,
  Move,
  PanelTopOpen,
  Settings2,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { Point } from "./model";
import type {
  ProcessBlock,
  ProcessGraph,
  ProcessEdge,
  ProcessGroup,
  ProcessKind,
  ProcessStep,
} from "./process-v7";
import { conditions } from "./v7-editor-fields";
import { comparisonSymbols, dataNames } from "./process-data";
import {
  canConnect,
  missingInput,
  outputs,
  labelFor,
  type OutputPort as Output,
} from "./process-ports";
import "./v7-ports.css";
import { DiagramViewport } from "./diagram-viewport";
import {
  diagramLayout,
  portHeight,
  type GroupFrame,
  type Projection,
  type Tile,
} from "./v7-editor-layout";

export const kinds: Record<ProcessKind, [string, LucideIcon, string]> = {
  activity: ["Activity", Settings2, "Process or set up"],
  transport: ["Transport", Truck, "Move material"],
  message: ["Notification", Mail, "Send information"],
  decision: ["Decision", GitBranch, "Branch on a result or rule"],
  wait: ["Wait", Clock3, "Wait for time or a signal"],
  split: ["Fork", GitFork, "Start work in parallel"],
  join: ["Join", GitMerge, "Wait for active paths"],
  event: ["Event", Flag, "Set a time or signal"],
};

export function cycleDuration(item: ProcessBlock) {
  if (!item.repeatCount && !item.carriersPerTrip) return;
  const duration = item.durationDistribution
    ? "Variable"
    : String(item.minutes) +
      (item.maxMinutes !== undefined ? "–" + item.maxMinutes : "") +
      " min";
  return item.repeatCount
    ? item.repeatCount + " × " + duration
    : duration + "/trip · up to " + item.carriersPerTrip;
}

function subtitle(item: ProcessBlock) {
  if (item.read)
    return item.read === "crew"
      ? (item.owner ?? "Production")
      : dataNames[item.read];
  if (item.predicate)
    return (
      "Input 1 " +
      comparisonSymbols[item.predicate.operator] +
      " " +
      (item.predicate.value ?? "Input 2")
    );
  if (item.kind === "decision")
    return item.condition ? conditions[item.condition] : "Route by result";
  if (item.outcomes?.length)
    return item.outcomes.length + " outcomes · " + (item.minutes ?? 0) + " min";
  if (item.measurement)
    return (
      item.measurement.name +
      " · " +
      item.measurement.value +
      " " +
      item.measurement.unit
    );
  if (item.states?.length) return item.states.length + " States";
  if (item.times?.length)
    return item.times.map((t) => t.minutes).join(" / ") + " min";
  if (item.kind === "event" && item.inputRequired)
    return "All inputs required" + (item.signal ? " · " + item.signal : "");
  if (item.signal) return item.signal;
  if (item.kind === "split") return "All outputs";
  if (item.kind === "join") return "All active inputs";
  return (
    (cycleDuration(item) ?? (item.minutes ?? 0) + " min") +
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
  heights: ReadonlyMap<string, number>,
) {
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
    ...[...points].map(([key, p]) => box(p, w, heights.get(key) ?? h)),
    ...frames.map((f) => box(f, f.width, f.height)),
  ];
  if (!wide)
    for (const f of frames) all.push(box(f, titleWidth(f.width, wide) + 8, 40));
  return (a: Point, b: Point, low: number, high: number, height: number) => {
    const first = start(a) + (wide ? w : height),
      last = start(b) - 5;
    if (last < first + 36) return;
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
  heights: ReadonlyMap<string, number>,
) {
  const lanes: Array<[number, number][]> = [];
  const route =
    frames.length && inlineConnectors(points, w, h, wide, frames, heights);
  return (from: string, to: string, offset?: number) => {
    const a = points.get(from)!,
      b = points.get(to)!;
    const sourceHeight = heights.get(from) ?? h;
    const targetHeight = heights.get(to) ?? h;
    const first = a.x + w,
      last = b.x - 5;
    const top = a.y + (offset ?? sourceHeight / 2),
      bottom = b.y + targetHeight / 2;
    // Named ports always sit on the right, with a short turn below the
    // card in portrait. Single outputs follow the main flow direction.
    const turn = !wide && offset !== undefined;
    const x = turn ? first + 6 + 8 * (1 - offset / sourceHeight) : a.x + w / 2;
    const y = a.y + sourceHeight,
      end = b.x + w / 2,
      gap = b.y - y;
    const prefix = turn ? `M${first},${top}H${x} V${y}` : "";
    const path =
      route && route(a, b, wide ? top : x, wide ? bottom : end, sourceHeight);
    if (path) return prefix + path;
    if (wide) {
      if (last - first < 10) {
        const channel = Math.min(a.y, b.y) - 14;
        return `M${first},${top}h12 V${channel} H${last - 12} V${bottom} H${last}`;
      }
      if (last - first > 90) {
        const channel = Math.min(a.y, b.y) - 16;
        return `M${first},${top}h18 V${channel} H${last - 18} V${bottom} H${last}`;
      }
      const mid = (first + last) / 2;
      return `M${first},${top} C${mid},${top} ${mid},${bottom} ${last},${bottom}`;
    }
    if (gap > 65 || gap < 12) {
      const low = Math.min(y, b.y),
        high = Math.max(y, b.y);
      let slot = lanes.findIndex((lane) =>
        lane.every(([start, stop]) => low > stop || high < start),
      );
      if (slot < 0) slot = lanes.length;
      (lanes[slot] ??= []).push([low, high]);
      const margin = 6 + (Math.floor(slot / 2) % 3) * 7;
      const channel = slot % 2 ? leftBound + margin : rightBound - margin;
      return (
        prefix + `M${x},${y}v12 H${channel} V${b.y - 18} H${end} V${b.y - 5}`
      );
    }
    const mid = y + gap / 2;
    return prefix + `M${x},${y} C${x},${mid} ${end},${mid} ${end},${b.y - 5}`;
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

type Connect = (
  from: string,
  to?: string,
  output?: string,
  drop?: Point,
) => void;
type Wire = { from: Point; to: Point; source: ProcessBlock; output: Output };
function portSlot(height: number, count: number, index: number) {
  return height / 2 + (index - (count - 1) / 2) * 30;
}

type Review = {
  tiles: ReadonlyMap<string, "add" | "edit">;
  edges: ReadonlyMap<ProcessEdge, "add" | "edit">;
  tile?: string;
  edge?: ProcessEdge;
};

function reviewFocus(
  review: Review,
  layout: ReturnType<typeof diagramLayout>,
  heights: ReadonlyMap<string, number>,
) {
  const { w, h, points, frames } = layout;
  const frame = frames.find((f) => f.tile.key === review.tile);
  if (frame)
    return {
      x: frame.x,
      y: frame.y,
      width: Math.min(frame.width, w * 2 + 120),
      height: Math.min(frame.height, h + 82),
    };
  const keys = review.edge
    ? ["b:" + review.edge.from, "b:" + review.edge.to]
    : [review.tile!];
  const cards = keys.flatMap((key) => {
    const point = points.get(key);
    return point ? [{ ...point, height: heights.get(key) ?? h }] : [];
  });
  if (!cards.length) return;
  const x = Math.min(...cards.map((c) => c.x));
  const y = Math.min(...cards.map((c) => c.y));
  return {
    x: x - 10,
    y: y - 8,
    width: Math.max(...cards.map((c) => c.x)) - x + w + 20,
    height: Math.max(...cards.map((c) => c.y + c.height)) - y + 16,
  };
}

export function V7Canvas({
  review,
  graph,
  highlighted,
  linkingPort,
  editEdge,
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
  graph?: ProcessGraph;
  review?: Review;
  highlighted?: ReadonlySet<string>;
  linkingPort?: string;
  editEdge?: (edge: ProcessEdge) => void;
  view: Projection;
  steps?: ProcessStep[];
  selected?: string;
  select: (tile: Tile) => void;
  move?: (item: Tile, position: Point) => void;
  linking?: string;
  port?: Connect;
  fitKey?: string;
  labels?: Map<string, string>;
  toggleInline?: (id: string) => void;
  linked?: ReadonlySet<string>;
}) {
  const prefix = useId();
  const [bundle, chooseEdge] = useState<ProcessEdge[]>([]);
  const chooser = useRef<HTMLDialogElement>(null);
  function name(edge: ProcessEdge) {
    return (
      (blocks.get(edge.from)?.name ?? edge.from) +
      " → " +
      (blocks.get(edge.to)?.name ?? edge.to)
    );
  }
  function openEdge(edges: ProcessEdge[]) {
    if (edges.length === 1) editEdge?.(edges[0]);
    else {
      chooseEdge(edges);
      chooser.current?.showModal();
    }
  }
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 760px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const [wire, draw] = useState<Wire>();
  const drag = useRef<{
    key: string;
    start: Point;
    origin: Point;
    last?: Point;
  }>(undefined);
  const [ghost, preview] = useState<{ key: string; point: Point }>();
  const blocks = new Map(graph?.blocks.map((b) => [b.id, b]));
  const origin = wire?.source ?? (linking ? blocks.get(linking) : undefined);
  const sourcePort = wire?.output.id ?? linkingPort;
  const { ports, heights } = useMemo(() => {
    const ports = new Map<string, Output[]>();
    const heights = new Map<string, number>();
    if (graph)
      for (const { key, item } of view.tiles) {
        if (!("kind" in item)) continue;
        const list = outputs(graph, item);
        ports.set(item.id, list);
        heights.set(key, portHeight(list.length));
      }
    return { ports, heights };
  }, [graph, view.tiles]);
  const targets = useMemo(() => {
    const targets = new Map<string, boolean>();
    if (origin && graph)
      for (const { item } of view.tiles) {
        if ("kind" in item && item.id !== origin.id)
          targets.set(item.id, canConnect(graph, origin, item, sourcePort));
      }
    return targets;
  }, [graph, view.tiles, origin, sourcePort]);
  const layout = diagramLayout(view, wide, heights);
  const { w, h, points, frames, x, y, width, height } = layout;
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
        data-drop-group={item.id}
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
        {open ? <PanelTopClose /> : <PanelTopOpen />}
      </button>
    );
  if (ghost) points.set(ghost.key, ghost.point);
  const linePath = connectors(
    points,
    w,
    h,
    x + width,
    x,
    wide,
    frames,
    heights,
  );
  const incoming = new Map<string, number>();
  for (const { to, edges } of view.lines)
    incoming.set(to, (incoming.get(to) ?? 0) + edges.length);
  const lookup = new Map(steps?.map((step) => [step.blockId, step]));
  const active = (id: string) => {
    const status = lookup.get(id)?.state;
    return !!status && status !== "idle" && status !== "skipped";
  };
  return (
    <div className="ve-scene">
      <DiagramViewport
        label="Flow diagram"
        initialFocus={review && reviewFocus(review, layout, heights)}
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
                data-mark={review?.tiles.get(tile.key)}
                data-selected={review && review.tile === tile.key}
                data-drop-group={tile.item.id}
                aria-hidden="true"
                style={{ left: x, top: y, width, height }}
              />
            ))}
            <svg
              width={width}
              height={height}
              aria-hidden={editEdge ? undefined : true}
            >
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
              {view.lines
                .flatMap((line) =>
                  line.edges.length > 1 &&
                  (ports.get(line.edges[0].from)?.length ?? 0) > 1
                    ? line.edges.map((edge) => ({ ...line, edges: [edge] }))
                    : [line],
                )
                .map(({ from, to, edges }, i) => {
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
                  const list = ports.get(edge.from);
                  const index =
                    list?.findIndex((o) => o.id === edge.when) ?? -1;
                  const offset =
                    index >= 0 && list && list.length > 1
                      ? portSlot(heights.get(from) ?? h, list.length, index)
                      : undefined;
                  const path = linePath(from, to, offset);
                  const block = blocks.get(edge.from);
                  const mark =
                    edges.length > 1
                      ? edges.length + "×"
                      : edge.when && graph && block
                        ? labelFor(graph, block, edge.when)
                        : "";
                  const label =
                    mark.length > 12 ? mark.slice(0, 11) + "…" : mark;
                  const half = Math.max(14, label.length * 3.4 + 5);
                  const along = wide && b.x - a.x - w >= half * 2 + 16;
                  const tagPosition = along
                    ? `translate(${b.x - half - 7},${b.y + (heights.get(to) ?? h) / 2 - 15})`
                    : `translate(${b.x + (wide ? 0 : w / 2) + half + 7},${b.y - 13})`;
                  const title =
                    edges.length === 1
                      ? [name(edge), mark, edge.owner, edge.name]
                          .filter(Boolean)
                          .join(" · ")
                      : edges.length + " connections";
                  const targets = review
                    ? edges.filter((e) => review.edges.has(e))
                    : edges;
                  const editable = editEdge && !origin && !!targets.length;
                  return (
                    <g
                      key={i}
                      className="vp-edge"
                      data-mark={review?.edges.get(targets[0])}
                      data-selected={
                        review && !!review.edge && edges.includes(review.edge)
                      }
                    >
                      {editable && (
                        <path
                          d={path}
                          className="vp-edge-hit"
                          role="button"
                          tabIndex={0}
                          aria-label={"Edit connection · " + title}
                          onClick={() => openEdge(targets)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openEdge(targets);
                            }
                          }}
                        >
                          <title>{title}</title>
                        </path>
                      )}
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
                            markerEnd={
                              "url(#" + prefix + "-arrow-" + kind + ")"
                            }
                          />
                        );
                      })}
                      {mark &&
                        (incoming.get(to) === 1 || edges.length > 1) &&
                        (wide
                          ? b.x > a.x + w + 38
                          : b.y >= a.y + (heights.get(from) ?? h) + 31) && (
                          <g
                            className={editable ? "vp-edge-tag" : undefined}
                            data-diagram-interactive=""
                            onClick={
                              editable ? () => openEdge(targets) : undefined
                            }
                            transform={tagPosition}
                          >
                            <title>{mark}</title>
                            <rect
                              x={-half}
                              y="-10"
                              rx="4"
                              width={2 * half}
                              height="19"
                              fill="var(--paper)"
                            />
                            <text
                              className="ve-edge-label"
                              textAnchor="middle"
                              y={4}
                            >
                              {label}
                            </text>
                          </g>
                        )}
                    </g>
                  );
                })}
              {wire && (
                <path
                  d={`M${wire.from.x},${wire.from.y} L${wire.to.x},${wire.to.y}`}
                  className={"ve-line vp-wire ve-" + wire.output.kind}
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
                    data-mark={review?.tiles.get(tile.key)}
                    disabled={review && !review.tiles.has(tile.key)}
                    data-drop-group={item.id}
                    style={{
                      left: x + 8,
                      top: y + 6,
                      maxWidth: titleWidth(width, wide),
                    }}
                    aria-label={
                      (review ? "Group · " : "Open group · ") + item.name
                    }
                    title={
                      review
                        ? item.name
                        : "Open " + item.name + " to arrange its contents"
                    }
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
                ? item.read
                  ? ["Read data", Database]
                  : item.predicate
                    ? ["Compare", GitBranch]
                    : kinds[item.kind]
                : linked?.has(item.id)
                  ? ["Linked", Link2]
                  : ["Group", Layers];
              const done = members.filter((b) => active(b.id));
              const blocked = done.some(
                (b) => lookup.get(b.id)?.state === "blocked",
              );
              const step = isBlock ? lookup.get(item.id) : undefined;
              const disabled =
                linking === item.id || !!(review && !review.tiles.has(key));
              const outputsHere = ports.get(item.id) ?? [];
              const named = outputsHere.length > 1;
              const height = heights.get(key) ?? h;
              const matches =
                highlighted &&
                members.filter((b) => highlighted.has(b.id)).length;
              const missing =
                isBlock && port && graph
                  ? missingInput(graph, item)
                  : undefined;
              const compatible = targets.get(item.id);
              const draggable = !!move && !linking;
              let detail = isBlock
                ? (labels?.get(item.id) ?? subtitle(item))
                : (labels?.get(item.id) ??
                  members.length + (members.length === 1 ? " step" : " steps"));
              if (missing) detail = missing;
              if (!isBlock && matches)
                detail =
                  matches +
                  " of " +
                  members.length +
                  " steps use this resource";
              if (steps) {
                if (!done.length)
                  detail = step?.state === "skipped" ? "Skipped" : "Inactive";
                else if (blocked) detail = "Blocked";
                else if (!isBlock)
                  detail = done.length + " of " + members.length + " active";
                else if ((item.read || item.predicate) && step?.reason)
                  detail = step.reason;
                else if (step?.outcome)
                  detail = graph
                    ? labelFor(graph, item, step.outcome)
                    : step.outcome;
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
                    style={{ width: w, height, left: pos.x, top: pos.y }}
                    data-drop-group={isBlock ? undefined : item.id}
                    data-compatible={compatible}
                    data-match={matches === undefined ? undefined : matches > 0}
                    data-ports={named}
                    data-missing={!!missing}
                    data-selected={
                      review ? review.tile === key : selected === item.id
                    }
                    data-mark={review?.tiles.get(key)}
                    data-blocked={blocked}
                    data-kind={isBlock ? item.kind : "group"}
                    data-foldable={
                      !isBlock && !!members.length && !!toggleInline
                    }
                    data-inactive={!!steps && !done.length}
                    data-drag={draggable}
                    disabled={disabled}
                    aria-label={
                      isBlock
                        ? item.name
                        : (review ? "Group · " : "Open group · ") + item.name
                    }
                    aria-describedby={detailId}
                    title={
                      item.name +
                      " · " +
                      (compatible === false ? "Incompatible input" : detail)
                    }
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
                      {review?.tiles.has(key) && (
                        <b>
                          {review.tiles.get(key) === "add" ? "New" : "Edited"}
                        </b>
                      )}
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
                  {isBlock && port && (
                    <span
                      className="vp-input"
                      data-port-for={item.id}
                      data-target={!!wire}
                      aria-hidden
                      data-missing={!!missing}
                      data-compatible={compatible}
                      style={{
                        left: pos.x + (wide ? 0 : w / 2),
                        top: pos.y + (wide ? height / 2 : 0),
                      }}
                    />
                  )}
                  {isBlock &&
                    outputsHere.map((output, index) => {
                      const edge =
                        item.kind === "decision"
                          ? graph?.edges.find(
                              (e) => e.from === item.id && e.when === output.id,
                            )
                          : undefined;
                      const side = wide || named;
                      const anchor = {
                        x: pos.x + (side ? w : w / 2),
                        y:
                          pos.y +
                          (side
                            ? portSlot(height, outputsHere.length, index)
                            : height),
                      };
                      if (!port || linking)
                        return (
                          named && (
                            <span
                              key={output.id}
                              className="vp-fixed"
                              data-taken={step?.outcome === output.id}
                              style={{ left: anchor.x, top: anchor.y }}
                            >
                              {output.name}
                            </span>
                          )
                        );
                      return (
                        <Outlet
                          key={output.id}
                          item={item}
                          point={anchor}
                          named={named}
                          scale={scale}
                          output={output}
                          port={port}
                          draw={draw}
                          inUse={!!edge}
                          edit={
                            edge && editEdge ? () => editEdge(edge) : undefined
                          }
                        />
                      );
                    })}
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
      {editEdge && (
        <dialog
          ref={chooser}
          className="vp-chooser"
          aria-label="Choose connection"
        >
          <h3>Choose connection</h3>
          {bundle.map((edge, index) => (
            <button
              type="button"
              className="ve-button"
              key={index}
              onClick={() => {
                chooser.current?.close();
                editEdge(edge);
              }}
            >
              {name(edge)} · {edge.name ?? edge.kind ?? "Workflow"}
            </button>
          ))}
          <button
            type="button"
            className="ve-button"
            onClick={() => chooser.current?.close()}
          >
            Cancel
          </button>
        </dialog>
      )}
      <div className="ve-legend">
        <span>Workflow</span>
        <span>Material</span>
        <span>Information</span>
      </div>
    </div>
  );
}

// Capture the gesture on the whole outcome label, including its dot. Compare
// pointer deltas in screen pixels so a tap works at every camera zoom.
function Outlet({
  item,
  point,
  named,
  output,
  scale,
  port,
  draw,
  inUse,
  edit,
}: {
  item: ProcessBlock;
  point: Point;
  named: boolean;
  output: Output;
  scale: number;
  port: Connect;
  draw: (value?: Wire) => void;
  inUse: boolean;
  edit?: () => void;
}) {
  const start = useRef<Point>({ x: 0, y: 0 });
  const wiring = useRef(false);
  const label = item.name + (named ? " · " + output.name : "");
  function local(e: React.PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget
      .closest("[data-diagram-world]")!
      .getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / scale,
      y: (e.clientY - rect.top) / scale,
    };
  }
  return (
    <button
      type="button"
      className="ve-port vp-out"
      aria-label={(edit ? "Edit output · " : "Connect from ") + label}
      title={
        output.name +
        " · " +
        (edit ? "Edit this connection" : "Click or drag to connect")
      }
      data-port-for={item.id}
      data-named={named}
      data-kind={output.kind}
      data-used={inUse}
      style={{ left: point.x, top: point.y }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, y: e.clientY };
        wiring.current = false;
      }}
      onPointerMove={(e) => {
        if (edit || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        if (
          !wiring.current &&
          Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) <
            7
        )
          return;
        wiring.current = true;
        draw({ from: point, to: local(e), output, source: item });
      }}
      onPointerUp={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId) || !wiring.current)
          return;
        draw();
        const target = document.elementFromPoint(e.clientX, e.clientY);
        if (
          !target ||
          target.closest(".dv-canvas") !== e.currentTarget.closest(".dv-canvas")
        )
          return;
        const destination = target.closest<HTMLElement>(
          "[data-block-id],[data-port-for]",
        );
        const to = destination?.dataset.blockId ?? destination?.dataset.portFor;
        if (to) port(item.id, to, output.id);
        else if (!target.closest("button"))
          port(item.id, undefined, output.id, local(e));
      }}
      onPointerCancel={() => draw()}
      onClick={(e) => {
        if (!e.detail || !wiring.current) {
          if (edit) edit();
          else port(item.id, undefined, output.id);
        }
      }}
    >
      {named && <strong>{output.name || "Unnamed"}</strong>}
      <span />
    </button>
  );
}
