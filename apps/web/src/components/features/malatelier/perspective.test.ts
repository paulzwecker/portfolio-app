import { describe, expect, it } from "vitest";
import {
  detectCanvas,
  framePoint,
  project,
  stagePoint,
  validQuad,
  videoRect,
  type Quad,
} from "./perspective";

const q: Quad = [
  { x: 0.22, y: 0.15 },
  { x: 0.83, y: 0.28 },
  { x: 0.72, y: 0.82 },
  { x: 0.12, y: 0.72 },
];
function synthetic(quad: Quad, kind: "canvas" | "circle" | "blank" = "canvas") {
  const w = 160,
    h = 120,
    data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = { x: x / (w - 1), y: y / (h - 1) };
      const inside =
        kind === "canvas"
          ? quad.every((a, i) => {
              const b = quad[(i + 1) % 4];
              return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
            })
          : kind === "circle"
            ? Math.hypot(p.x - 0.5, p.y - 0.5) < 0.3
            : false;
      const v = inside ? 232 : 45;
      data.set([v, v, v, 255], 4 * (y * w + x));
    }
  return { data, w, h };
}
describe("canvas perspective", () => {
  it("maps all corners exactly and maps the center projectively", () => {
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ].forEach((p, i) => {
      const result = project(q, p)!;
      expect(result.x).toBeCloseTo(q[i].x, 8);
      expect(result.y).toBeCloseTo(q[i].y, 8);
    });
    const center = project(q, { x: 0.5, y: 0.5 })!;
    expect(center.x).toBeGreaterThan(0.3);
    expect(center.y).toBeGreaterThan(0.3);
    expect(validQuad([q[0], q[2], q[1], q[3]])).toBe(false);
  });
  it("accounts for letterboxed video", () => {
    const r = videoRect(400, 400, 1600, 900);
    expect(r.height).toBe(225);
    expect(r.y).toBe(87.5);
    const p = { x: 0.2, y: 0.8 };
    expect(framePoint(stagePoint(p, r), r)).toEqual(p);
  });
  it("finds bright oblique rectangular canvas", () => {
    const { data, w, h } = synthetic(q);
    const detected = detectCanvas(data, w, h);
    expect(detected).not.toBeNull();
    detected!.forEach((p, i) => {
      expect(p.x).toBeCloseTo(q[i].x, 1);
      expect(p.y).toBeCloseTo(q[i].y, 1);
    });
  });
  it("rejects a circle, blank frame and canvas cut off by frame", () => {
    for (const kind of ["circle", "blank"] as const) {
      const { data, w, h } = synthetic(q, kind);
      expect(detectCanvas(data, w, h)).toBeNull();
    }
    const { data, w, h } = synthetic([
      { x: 0, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.8, y: 0.8 },
      { x: 0, y: 0.8 },
    ]);
    expect(detectCanvas(data, w, h)).toBeNull();
  });
});
