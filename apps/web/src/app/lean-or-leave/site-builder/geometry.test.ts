import { describe, expect, it } from "vitest";
import { createAsset, exampleSite, emptySite } from "./example";
import { copySelection } from "./map-groups";
import {
  freeCopyPosition,
  contained,
  place,
  placeAtPoint,
  placeInside,
  storageParent,
  portLocation,
  project,
  world,
  zoomAt,
  replaceAsset,
  fit,
  gridStep,
  calibratedWidth,
} from "./geometry";
import { withoutAsset } from "./model";
import { parseProject } from "./storage";

describe("Plant map", () => {
  it("uses a measured line to scale the full image in metres", () => {
    const start = { x: 0.1, y: 0.3 };
    expect(calibratedWidth(start, { x: 0.4, y: 0.7 }, 25)).toBe(50);
    expect(calibratedWidth(start, { x: 0.1, y: 1.8 }, 150)).toBe(100);
    expect(calibratedWidth(start, start, 20)).toBeUndefined();
    expect(calibratedWidth(start, { x: 0.5, y: 0.3 }, 0)).toBeUndefined();
    expect(calibratedWidth(start, { x: 0.5, y: 0.3 }, NaN)).toBeUndefined();
  });
  it("centres the camera and keeps the selected location fixed throughout a zoom", () => {
    const size = { width: 800, height: 500 },
      view = { width: 390, height: 600 };
    const camera = fit({ ...size, x: 0, y: 0 }, view);
    expect(project({ x: 400, y: 250 }, camera, view)).toEqual({
      x: 195,
      y: 300,
    });
    const p = { x: 156, y: 222 },
      worldPoint = world(p, camera, view);
    const projected = project(worldPoint, zoomAt(camera, view, p, 7), view);
    expect(projected.x).toBeCloseTo(p.x);
    expect(projected.y).toBeCloseTo(p.y);
    for (const scale of [0.015, 0.7, 1, 7, 60])
      expect(gridStep(scale) * scale).toBeGreaterThanOrEqual(14);
  });
  it("previews the same snapped block at any zoom, even at the plant edge", () => {
    const site = { width: 80, height: 60 };
    const mixer = createAsset("mixer", []);
    const view = { width: 500, height: 300 };
    const point = { x: 41.24, y: 29.87 };
    for (const scale of [0.7, 2, 12]) {
      const camera = { x: 45, y: 25, scale };
      const at = world(project(point, camera, view), camera, view);
      expect(placeAtPoint(mixer, at, site, 1)).toMatchObject({ x: 36, y: 24 });
      expect(placeAtPoint(mixer, at, site, 0.1)).toMatchObject({
        x: 36.2,
        y: 24.4,
      });
    }
    expect(placeAtPoint(mixer, { x: 80, y: 59 }, site, 1)).toMatchObject({
      x: 70,
      y: 49,
    });
    expect(placeAtPoint(mixer, { x: 81, y: 59 }, site, 1)).toBeUndefined();
    const hall = createAsset("hall", []);
    expect(placeAtPoint(hall, point, site, 1)).toMatchObject({
      width: 26.6,
      height: 20,
      x: 28,
      y: 20,
    });
    expect(hall.width).toBeGreaterThan(site.width);
  });
  it("snaps within the perimeter, moves equipment with a hall, preserves dock locations relative to a machine", () => {
    const site = exampleSite(),
      hall = site.assets.find((a) => a.id === "prod")!,
      mixer = site.assets.find((a) => a.id === "M3")!;
    expect(place(mixer, { x: -25, y: 500 }, site, 1)).toMatchObject({
      x: 0,
      y: 488,
    });
    const moved = replaceAsset(
      site,
      hall,
      place(hall, { x: 300.24, y: 211.45 }, site, 1),
    );
    const m = moved.assets.find((a) => a.id === mixer.id)!;
    expect(m).toMatchObject({ x: mixer.x + 10, y: mixer.y + 25 });
    expect(portLocation(m, m.ports[1])).toEqual({
      x: m.x + m.width,
      y: m.y + m.height / 2,
    });
    expect(moved.assets.find((a) => a.id === "west")).toEqual(
      site.assets.find((a) => a.id === "west"),
    );
    expect(
      replaceAsset(site, hall, { ...hall, width: 100 }).assets.find(
        (a) => a.id === "M3",
      ),
    ).toEqual(mixer);
  });
  it("cleans up product routes, rework and qualifications on deletion", () => {
    const site = exampleSite();
    const canSupply = site.products.map((p) =>
      p.links[0].pairs.some(([a, b]) => a === "M3" && b === "F2"),
    );
    expect(canSupply).toEqual([false, true]);
    const next = withoutAsset(withoutAsset(site, "M3"), "U2");
    expect(next.people.every((p) => !p.skills.includes("M3"))).toBe(true);
    expect(parseProject(JSON.stringify(next))).toEqual(next);
  });
});

it("keeps copies clear of their original equipment", () => {
  const site = exampleSite();
  for (const id of ["M3", "prod"]) {
    const source = site.assets.find((a) => a.id === id)!;
    const copy = freeCopyPosition(site, source)!;
    expect(copy).toBeDefined();
    expect(contained(source, copy)).toBe(false);
    if (id === "prod")
      expect(site.assets.some((a) => contained(a, copy))).toBe(false);
  }
});

describe("New buildings and nested storage", () => {
  it.each([
    [160, 100],
    [80, 60],
    [1, 1],
    [1, 300],
    [100, 2],
    [800, 500],
  ])("limits the default footprint on %s × %s m sites", (width, height) => {
    const site = { width, height };
    const building = placeAtPoint(
      createAsset("hall", []),
      { x: width / 2, y: height / 2 },
      site,
      1,
    )!;
    expect(building.width * building.height).toBeLessThanOrEqual(
      (width * height) / 8,
    );
    expect(building.width).toBeGreaterThanOrEqual(0.1);
    expect(building.height).toBeGreaterThanOrEqual(0.1);
    expect(contained(building, { x: 0, y: 0, ...site })).toBe(true);
  });
  it("finds the nearest free space instead of enclosing equipment, and rejects a full site", () => {
    const mixer = { ...createAsset("mixer", []), x: 75, y: 45 };
    const site = { ...emptySite(), width: 160, height: 100, assets: [mixer] };
    const point = { x: 80, y: 50 };
    const building = placeAtPoint(createAsset("hall", []), point, site, 1)!;
    expect(building).toMatchObject({ x: 53, y: 11 });
    const moved = replaceAsset(
      { ...site, assets: [mixer, building] },
      building,
      { ...building, y: 51 },
    );
    expect(moved.assets[0]).toBe(mixer);
    expect(
      placeAtPoint(
        createAsset("hall", []),
        point,
        {
          ...site,
          assets: [{ ...mixer, x: 0, y: 0, width: 160, height: 100 }],
        },
        1,
      ),
    ).toBeUndefined();
  });
  it("places shelves within the smallest room by pointer, and preserves group offsets on move and copy", () => {
    const site = { ...emptySite(), width: 160, height: 100 };
    const point = { x: 80, y: 50 };
    const hall = placeAtPoint(createAsset("hall", []), point, site, 1)!;
    site.assets.push(hall);
    const room = placeInside(site, createAsset("room", []), hall)!;
    expect(room.storage?.parentId).toBe(hall.id);
    site.assets.push(room);
    const rack = placeAtPoint(
      createAsset("rack", []),
      { x: room.x + 0.1, y: room.y + 0.1 },
      site,
      1,
    )!;
    expect(rack).toMatchObject({
      width: 5.4,
      height: 1.2,
      storage: { parentId: room.id },
    });
    expect(contained(rack, room)).toBe(true);
    expect(
      storageParent(rack, [
        { ...room, width: room.width + 1, id: "bigger" },
        room,
      ]),
    ).toBe(room);
    site.assets.push(rack);
    const other = placeInside(site, createAsset("rack", site.assets), room)!;
    expect(other.storage?.parentId).toBe(room.id);
    expect(
      other.y >= rack.y + rack.height || other.x >= rack.x + rack.width,
    ).toBe(true);
    site.assets.push(other);
    const moved = replaceAsset(site, hall, { ...hall, x: hall.x + 10 });
    expect(moved.assets[1].x).toBe(room.x + 10);
    expect(moved.assets[2].x).toBe(rack.x + 10);
    expect(moved.assets[3].x).toBe(other.x + 10);
    expect(moved.assets[1].capacity).toBe(16);
    const [building, store, shelf] = moved.assets;
    const shifted = replaceAsset(moved, store, { ...store, x: store.x + 2 });
    expect(shifted.assets[2].x).toBe(shelf.x + 2);
    expect(shifted.assets[0]).toEqual(building);
    const duplicated = copySelection(shifted, [store.id])!;
    const copies = duplicated.copies;
    expect(copies).toHaveLength(3);
    expect(copies[1].storage?.parentId).toBe(copies[0].id);
    expect(copies[2].storage?.parentId).toBe(copies[0].id);
    expect(parseProject(JSON.stringify(duplicated.site))).toEqual(
      duplicated.site,
    );
    const detached = replaceAsset(moved, shelf, { ...shelf, x: 0, y: 0 });
    expect(detached.assets[2].storage?.parentId).toBeUndefined();
    expect(detached.assets[1].capacity).toBe(8);
    const resized = replaceAsset(moved, store, { ...store, width: 1 });
    expect(resized.assets[2].storage?.parentId).toBeUndefined();
    expect(resized.assets[3].storage?.parentId).toBeUndefined();
    expect(store.storage?.parentId).toBe(hall.id);
  });
  it("fits fresh small racks inside legacy rooms and leaves existing footprints alone", () => {
    const room = {
      ...createAsset("freezer", []),
      x: 3,
      y: 7,
      width: 2,
      height: 1,
    };
    const site = { ...emptySite(), assets: [room] };
    expect(
      placeInside(site, createAsset("rack", []), {
        ...room,
        width: 6,
        height: 2,
      }),
    ).toMatchObject({
      width: 5.4,
      height: 1.2,
    });
    const newShelf = placeInside(site, createAsset("rack", []), room)!;
    expect(contained(newShelf, room)).toBe(true);
    expect(newShelf.storage?.parentId).toBe(room.id);
    expect(placeInside(site, createAsset("room", []), room)).toBeUndefined();
    expect(
      placeInside(
        { ...site, assets: [room, newShelf] },
        createAsset("rack", []),
        room,
      ),
    ).toBeUndefined();
    expect(exampleSite().assets.find((a) => a.id === "R1")).toMatchObject({
      width: 7,
      height: 11,
    });
  });
});
