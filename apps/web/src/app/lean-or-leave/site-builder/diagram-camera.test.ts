import { describe, expect, it } from "vitest";
import {
  diagramView,
  fitDiagram,
  gesture,
  maxZoom,
  moveDiagram,
} from "./diagram-camera";
import { project, world } from "./geometry";

describe("Diagram camera", () => {
  const view = diagramView({ width: 360, height: 500 });

  it.each([
    { width: 1300, height: 2400 },
    { width: 50000, height: 800 },
    { width: 100, height: 80 },
  ])(
    "fits $width × $height without covering any blocks with controls",
    (size) => {
      const fit = fitDiagram(size, view);
      expect(fit.scale).toBeLessThanOrEqual(1);
      expect(fit.scale).toBeGreaterThan(0);
      const start = project({ x: 0, y: 0 }, fit, view);
      const end = project({ x: size.width, y: size.height }, fit, view);
      expect(start.x).toBeGreaterThanOrEqual(15.99);
      expect(start.y).toBeGreaterThanOrEqual(15.99);
      expect(start.x + end.x).toBeCloseTo(view.width);
      expect(start.y + end.y).toBeCloseTo(view.height);
      expect(end.y).toBeLessThanOrEqual(500 - 56);
    },
  );

  it("fits negative node positions without shifting the world origin", () => {
    const fit = fitDiagram(
      { x: -800, y: -900, width: 2000, height: 3000 },
      view,
    );
    expect(project({ x: 200, y: 600 }, fit, view)).toEqual({
      x: view.width / 2,
      y: view.height / 2,
    });
    expect(project({ x: -800, y: -900 }, fit, view).y).toBeCloseTo(16);
  });

  it("keeps the cursor over the same point at both zoom limits", () => {
    const cursor = { x: 29, y: 241 };
    const camera = { x: 44, y: 12, scale: 1 };
    const anchor = world(cursor, camera, view);
    for (const [factor, scale] of [
      [100, maxZoom],
      [0.001, 0.1],
    ]) {
      const next = moveDiagram(camera, view, cursor, cursor, factor, 0.1);
      expect(next.scale).toBe(scale);
      expect(project(anchor, next, view).x).toBeCloseTo(cursor.x);
      expect(project(anchor, next, view).y).toBeCloseTo(cursor.y);
    }
  });

  it("pans and pinches together, then continues with one finger without jumping", () => {
    const camera = { x: 20, y: 40, scale: 0.8 };
    const from = gesture([
      { x: 0, y: 20 },
      { x: 80, y: 20 },
    ]);
    const to = gesture([
      { x: 60, y: 90 },
      { x: 220, y: 90 },
    ]);
    const anchor = world(from.center, camera, view);
    const next = moveDiagram(
      camera,
      view,
      from.center,
      to.center,
      to.distance / from.distance,
      0.1,
    );
    expect(next.scale).toBeCloseTo(1.6);
    expect(project(anchor, next, view)).toEqual(to.center);
    const first = gesture([{ x: 60, y: 90 }]);
    const last = gesture([{ x: 50, y: 120 }]);
    const pan = moveDiagram(
      next,
      view,
      first.center,
      last.center,
      last.distance / first.distance,
      0.1,
    );
    expect(pan.scale).toEqual(next.scale);
    expect(project(anchor, pan, view)).toEqual({ x: 130, y: 120 });
  });
});
