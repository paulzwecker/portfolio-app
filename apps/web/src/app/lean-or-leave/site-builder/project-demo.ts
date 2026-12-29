import { names, type Kind, type Box } from "./model";
import { compatible, isRecord, type ProjectDocument } from "./project-model";
import { intakeSummary } from "./intake-summary";
import { simulateWeek } from "./week-engine";
import { standardWeek } from "./week-defaults";

const metrics = [
  "area",
  "on_time",
  "orders",
  "baseline_area",
  "baseline_on_time",
  "completed",
  "lots",
] as const;
type Measures = Record<(typeof metrics)[number], number>;
export type Demo = {
  assets: (Box & { kind: Kind })[];
  people: number;
  products: number;
  materials: number;
  quality: number;
} & Partial<Measures>;

// This is a separate public contract. Never spread a private object into it.
export function makeDemo(
  doc: ProjectDocument,
  layout: boolean,
  results: boolean,
): Demo {
  const { site, study } = doc;
  const snap = (n: number, total: number) =>
    Math.max(0, Math.min(100, 5 * Math.round((n * 20) / total)));
  const demo: Demo = {
    assets: layout
      ? site.assets.map((a) => ({
          kind: a.kind,
          x: Math.min(95, snap(a.x, site.width)),
          y: Math.min(95, snap(a.y, site.height)),
          width: Math.max(5, snap(a.width, site.width)),
          height: Math.max(5, snap(a.height, site.height)),
        }))
      : [],
    people:
      site.people.length +
      (site.teams?.Warehouse?.length ?? 0) +
      (site.teams?.Lab?.length ?? 0),
    products: site.products.length,
    materials: site.materials?.length ?? 0,
    quality: intakeSummary(site).percent,
  };
  if (results) {
    if (!study || !compatible(site, study))
      throw Error("No matching trial saved.");
    const a = simulateWeek(site, study.plan, standardWeek()),
      b = simulateWeek(site, study.plan, study.options);
    Object.assign(demo, {
      area: Math.round(b.area),
      baseline_area: Math.round(a.area),
      orders: b.totalOrders,
      on_time: b.onTime,
      baseline_on_time: a.onTime,
      lots: b.lots.length,
      completed: b.lots.filter((l) => l.status === "complete").length,
    });
  }
  return demo;
}
function count(x: unknown, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof x !== "number" || !Number.isSafeInteger(x) || x < 0 || x > max)
    throw Error();
  return x;
}
function grid(x: unknown) {
  const v = count(x, 100);
  if (v % 5 !== 0) throw Error();
  return v;
}
export function parseDemo(v: unknown): Demo {
  if (!isRecord(v) || !Array.isArray(v.assets)) throw Error();
  const demo: Demo = {
    people: count(v.people),
    products: count(v.products),
    materials: count(v.materials),
    quality: count(v.quality, 100),
    assets: v.assets.map((a) => {
      if (
        !isRecord(a) ||
        typeof a.kind !== "string" ||
        !Object.hasOwn(names, a.kind)
      )
        throw Error();
      return {
        kind: a.kind as Kind,
        x: grid(a.x),
        y: grid(a.y),
        width: grid(a.width),
        height: grid(a.height),
      };
    }),
  };
  if (v.area != null) for (const key of metrics) demo[key] = count(v[key]);
  return demo;
}
