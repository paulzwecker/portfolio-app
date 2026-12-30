import type { Asset, Box, Point, Port, Site } from "./model";
import { isRoom, syncStorage } from "./storage-layout";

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
// A third per axis leaves room around a new building even on a narrow
// site. Only default dimensions are capped; measured drawings stay exact.
export function buildingSize(
  site: Size,
  template: Size,
  given: Partial<Size> = {},
): Size {
  const maxArea = (site.width * site.height) / 8;
  const dimension = (nominal: number, span: number, other?: number) =>
    Math.floor(
      Math.min(nominal, span / 3, other ? maxArea / other : Infinity) * 10,
    ) / 10;
  return {
    width: given.width ?? dimension(template.width, site.width, given.height),
    height:
      given.height ?? dimension(template.height, site.height, given.width),
  };
}

function canNest(child: Asset, parent: Asset) {
  return child.kind === "rack"
    ? isRoom(parent)
    : isRoom(child) && parent.kind === "hall";
}

export function storageParent(asset: Asset, assets: Asset[]) {
  if (asset.kind !== "rack" && !isRoom(asset)) return;
  let smallest: Asset | undefined;
  for (const candidate of assets) {
    if (
      canNest(asset, candidate) &&
      contained(asset, candidate) &&
      (!smallest ||
        candidate.width * candidate.height < smallest.width * smallest.height)
    )
      smallest = candidate;
  }
  return smallest;
}

export function withStorageParent(asset: Asset, assets: Asset[]): Asset {
  const parentId = storageParent(asset, assets)?.id;
  if (parentId === asset.storage?.parentId) return asset;
  return { ...asset, storage: { ...asset.storage, parentId } };
}

// Find the nearest free grid position. Only obstacle edges can improve on
// the desired X. At each candidate X, scan vertical gaps in a single pass.
function nearestFree(
  asset: Asset,
  area: Box,
  obstacles: Asset[],
  grid: number,
  gap = 0,
): Asset | undefined {
  const left = area.x + gap,
    top = area.y + gap;
  const right = area.x + area.width - gap - asset.width;
  const bottom = area.y + area.height - gap - asset.height;
  if (right < left - 1e-8 || bottom < top - 1e-8) return;
  const down = (n: number) => round(Math.floor(n / grid + 1e-8) * grid);
  const up = (n: number) => round(Math.ceil(n / grid - 1e-8) * grid);
  const xs = new Set([clamp(asset.x, left, right), left, right]);
  for (const a of obstacles) {
    xs.add(down(a.x - asset.width - gap));
    xs.add(up(a.x + a.width + gap));
  }
  const sorted = obstacles.toSorted((a, b) => a.y - b.y);
  let nearest: Asset | undefined;
  let best = Infinity;
  for (const x of xs) {
    if (x < left - 1e-8 || x > right + 1e-8 || Math.abs(x - asset.x) >= best)
      continue;
    const consider = (from: number, to: number) => {
      if (from > to + 1e-8) return;
      const y = clamp(asset.y, from, to);
      const distance = Math.hypot(x - asset.x, y - asset.y);
      if (distance < best) {
        best = distance;
        nearest = {
          ...asset,
          x: clamp(round(x), left, right),
          y: clamp(round(y), from, to),
        };
      }
    };
    let from = top;
    for (const a of sorted) {
      if (
        x + asset.width + gap <= a.x + 1e-8 ||
        a.x + a.width + gap <= x + 1e-8
      )
        continue;
      if (a.y >= area.y + area.height - 1e-8) break;
      if (a.y + a.height <= area.y + 1e-8) continue;
      consider(from, Math.min(bottom, down(a.y - asset.height - gap)));
      from = Math.max(from, up(a.y + a.height + gap));
      if (from > bottom + 1e-8) break;
    }
    consider(from, bottom);
    if (!best) break;
  }
  return nearest;
}

export function placeInside(
  site: Pick<Site, "assets">,
  fresh: Asset,
  parent: Asset,
  point?: Point,
  grid = 0.1,
) {
  if (!canNest(fresh, parent)) return;
  const fit = (size: number, span: number) =>
    size <= span ? size : span >= 3 ? span - 2 : span;
  const width = fit(fresh.width, parent.width),
    height = fit(fresh.height, parent.height);
  const snap = (n: number) => round(Math.round(n / grid) * grid);
  const candidate = {
    ...fresh,
    width,
    height,
    x: point ? snap(point.x - width / 2) : parent.x + 1,
    y: point ? snap(point.y - height / 2) : parent.y + 1,
    storage: { ...fresh.storage, parentId: parent.id },
  };
  const obstacles = site.assets.filter(
    (a) => a.id !== fresh.id && a.id !== parent.id && a.kind !== "hall",
  );
  return (
    nearestFree(candidate, parent, obstacles, grid, 1) ??
    nearestFree(candidate, parent, obstacles, grid)
  );
}

// The preview and insertion share the same dimensions, parent and position.
export function placeAtPoint(
  a: Asset,
  p: Point,
  site: Size & { assets?: Asset[] },
  grid: number,
) {
  if (p.x < 0 || p.y < 0 || p.x > site.width || p.y > site.height) return;
  const assets = site.assets ?? [];
  const parent = storageParent({ ...a, ...p, width: 0, height: 0 }, assets);
  if (parent) return placeInside({ assets }, a, parent, p, grid);
  const { width, height } =
    a.kind === "hall"
      ? buildingSize(site, a)
      : {
          width: Math.min(a.width, site.width),
          height: Math.min(a.height, site.height),
        };
  const candidate = place(
    { ...a, width, height },
    { x: p.x - width / 2, y: p.y - height / 2 },
    site,
    grid,
  );
  if (a.kind === "hall")
    return nearestFree(
      candidate,
      { x: 0, y: 0, width: site.width, height: site.height },
      assets,
      grid,
    );
  return withStorageParent(candidate, assets);
}
export function portLocation(
  asset: Box,
  port: Pick<Port, "side" | "offset">,
): Point {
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
    child.x >= hall.x - 1e-8 &&
    child.y >= hall.y - 1e-8 &&
    child.x + child.width <= hall.x + hall.width + 1e-8 &&
    child.y + child.height <= hall.y + hall.height + 1e-8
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
    if (!group && item.kind !== "hall" && !isRoom(item)) continue;
    for (const a of site.assets) {
      if (members.has(a.id)) continue;
      if (
        (group && group === a.groupId) ||
        a.storage?.parentId === item.id ||
        (item.kind === "hall" &&
          a.kind !== "hall" &&
          !a.storage?.parentId &&
          contained(a, item))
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
  const resized = old.width !== next.width || old.height !== next.height;
  const moved = old.x !== next.x || old.y !== next.y;
  if (!resized && !moved)
    return {
      ...site,
      assets: site.assets.map((a) => (a.id === old.id ? next : a)),
    };
  const members =
    !resized && (old.kind === "hall" || isRoom(old) || old.groupId)
      ? assembly(site, [old.id])
      : [old];
  const box = envelope(members);
  const dx = clamp(next.x - old.x, -box.x, site.width - box.x - box.width);
  const dy = clamp(next.y - old.y, -box.y, site.height - box.y - box.height);
  const moving = new Set(members.map((a) => a.id));
  const assets = site.assets.map((a) =>
    a.id === old.id && members.length === 1
      ? next
      : moving.has(a.id)
        ? {
            ...(a.id === old.id ? next : a),
            x: round(a.x + dx),
            y: round(a.y + dy),
          }
        : a,
  );
  return syncStoragePositions({ ...site, assets }, moving);
}

// Crossing a room boundary changes inheritance. Moving the room itself
// keeps existing children, but must not adopt a rack just by covering it.
export function syncStoragePositions(site: Site, moved: ReadonlySet<string>) {
  return syncStorage({
    ...site,
    assets: site.assets.map((a) =>
      moved.has(a.id) || (a.storage?.parentId && moved.has(a.storage.parentId))
        ? withStorageParent(a, site.assets)
        : a,
    ),
  });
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
  const parent = storageParent(source, site.assets);
  const hall = site.assets.find(
    (a) => a.kind === "hall" && contained(source, a),
  );
  const areas = new Set([
    parent,
    hall,
    { x: 0, y: 0, width: site.width, height: site.height },
  ]);
  for (const area of areas) {
    if (!area || (source.kind === "hall" && area === hall)) continue;
    const blockers =
      area === parent ? obstacles.filter((a) => a !== parent) : obstacles;
    const copy =
      nearestFree(source, area, blockers, 0.1, 1) ??
      nearestFree(source, area, blockers, 0.1);
    if (copy) return withStorageParent(copy, site.assets);
  }
}
