import { clamp, world, type Camera, type Size } from "./geometry";
import type { Point } from "./model";

export const maxZoom = 4;

// Keep the floating controls clear of the diagram at fit, even on a phone.
export function diagramView({ width, height }: Size): Size {
  return { width: Math.max(1, width), height: Math.max(1, height - 56) };
}

export function fitDiagram(size: Size & Partial<Point>, view: Size): Camera {
  return {
    x: (size.x ?? 0) + size.width / 2,
    y: (size.y ?? 0) + size.height / 2,
    scale: Math.min(
      1,
      Math.max(1, view.width - 32) / Math.max(1, size.width),
      Math.max(1, view.height - 32) / Math.max(1, size.height),
    ),
  };
}

// A pan moves the anchor, a zoom changes the scale and a pinch does both.
export function moveDiagram(
  camera: Camera,
  view: Size,
  from: Point,
  to: Point,
  factor: number,
  minZoom: number,
): Camera {
  const scale = clamp(camera.scale * factor, minZoom, maxZoom);
  const before = world(from, camera, view);
  const after = world(to, { ...camera, scale }, view);
  return {
    x: camera.x + before.x - after.x,
    y: camera.y + before.y - after.y,
    scale,
  };
}

export function gesture([a, b]: Point[]) {
  if (!b) return { center: a, distance: 1 };
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}
