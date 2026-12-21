import type { Asset, Box, Point, Port, Site } from "./model";

export type Camera = Point & { scale: number };
export type Size = { width: number; height: number };
const round = (n: number) => Math.round(n * 100) / 100;
export const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, hi));
export function fit(box: Box, view: Size): Camera {
  const scale = clamp(
    Math.min((view.width - 36) / box.width, (view.height - 137) / box.height),
    0.015,
    36,
  );
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, scale };
}
export const project = (p: Point, c: Camera, v: Size) => ({
  x: (p.x - c.x) * c.scale + v.width / 2,
  y: (p.y - c.y) * c.scale + v.height / 2,
});
export const world = (p: Point, c: Camera, v: Size) => ({
  x: (p.x - v.width / 2) / c.scale + c.x,
  y: (p.y - v.height / 2) / c.scale + c.y,
});
export function zoomAt(c: Camera, view: Size, point: Point, factor: number) {
  const before = world(point, c, view);
  const next = { ...c, scale: clamp(c.scale * factor, 0.015, 60) };
  const after = world(point, next, view);
  return { ...next, x: c.x + before.x - after.x, y: c.y + before.y - after.y };
}
export function place(a: Asset, p: Point, site: Size, grid = 0.1): Asset {
  const snap = (n: number, max: number) =>
    round(clamp(Math.round(n / grid) * grid, 0, max));
  return {
    ...a,
    x: snap(p.x, site.width - a.width),
    y: snap(p.y, site.height - a.height),
  };
}
export function portLocation(asset: Box, port: Port): Point {
  const along = port.offset / 100;
  return {
    x:
      asset.x +
      asset.width * (port.side === "W" ? 0 : port.side === "E" ? 1 : along),
    y:
      asset.y +
      asset.height * (port.side === "N" ? 0 : port.side === "S" ? 1 : along),
  };
}
export function contained(child: Box, hall: Box) {
  return (
    child.x >= hall.x &&
    child.y >= hall.y &&
    child.x + child.width <= hall.x + hall.width &&
    child.y + child.height <= hall.y + hall.height
  );
}
// A pure translation keeps the layout intact. Resizing a hall only changes its boundary.
export function replaceAsset(site: Site, old: Asset, next: Asset): Site {
  const translate =
    old.kind === "hall" &&
    old.width === next.width &&
    old.height === next.height &&
    (old.x !== next.x || old.y !== next.y);
  return {
    ...site,
    assets: site.assets.map((a) => {
      if (a.id === old.id) return next;
      if (translate && a.kind !== "hall" && contained(a, old))
        return {
          ...a,
          x: round(a.x + next.x - old.x),
          y: round(a.y + next.y - old.y),
        };
      return a;
    }),
  };
}
export function gridStep(scale: number) {
  const base = Math.pow(10, Math.floor(Math.log10(14 / scale)));
  return ([1, 2, 5].find((n) => n * base * scale >= 14) ?? 10) * base;
}

// A copied footprint must not cover an existing machine or adopt another hall's contents.
export function freeCopyPosition(site: Site, source: Asset) {
  const obstacles = site.assets.filter(
    (a) => source.kind === "hall" || a.kind !== "hall",
  );
  const within = site.assets.find(
    (a) => a.kind === "hall" && contained(source, a),
  );
  const candidates: Point[] = [];
  for (const a of obstacles) {
    candidates.push(
      { x: a.x + a.width + 1, y: source.y },
      { x: a.x - source.width - 1, y: source.y },
      { x: source.x, y: a.y + a.height + 1 },
      { x: source.x, y: a.y - source.height - 1 },
    );
  }
  const distance = (p: Point) => Math.hypot(p.x - source.x, p.y - source.y);
  const options = candidates
    .map((p) => place(source, p, site))
    .sort((a, b) => distance(a) - distance(b));
  const free = (b: Box) =>
    obstacles.every(
      (a) =>
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y,
    );
  return (
    (within && options.find((a) => contained(a, within) && free(a))) ||
    options.find(free)
  );
}
