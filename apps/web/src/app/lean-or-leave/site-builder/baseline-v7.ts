import { werkSite } from "./werk-v7";
import { changeTime, paperRolls, type LastRun } from "./changeover-time";
import { filmDemand, nominalQuantity } from "./commitment";
import type { Asset, Recipe, Site } from "./model";
import { SAT22, SUN22 } from "./week-calendar";
import { planningRoutes, standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import {
  isSale,
  WEEK,
  type ProductionRoute,
  type WeekOrder,
  type WeekResult,
} from "./week-model";
import type { WeekStudy } from "./week-study";

// Synthetic customer mix for the reference run. Release hours from Mon 06:00.
// One order consists of complete batches. Line zero denotes direct resin sales.
type OrderGroup = [
  product: string,
  mixer: number,
  line: number,
  orders: number,
  batches: number,
  hour: number,
];
const programme: OrderGroup[] = [
  ["h1-a-c", 2, 2, 2, 2, 0],
  ["h2-a-c", 2, 2, 2, 2, 24],
  ["h3-b-c", 2, 2, 3, 1, 48],
  ["h3-a-c", 2, 2, 1, 1, 72],
  ["h1-a-g", 1, 1, 4, 1, 0],
  ["h3-a-c", 1, 2, 3, 1, 24],
  ["h2-a-g", 1, 1, 2, 2, 48],
  ["h2-b-c", 1, 1, 1, 1, 72],
  ["h3-a-g", 2, 1, 1, 1, 84],
  ["h2-b-g", 3, 1, 1, 1, 0],
  ["h4-sale", 3, 0, 1, 2, 24],
  ["h1-b-g", 3, 1, 1, 1, 48],
  ["h4-sale", 3, 0, 3, 1, 72],
];

function match(
  routes: ProductionRoute[],
  product: string,
  mixer: number,
  line: number,
) {
  const route = routes.find(
    (r) =>
      r.upper.product.id === product &&
      r.upper.mixer.id === "M" + mixer &&
      (isSale(r) ? line === 0 : r.upper.film.id === "F" + line),
  );
  if (!route)
    throw Error("Missing approval for " + product + " on M" + mixer + ".");
  return route;
}

export function baselineV7Study(
  site: Site = werkSite(),
  tapeDeliveryWeek = 1,
): WeekStudy {
  const { routes } = planningRoutes(site);
  const orders: WeekOrder[] = [];
  for (const [product, mixer, line, count, batches, hour] of programme) {
    const route = match(routes, product, mixer, line);
    for (let i = 0; i < count; i++) {
      orders.push({
        id: "A" + String(orders.length + 1).padStart(2, "0"),
        routeId: route.id,
        batches,
        release: hour * 60,
        due:
          (line ? (tapeDeliveryWeek - 1) * WEEK : 0) +
          Math.min(WEEK, (hour + 96) * 60),
        target: nominalQuantity(route) * batches,
        tolerance: 10,
        priority: 1,
      });
    }
  }
  return {
    site,
    plan: { campaign: 4, orders },
    options: { ...standardWeek(), vehicles: 2, sampleStaff: true },
  };
}

const scheduled = (always: boolean) => (always ? WEEK : WEEK - (SUN22 - SAT22));

// Ideal time is product-dependent. Both film sides are physical output on F,
// whereas each master roll counts only once on T, independent of slitting.
export function releasedOee(study: WeekStudy, run: WeekResult) {
  const { site, options } = study;
  const byRoute = new Map(planningRoutes(site).routes.map((r) => [r.id, r]));
  const planned = scheduled(options.production24);
  const counters = new Map(
    ["F1", "F2", "T1", "T2"].map((id) => [
      id,
      { ideal: 0, metres: 0, work: 0 },
    ]),
  );
  for (const e of run.events) {
    const c = counters.get(e.assetId);
    if (c && e.kind === "work") c.work += e.end - e.start;
  }
  for (const lot of run.lots) {
    const r = byRoute.get(lot.routeId);
    if (!r) throw Error("Missing lot route.");
    if (isSale(r)) continue;
    for (const item of lot.items) {
      if (
        item.release === undefined ||
        item.release > WEEK ||
        item.kind === "slit"
      )
        continue;
      // Withdrawn film at the tape line keeps its original release. Its
      // metres already counted when the coating machine produced the roll.
      if (item.kind !== "tape" && item.assetId !== r[item.kind].film.id)
        continue;
      const c = counters.get(item.assetId);
      if (!c) continue;
      const recipe =
        item.kind === "tape" ? r.tapeRecipe : r[item.kind].filmRecipe;
      const width = recipe.web?.widthM,
        speed = recipe.speedMPerMinute;
      if (!width || !speed)
        throw Error("Missing web width or reference speed.");
      const metres = item.area / width;
      c.metres += metres;
      c.ideal += metres / speed;
    }
  }
  return Array.from(counters, ([id, c]) => {
    if (c.ideal > c.work + 1e-6 || c.work > planned)
      throw Error("Invalid reference time on " + id + ".");
    return { id, ...c, planned, percent: (100 * c.ideal) / planned };
  });
}

export function referenceWeek(study: WeekStudy) {
  const { site, plan, options } = study;
  const run = simulateWeek(site, plan, options);
  if (run.issues.length) throw Error(run.issues[0]);
  return {
    staffWait: run.events.reduce(
      (sum, e) => (e.kind === "staff" ? sum + e.end - e.start : sum),
      0,
    ),
    area: run.area,
    orders: run.totalOrders,
    onTime: run.onTime,
    lots: run.lots.length,
    otif: (100 * run.onTime) / run.totalOrders,
    lines: releasedOee(study, run),
  };
}

export const forecastWeeks = 52;

type Booking = {
  id: string;
  cycles: number;
  work: number;
  setup: number;
  capacity: number;
  prior?: LastRun;
};

// A capacity budget, not an execution forecast. Use one resin campaign per
// system and week. Carry actual paper, fibre and resin state into the next
// week. There are no waits, staffing limits or reservations in this budget.
export function forecastLoad(site: Site, moved = 0) {
  if (!Number.isInteger(moved) || moved < 0 || moved > 6)
    throw Error("Move up to six H2 lots.");
  const { routes } = planningRoutes(site);
  const jobs = programme.flatMap(([p, m, l, n, b]) =>
    Array<ProductionRoute>(n * b).fill(match(routes, p, m, l)),
  );
  for (let i = 0; i < 6; i++) {
    const line = (i % 2) + 1;
    const source = match(routes, "h2-a-c", 2, line);
    const target = i < moved ? match(routes, "h2-a-c", 1, line) : source;
    if (nominalQuantity(source) !== nominalQuantity(target))
      throw Error("Moving the lot would change the order quantity.");
    jobs.push(target);
  }
  jobs.push(match(routes, "h3-a-c", 2, 2));
  jobs.sort((a, b) => a.resin.localeCompare(b.resin));
  const rolls = paperRolls(site.materials ?? []);
  const bookings = new Map<string, Booking>();
  function book(machine: Asset, recipe: Recipe, resin: string, id: string) {
    const entry: Booking = bookings.get(machine.id) ?? {
      id: machine.id,
      cycles: 0,
      work: 0,
      setup: 0,
      capacity: forecastWeeks * scheduled(machine.kind === "mixer"),
    };
    const change = changeTime(
      { machine, recipe, resin, lot: { id } },
      entry.prior,
      entry.work + entry.setup,
      rolls,
    );
    if (change.issues.length) throw Error(change.issues[0]);
    entry.setup += change.setup;
    entry.work += Math.ceil(
      recipe.phases.reduce((sum, p) => sum + p.minutes, 0),
    );
    entry.cycles++;
    entry.prior = change.next;
    bookings.set(machine.id, entry);
  }
  const sequence = jobs.map((r) => ({
    route: r,
    demand: isSale(r) ? undefined : filmDemand(r),
  }));
  for (let week = 0; week < forecastWeeks; week++) {
    for (const [index, { route: r, demand }] of sequence.entries()) {
      const id = week + "-" + index;
      book(r.upper.mixer, r.upper.mixRecipe, r.resin, id);
      if (isSale(r) || !demand) continue;
      if (demand.pairs * demand.rolls > 160)
        throw Error("Too many rolls to preview.");
      for (let pair = 0; pair < demand.pairs; pair++) {
        for (const side of [r.upper, r.lower])
          book(side.film, side.filmRecipe, r.resin, id);
        book(r.tape, r.tapeRecipe, r.resin, id);
        for (let roll = 0; roll < demand.rolls; roll++)
          book(r.slitter, r.slitRecipe, r.resin, id);
      }
    }
  }
  return Array.from(
    bookings.values(),
    ({ id, work, setup, cycles, capacity }) => ({
      id,
      work,
      setup,
      cycles,
      capacity,
      percent: (100 * (work + setup)) / capacity,
      gap: work + setup - capacity,
    }),
  ).sort((a, b) => b.percent - a.percent);
}
