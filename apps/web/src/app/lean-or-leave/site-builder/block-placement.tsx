import type { DragEvent } from "react";
import { createAsset } from "./example";
import {
  clamp,
  placeAtPoint,
  project,
  type Camera,
  type Size,
} from "./geometry";
import { names, type Kind, type Point, type Site } from "./model";

const prefix = "application/x-werk-";

export function startBlockDrag(e: DragEvent<HTMLButtonElement>, kind: Kind) {
  e.dataTransfer.effectAllowed = "copy";
  // During dragover browsers expose types, but protect the payload until drop.
  e.dataTransfer.setData(prefix + kind, kind);
  const icon = e.currentTarget.querySelector("svg");
  if (icon) e.dataTransfer.setDragImage(icon, -10, -10);
}

export function draggedBlock(data: DataTransfer): Kind | undefined {
  const type = data.types.find((t) => t.startsWith(prefix));
  const kind = type?.slice(prefix.length);
  if (kind && Object.hasOwn(names, kind)) return kind as Kind;
}

export function BlockPreview({
  kind,
  point,
  camera,
  view,
  site,
  grid,
}: {
  kind: Kind;
  point: Point;
  camera: Camera;
  view: Size;
  site: Site;
  grid: number;
}) {
  const a = placeAtPoint(createAsset(kind, [], "preview"), point, site, grid);
  if (!a) return null;
  const { x, y } = project(a, camera, view);
  const width = a.width * camera.scale;
  const height = a.height * camera.scale;
  const parent =
    a.storage?.parentId &&
    site.assets.find((item) => item.id === a.storage?.parentId);
  const label =
    names[kind] +
    " · " +
    a.width +
    " × " +
    a.height +
    " m" +
    (parent ? " · " + parent.name.slice(0, 20) : "");
  const edge = Math.min(view.width / 2, label.length * 3.6);
  return (
    <g
      pointerEvents="none"
      role="img"
      aria-label={"Placement preview · " + label}
    >
      <rect
        data-block-preview={kind}
        x={x}
        y={y}
        width={width}
        height={height}
        rx={2}
        fill="var(--orange)"
        fillOpacity={0.25}
        stroke="var(--action)"
        strokeDasharray="5 3"
        strokeWidth={2}
        style={{ filter: "drop-shadow(0 3px 4px #17202e38)" }}
      />
      <text
        x={clamp(x + width / 2, edge, view.width - edge)}
        y={clamp(y - 8, 16, view.height - 4)}
        textAnchor="middle"
        paintOrder="stroke"
        stroke="var(--paper)"
        strokeWidth={4}
        fill="var(--action)"
        fontSize={12}
        fontWeight={700}
      >
        {label}
      </text>
    </g>
  );
}
