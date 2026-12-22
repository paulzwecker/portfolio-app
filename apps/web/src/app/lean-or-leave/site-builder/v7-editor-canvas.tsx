import { useEffect, useRef, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Clock3,
  Flag,
  GitBranch,
  GitFork,
  GitMerge,
  Layers,
  Mail,
  Move,
  Settings2,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { Point } from "./model";
import type { ProcessBlock, ProcessKind, ProcessStep } from "./process-v7";
import { conditions } from "./v7-editor-fields";
import { layoutGraph, type Projection, type Tile } from "./v7-editor-layout";

export const kinds: Record<ProcessKind, [string, LucideIcon, string]> = {
  activity: ["Tätigkeit", Settings2, "Bearbeiten oder rüsten"],
  transport: ["Transport", Truck, "Material bewegen"],
  message: ["Meldung", Mail, "Information senden"],
  decision: ["Entscheidung", GitBranch, "Ja- oder Nein-Pfad wählen"],
  wait: ["Warten", Clock3, "Zeit oder Signal abwarten"],
  split: ["Verzweigung", GitFork, "Arbeit parallel starten"],
  join: ["Zusammenführung", GitMerge, "Aktive Pfade abwarten"],
  event: ["Ereignis", Flag, "Zeitpunkt oder Signal setzen"],
};

function subtitle(item: ProcessBlock) {
  if (item.kind === "decision")
    return item.condition ? conditions[item.condition] : "Regel fehlt";
  if (item.states?.length) return item.states.length + " Zustände";
  if (item.times?.length)
    return item.times.map((t) => t.minutes).join(" / ") + " min";
  if (item.signal) return item.signal;
  if (item.kind === "split") return "Alle Ausgänge";
  if (item.kind === "join") return "Alle aktiven Eingänge";
  return (
    (item.minutes ?? 0) +
    " min" +
    (item.people ? " · " + item.people + " Pers." : "")
  );
}

// Reserve disjoint side lanes for simultaneous jumps over intermediate
// rows. A bypass must not look like the other branch rejoins early.
function connectors(
  points: Map<string, Point>,
  w: number,
  h: number,
  width: number,
) {
  const lanes: Array<[number, number][]> = [];
  return (from: string, to: string) => {
    const a = points.get(from)!,
      b = points.get(to)!;
    const x = a.x + w / 2,
      end = b.x + w / 2,
      y = a.y + h,
      gap = b.y - y;
    if (gap > 65 || gap < -h - 1) {
      const low = Math.min(y, b.y),
        high = Math.max(y, b.y);
      let slot = lanes.findIndex((lane) =>
        lane.every(([start, stop]) => low > stop || high < start),
      );
      if (slot < 0) slot = lanes.length;
      (lanes[slot] ??= []).push([low, high]);
      const margin = 6 + (Math.floor(slot / 2) % 3) * 7;
      const channel = slot % 2 ? margin : width - margin;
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

export function V7Canvas({
  view,
  steps,
  selected,
  select,
  move,
  linking,
}: {
  view: Projection;
  steps?: ProcessStep[];
  selected?: string;
  select: (tile: Tile) => void;
  move: (item: Tile, position: Point) => void;
  linking?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(700);
  useEffect(() => {
    const target = holder.current;
    if (!target) return;
    const resize = new ResizeObserver(([e]) =>
      setViewport(Math.floor(e.contentRect.width)),
    );
    resize.observe(target);
    return () => resize.disconnect();
  }, []);
  useEffect(() => {
    const target = holder.current;
    const tile = target?.querySelector<HTMLElement>("[data-selected=true]");
    if (!target || !tile) return;
    const top = tile.offsetTop;
    const left = tile.offsetLeft;
    if (
      top < target.scrollTop ||
      top + tile.offsetHeight + 40 > target.scrollTop + target.clientHeight
    )
      target.scrollTop = Math.max(0, top - 50);
    if (
      left < target.scrollLeft ||
      left + tile.offsetWidth > target.scrollLeft + target.clientWidth
    )
      target.scrollLeft = Math.max(0, left - 25);
  }, [selected, viewport]);
  const drag = useRef<{
    key: string;
    start: Point;
    origin: Point;
    last?: Point;
  }>(undefined);
  const [ghost, preview] = useState<{ key: string; point: Point }>();
  const { w, h, points, compact } = layoutGraph(view, viewport);
  if (ghost) points.set(ghost.key, ghost.point);
  const width = Math.max(
    viewport,
    ...Array.from(points.values(), (p) => p.x + w + 20),
  );
  const height = Math.max(
    200,
    ...Array.from(points.values(), (p) => p.y + h + 20),
  );
  const linePath = connectors(points, w, h, width);
  const lookup = new Map(steps?.map((step) => [step.blockId, step]));
  const active = (id: string) => {
    const status = lookup.get(id)?.state;
    return !!status && status !== "idle" && status !== "skipped";
  };
  return (
    <div
      ref={holder}
      className="ve-scene"
      role="region"
      aria-label="Fließdiagramm"
    >
      <div style={{ width, height }} className="ve-canvas">
        <svg width={width} height={height} aria-hidden="true">
          <defs>
            {["control", "material", "information", "muted"].map((kind) => (
              <marker
                key={kind}
                id={"ve-arrow-" + kind}
                markerWidth="7"
                markerHeight="7"
                refX="5"
                refY="3"
                orient="auto"
                markerUnits="userSpaceOnUse"
              >
                <path className={"ve-marker ve-" + kind} d="M0,0 L6,3 L0,6 Z" />
              </marker>
            ))}
          </defs>
          {view.lines.map(({ from, to, edges }, i) => {
            const a = points.get(from)!,
              b = points.get(to)!;
            const taken = edges.some(
              (e) =>
                active(e.from) &&
                active(e.to) &&
                (!e.when || lookup.get(e.from)?.outcome === e.when),
            );
            const edge = edges[0];
            const kind =
              steps && !taken
                ? "muted"
                : edges.every((e) => e.kind === edge.kind)
                  ? (edge.kind ?? "control")
                  : "control";
            const branch = edges.length === 1 && edge.when;
            const endX = b.x + w / 2;
            const mark = branch
              ? branch === "yes"
                ? "Ja"
                : "Nein"
              : edges.length > 1
                ? edges.length + "×"
                : "";
            return (
              <g key={i}>
                <path
                  d={linePath(from, to)}
                  className={"ve-line ve-" + kind}
                  markerEnd={"url(#ve-arrow-" + kind + ")"}
                />
                {mark && b.y >= a.y + h + 31 && (
                  <g
                    transform={
                      "translate(" + (endX + 20) + "," + (b.y - 13) + ")"
                    }
                  >
                    <rect
                      x="-15"
                      y="-10"
                      rx="4"
                      width="30"
                      height="19"
                      fill="white"
                    />
                    <text className="ve-edge-label" textAnchor="middle" y={4}>
                      {mark}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        {view.tiles.map((tile) => {
          const { item, key, members } = tile;
          const pos = points.get(key)!;
          const isBlock = "kind" in item;
          const [label, Icon] = isBlock ? kinds[item.kind] : ["Gruppe", Layers];
          const done = members.filter((b) => active(b.id));
          const blocked = done.some(
            (b) => lookup.get(b.id)?.state === "blocked",
          );
          const step = isBlock ? lookup.get(item.id) : undefined;
          const disabled = linking === item.id;
          const draggable = !linking && !compact;
          let detail = isBlock ? subtitle(item) : members.length + " Bausteine";
          if (steps) {
            if (!done.length)
              detail =
                step?.state === "skipped" ? "Übersprungen" : "Nicht aktiv";
            else if (blocked) detail = "Blockiert";
            else if (!isBlock)
              detail = done.length + " von " + members.length + " aktiv";
            else if (step?.outcome)
              detail = step.outcome === "yes" ? "Ja" : "Nein";
            else if (step?.start !== undefined && step?.end !== undefined)
              detail =
                step.start +
                "–" +
                step.end +
                " min" +
                (step.wait ? " · " + step.wait + " min gewartet" : "");
          }
          return (
            <button
              type="button"
              className="ve-tile"
              key={key}
              style={{ width: w, height: h, left: pos.x, top: pos.y }}
              data-selected={selected === item.id}
              data-blocked={blocked}
              data-kind={isBlock ? item.kind : "group"}
              data-inactive={!!steps && !done.length}
              data-drag={draggable}
              disabled={disabled}
              aria-label={isBlock ? item.name : "Gruppe öffnen · " + item.name}
              title={item.name + " · " + detail}
              onClick={(e) => {
                if (!e.detail || !drag.current?.last) select(tile);
                drag.current = undefined;
              }}
              onPointerDown={(e) => {
                drag.current = undefined;
                if (
                  !draggable ||
                  !e.isPrimary ||
                  e.button !== 0 ||
                  e.pointerType === "touch"
                )
                  return;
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
                  Math.max(14, Math.min(1_000_000, Math.round(n / 4) * 4));
                d.last = {
                  x: round(d.origin.x + dx),
                  y: round(d.origin.y + dy),
                };
                preview({ key, point: d.last });
              }}
              onPointerUp={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const d = drag.current;
                if (d?.last && d.key === key) move(tile, d.last);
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
              <small>{detail}</small>
            </button>
          );
        })}
        {!view.tiles.length && (
          <div className="ve-empty">
            <Boxes />
            Leere Gruppe
            <span>Füge einen Baustein oder eine Untergruppe hinzu.</span>
          </div>
        )}
      </div>
      <div className="ve-legend">
        <span>Ablauf</span>
        <span>Material</span>
        <span>Information</span>
      </div>
    </div>
  );
}
