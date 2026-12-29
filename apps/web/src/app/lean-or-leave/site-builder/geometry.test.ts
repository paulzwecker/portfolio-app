import { describe, expect, it } from "vitest";
import { createAsset, exampleSite } from "./example";
import {
  freeCopyPosition,
  contained,
  place,
  placeAtPoint,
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
      ...site,
      x: 0,
      y: 0,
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
