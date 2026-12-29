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

// Both axes of the floor-plan preview use the image width as one unit.
export function calibratedWidth(start: Point, end: Point, metres: number) {
  const span = Math.hypot(end.x - start.x, end.y - start.y);
  const width = round(metres / span);
  if (Number.isFinite(width) && width >= 0.1 && width <= 100000) return width;
}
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
// A new block is centred under the pointer. The preview and insertion must
// agree on both the clamped footprint and the grid-snapped top left corner.
export function placeAtPoint(a: Asset, p: Point, site: Size, grid: number) {
  if (p.x < 0 || p.y < 0 || p.x > site.width || p.y > site.height) return;
  const width = Math.min(a.width, site.width);
  const height = Math.min(a.height, site.height);
  return place(
    { ...a, width, height },
    { x: p.x - width / 2, y: p.y - height / 2 },
    site,
    grid,
  );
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
export function envelope(assets: Asset[]): Box {
  const x = Math.min(...assets.map((a) => a.x));
  const y = Math.min(...assets.map((a) => a.y));
  return {
    x,
    y,
    width: Math.max(...assets.map((a) => a.x + a.width)) - x,
    height: Math.max(...assets.map((a) => a.y + a.height)) - y,
  };
}

// A hall may contain part of a group. Resolve both rules before moving anything.
export function assembly(site: Site, selection: string[]): Asset[] {
  const members = new Set(selection);
  const groups = new Set<string>();
  const pending = site.assets.filter((a) => members.has(a.id));
  for (const item of pending) {
    const group =
      item.groupId && !groups.has(item.groupId) ? item.groupId : undefined;
    if (group) groups.add(group);
    if (!group && item.kind !== "hall") continue;
    for (const a of site.assets) {
      if (members.has(a.id)) continue;
      if (
        (group && group === a.groupId) ||
        (item.kind === "hall" && a.kind !== "hall" && contained(a, item))
      ) {
        pending.push(a);
        members.add(a.id);
      }
    }
  }
  return pending;
}

// Clamp a single translation for all members. A resize only affects the selected object.
export function replaceAsset(site: Site, old: Asset, next: Asset): Site {
  const translate =
    (old.kind === "hall" || old.groupId) &&
    old.width === next.width &&
    old.height === next.height &&
    (old.x !== next.x || old.y !== next.y);
  if (!translate)
    return {
      ...site,
      assets: site.assets.map((a) => (a.id === old.id ? next : a)),
    };
  const members = assembly(site, [old.id]);
  const box = envelope(members);
  const dx = clamp(next.x - old.x, -box.x, site.width - box.x - box.width);
  const dy = clamp(next.y - old.y, -box.y, site.height - box.y - box.height);
  const moving = new Set(members);
  return {
    ...site,
    assets: site.assets.map((a) =>
      moving.has(a)
        ? {
            ...(a.id === old.id ? next : a),
            x: round(a.x + dx),
            y: round(a.y + dy),
          }
        : a,
    ),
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
