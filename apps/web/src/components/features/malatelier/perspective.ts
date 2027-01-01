/** All corners are ordered clockwise, starting top left; positions are normalized to the video. */
export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];
export const initialQuad: Quad = [
  { x: 0.15, y: 0.15 },
  { x: 0.85, y: 0.15 },
  { x: 0.85, y: 0.85 },
  { x: 0.15, y: 0.85 },
];
const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
export function area(points: Point[]) {
  return (
    Math.abs(
      points.reduce((sum, p, i) => {
        const q = points[(i + 1) % points.length];
        return sum + p.x * q.y - q.x * p.y;
      }, 0),
    ) / 2
  );
}
export function validQuad(q: Quad) {
  return (
    area(q) > 0.012 &&
    q.every(
      (p, i) =>
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        cross(p, q[(i + 1) % 4], q[(i + 2) % 4]) > 0.0001,
    )
  );
}
export function videoRect(w: number, h: number, vw: number, vh: number) {
  const scale = Math.min(w / vw, h / vh);
  const width = vw * scale,
    height = vh * scale;
  return { x: (w - width) / 2, y: (h - height) / 2, width, height };
}
export function stagePoint(p: Point, r: ReturnType<typeof videoRect>): Point {
  return { x: r.x + p.x * r.width, y: r.y + p.y * r.height };
}
export function framePoint(p: Point, r: ReturnType<typeof videoRect>): Point {
  return {
    x: Math.min(1, Math.max(0, (p.x - r.x) / r.width)),
    y: Math.min(1, Math.max(0, (p.y - r.y) / r.height)),
  };
}
/** Exact projective transform from the unit square into the target quadrilateral. */
export function homography(q: Quad) {
  const [a, b, c, d] = q;
  const dx1 = b.x - c.x,
    dx2 = d.x - c.x,
    dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y,
    dy2 = d.y - c.y,
    dy3 = a.y - b.y + c.y - d.y;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-10) return null;
  const g = (dx3 * dy2 - dx2 * dy3) / det,
    h = (dx1 * dy3 - dx3 * dy1) / det;
  return {
    a: b.x - a.x + g * b.x,
    b: d.x - a.x + h * d.x,
    c: a.x,
    d: b.y - a.y + g * b.y,
    e: d.y - a.y + h * d.y,
    f: a.y,
    g,
    h,
  };
}
export function project(q: Quad, p: Point): Point | null {
  const m = homography(q);
  if (!m) return null;
  const z = m.g * p.x + m.h * p.y + 1;
  return {
    x: (m.a * p.x + m.b * p.y + m.c) / z,
    y: (m.d * p.x + m.e * p.y + m.f) / z,
  };
}
export function perspectiveMatrix(q: Quad, size = 100) {
  const m = homography(q);
  if (!m) return undefined;
  return `matrix3d(${m.a / size},${m.d / size},0,${m.g / size},${m.b / size},${m.e / size},0,${m.h / size},0,0,1,0,${m.c},${m.f},0,1)`;
}
function hull(points: Point[]) {
  const sorted = points.sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: Point[] = [],
    upper: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 0)
      lower.pop();
    lower.push(p);
  }
  for (const p of sorted.slice().reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 0)
      upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
function fourCorners(points: Point[]): Quad | null {
  if (points.length < 4) return null;
  const corners = points.slice();
  while (corners.length > 4) {
    let idx = 0,
      min = Infinity;
    for (let i = 0; i < corners.length; i++) {
      const a = corners[(i + corners.length - 1) % corners.length],
        b = corners[i],
        c = corners[(i + 1) % corners.length];
      const s = Math.abs(cross(a, b, c));
      if (s < min) {
        min = s;
        idx = i;
      }
    }
    corners.splice(idx, 1);
  }
  let top = 0;
  for (let i = 1; i < 4; i++)
    if (corners[i].x + corners[i].y < corners[top].x + corners[top].y) top = i;
  const q = corners.slice(top).concat(corners.slice(0, top)) as Quad;
  return validQuad(q) ? q : null;
}
/** Lightweight detection for a bright, contrasting rectangular canvas.
 * Sample only a small video frame; reject frame borders, round objects and weak quadrilaterals.
 */
export function detectCanvas(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): Quad | null {
  if (w < 16 || h < 16 || data.length !== w * h * 4) return null;
  const n = w * h,
    gray = new Uint8Array(n),
    hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.round(
      0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2],
    );
    gray[i] = v;
    hist[v]++;
    total += v;
  }
  let weight = 0,
    sum = 0,
    best = -1,
    threshold = 128;
  for (let v = 0; v < 255; v++) {
    weight += hist[v];
    sum += hist[v] * v;
    if (!weight || weight === n) continue;
    const d = sum / weight - (total - sum) / (n - weight);
    const between = weight * (n - weight) * d * d;
    if (between > best) {
      best = between;
      threshold = v;
    }
  }
  if (best < 0) return null;
  let winner: Quad | null = null,
    score = 0;
  for (const limit of new Set([
    Math.max(90, threshold + 12),
    Math.max(130, threshold + 35),
    180,
    210,
  ])) {
    const visited = new Uint8Array(n),
      queue = new Int32Array(n);
    for (let start = 0; start < n; start++) {
      if (visited[start] || gray[start] < limit) continue;
      let head = 0,
        tail = 1,
        border = false;
      queue[0] = start;
      visited[start] = 1;
      const points: Point[] = [];
      while (head < tail) {
        const p = queue[head++],
          x = p % w,
          y = Math.floor(p / w);
        if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) border = true;
        let edge = false;
        for (const [nx, ny] of [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ]) {
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) {
            edge = true;
            continue;
          }
          const k = ny * w + nx;
          if (gray[k] < limit) {
            edge = true;
            continue;
          }
          if (!visited[k]) {
            visited[k] = 1;
            queue[tail++] = k;
          }
        }
        if (edge) points.push({ x: x / (w - 1), y: y / (h - 1) });
      }
      if (border || tail < n * 0.04 || tail > n * 0.88 || points.length < 4)
        continue;
      const shape = hull(points),
        q = fourCorners(shape);
      if (!q) continue;
      const a = area(q),
        ha = area(shape),
        fill = tail / n / ha;
      if (a / ha < 0.9 || fill < 0.72 || fill > 1.16 || a < 0.04) continue;
      const candidate = a * (a / ha) * Math.min(fill, 1 / fill);
      if (candidate > score) {
        winner = q;
        score = candidate;
      }
    }
  }
  return winner;
}
