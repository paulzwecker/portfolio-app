import { staggeredTrial } from "./legacy-schedule.fixture";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { planningRoutes } from "./week-defaults";
import { planningReport, coldMetrics, storageReport } from "./production-plan";
import {
  stockHistory,
  filmMargins,
  awaitingCollection,
} from "./buffer-history";
import { WEEK, isSale, type WeekOptions } from "./week-model";
import { parseStudy, serializeStudy } from "./week-study";
import { collectionTime, latestTransfer } from "./week-flow";
import { SAT22, SUN22 } from "./week-calendar";

function scenario(patch: Partial<WeekOptions> = {}) {
  const base = baselineV7Study();
  base.plan.orders = base.plan.orders.slice(0, 1);
  base.plan.frozen = true;
  const study = staggeredTrial(base, planningRoutes(base.site).routes);
  expect(base.plan.orders[0].bookings).toBeUndefined();
  expect(base.options.rollBuffers).toBeUndefined();
  expect(base.plan.orders[0].due).toBe(4 * 1440);
  return {
    ...study,
    options: { ...study.options, vehicles: 6, drivers: 6, ...patch },
    weeks: 3,
    backlog: false,
  };
}

describe("Three-week flow", () => {
  it("tracks both films through thawing and finished goods until pickup while retaining the agreed deadline", () => {
    const input = scenario();
    const { site, options } = input;
    const report = planningReport(input),
      { run, control } = report;
    expect(report.issues).toEqual([]);
    expect(input.plan.frozen).toBe(false);
    expect(input.plan.orders[0].due).toBe(2 * WEEK + 4 * 1440);
    expect(parseStudy(serializeStudy(input)).options).toEqual(options);
    expect(run).toMatchObject({ area: 6000, totalOrders: 1, onTime: 1 });
    expect(control.onTime).toBe(1);
    const stock = (at: number) => storageReport(site, options, run, at)[0];
    expect(stock(1440)).toMatchObject({ stored: 2, kg: 500 });
    expect(stock(WEEK + 3 * 1440)).toMatchObject({
      stored: 12,
      kg: 0,
      counts: { film: 12, tape: 0, finished: 0 },
    });
    expect(stock(3 * WEEK - 1).booked).toBe(0);
    const margins = [...filmMargins(report).values()].flat();
    expect(margins).toHaveLength(6);
    for (const p of margins)
      expect(p.target - p.release!).toBeGreaterThan(5 * 1440);
    for (const lot of run.lots) {
      expect(lot.start).toBeLessThan(WEEK);
      expect(lot.filmStart).toBeGreaterThanOrEqual(WEEK);
      expect(lot.shipReady).toBeLessThanOrEqual(lot.end!);
      expect(lot.pickupAt).toBe(lot.end);
      expect(lot.end).toBeGreaterThanOrEqual(input.plan.orders[0].due - 1440);
      for (const item of lot.items) {
        if (item.kind === "upper" || item.kind === "lower") {
          expect(item.exit! - item.frozen!).toBeGreaterThan(4 * 1440);
          expect(item.available! - item.exit!).toBeGreaterThanOrEqual(18 * 60);
        }
        if (item.kind === "tape") expect(item.at).toBeGreaterThan(2 * WEEK);
        if (item.kind === "slit") {
          expect(item.frozen).toBeGreaterThanOrEqual(item.release!);
          expect(item.consumed).toBe(lot.pickupAt);
        }
        expect(item.consumed).toBeLessThanOrEqual(item.expires);
      }
    }
    expect(
      awaitingCollection(run.lots, run.lots[0].end! - 1).area,
    ).toBeGreaterThan(0);
    expect(awaitingCollection(run.lots, 3 * WEEK - 1).area).toBe(0);
    expect(
      run.events
        .filter((e) => e.stopIndex)
        .reduce((n, e) => n + e.end - e.start, 0),
    ).toBe(12 * 3 * 5);
    expect(coldMetrics(site, run).transfers).toBe(
      run.events.filter(
        (e) => e.transportPhase === "loaded" && e.progressStart === 0,
      ).length,
    );
  });
  it("reconciles all stock change points with the minute selector without counting reservations as arrivals", () => {
    const input = scenario({ freezerOpening: 3 });
    const { run } = planningReport(input);
    for (const week of [1, 2, 3]) {
      const { peak, spans } = stockHistory(run, "TK", week);
      expect(peak).toBeGreaterThan(0);
      for (const span of spans) {
        const at = (week - 1) * WEEK + span.start;
        const s = storageReport(input.site, input.options, run, at)[0];
        expect(s.stored).toBe(span.segments.at(-1)!.level);
        expect(s.free + s.booked + 3).toBe(s.capacity);
        expect(span.booked).toBe(s.capacity - s.free);
        expect(s.stored).toBeLessThanOrEqual(s.booked);
        expect(s.free).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it("freezes an actual slitter backlog and frees infeed reservations when the machine restarts", () => {
    const input = scenario({
      outageAsset: "S2",
      outageStart: 2 * WEEK,
      outageMinutes: 2 * 1440,
    });
    const { run } = planningReport(input);
    const frozen = run.lots
      .flatMap((l) => l.items)
      .filter((i) => i.kind === "tape" && i.frozen !== undefined);
    expect(frozen.length).toBeGreaterThan(0);
    const t = 2 * WEEK + 1000;
    expect(
      storageReport(input.site, input.options, run, t)[0].counts.tape,
    ).toBeGreaterThan(0);
    expect(
      run.events.some(
        (e) =>
          e.assetId === "S2" &&
          e.kind === "work" &&
          e.start < 2 * WEEK + 2 * 1440,
      ),
    ).toBe(false);
    expect(
      run.events.some((e) => e.assetId === "S2" && e.kind === "work"),
    ).toBe(true);
    expect(run.peak.ANS2).toBeLessThanOrEqual(4);
  });
  it("loses film lead after an upstream failure and cannot start tape on a single film", () => {
    const input = scenario({ production24: true, logistics24: true });
    const bookings = input.plan.orders[0].bookings!;
    for (const b of bookings) if (!b.step.startsWith("T")) b.at += WEEK - 720;
    const normal = planningReport(input);
    const disrupted = planningReport({
      ...input,
      options: {
        ...input.options,
        outageAsset: "F2",
        outageStart: 2 * WEEK - 710,
        outageMinutes: 720,
      },
    });
    const first = (report: ReturnType<typeof planningReport>) =>
      filmMargins(report)
        .get("W1-A01-1")!
        .find((r) => r.step === "T1")!;
    const a = first(normal),
      b = first(disrupted);
    expect(a.release).toBeLessThan(a.target);
    expect(b.release).toBeGreaterThan(b.target);
    expect(
      disrupted.run.events.find(
        (e) => e.itemId === "W1-A01-1-T1" && e.kind === "work",
      )!.start,
    ).toBeGreaterThanOrEqual(b.available!);
  });
  it("blocks too-small dispatch areas, and handles a full dock without mixing partial lots", () => {
    const input = scenario();
    const dock = input.site.assets.find((a) => a.id === "ship")!;
    dock.capacity = 5;
    expect(
      planningReport(input).run.lots.every(
        (l) => l.status === "blocked" && l.reason.includes("Shipping"),
      ),
    ).toBe(true);
    dock.capacity = 6;
    const { run } = planningReport(input);
    expect(run.peak.ship).toBe(6);
    const holds = run.events.filter(
      (e) => e.assetId === "ship" && e.kind === "storage",
    );
    expect(holds).toHaveLength(2);
    expect(holds[0].end).toBeLessThanOrEqual(holds[1].start);
    expect(holds.every((e) => e.units === 6)).toBe(true);
  });
  it("stages all seven pallets for the first available truck, accounting for an empty return only between loads", () => {
    const base = baselineV7Study();
    const sale = planningRoutes(base.site).routes.find(isSale)!;
    const ship = (due: number, patch: Partial<WeekOptions>) =>
      planningReport({
        ...base,
        plan: {
          campaign: 1,
          orders: [
            {
              routeId: sale.id,
              id: "A",
              release: 0,
              priority: 1,
              batches: 1,
              due,
            },
          ],
        },
        options: { ...base.options, vehicles: 1, pickupHours: 24, ...patch },
        weeks: 1,
        backlog: false,
      }).run;
    const fixed = ship(5760, {});
    expect(fixed.lots[0].units).toHaveLength(7);
    expect(fixed.lots[0].end).toBe(4320);
    const early = ship(5760, { pickupEarlyHours: 48, pickupHour: 8 });
    expect(early.lots[0].end).toBe(3000);
    expect(early.onTime).toBe(1);
    const late = ship(5760, { pickupEarlyHours: 0, pickupHour: 8 });
    expect(late.lots[0].end).toBe(5880);
    expect(late.onTime).toBe(0);
    const shared = ship(4320, {
      dynamicLogistics: true,
      vehicleSlots: 8,
      coldMinutes: 2992,
    });
    expect(shared.lots[0].end).toBe(4320);
    expect(shared.onTime).toBe(1);
  });
  it("sends a released bundle straight to dispatch if all cold slots are still occupied at staging time", () => {
    const base = baselineV7Study();
    const plan = {
      campaign: 1,
      orders: [{ ...base.plan.orders[0], batches: 1, target: undefined }],
    };
    const options = {
      ...base.options,
      vehicles: 1,
      drivers: 1,
      dynamicLogistics: true,
      pickupHours: 24,
      freezerSlots: 5,
    };
    const { run } = planningReport({
      ...base,
      plan,
      options,
      weeks: 1,
      backlog: false,
    });
    expect(run.peak.TK).toBe(5);
    expect(run.lots[0].end).toBe(4320);
    expect(run.onTime).toBe(1);
    const rows = run.lots[0].items.filter((r) => r.kind === "slit");
    expect(rows.filter((r) => r.frozen === undefined)).toHaveLength(1);
    expect(
      rows.every(
        (r) => r.available !== undefined && r.consumed === run.lots[0].end,
      ),
    ).toBe(true);
    expect(
      run.events.some(
        (e) =>
          e.from === "S2" && e.to === "ship" && e.transportPhase === "loaded",
      ),
    ).toBe(true);
  });
  it("applies opening stock and capacity to a dedicated shipping freezer and counts each arrival once", () => {
    const base = baselineV7Study();
    const route = planningRoutes(base.site).routes.find(
      (r) => r.id === base.plan.orders[0].routeId,
    )!;
    base.site.assets.push({
      ...route.upper.freezer,
      id: "TK2",
      name: "Dispatch cold store",
    });
    const outlet = route.upper.product.flows!.find(
      (f) =>
        f.kind === "material" &&
        "assetId" in f.from &&
        f.from.assetId === "S2" &&
        "assetId" in f.to &&
        f.to.assetId === "ship",
    )!;
    outlet.to = { assetId: "TK2" };
    const runWith = (slots: number) => {
      const options = {
        ...base.options,
        dynamicLogistics: true,
        vehicles: 6,
        pickupHours: 24,
        freezerSlots: slots,
        freezerOpening: 1,
      };
      const { run } = planningReport({
        ...base,
        options,
        plan: {
          campaign: 1,
          orders: [{ ...base.plan.orders[0], batches: 1, target: undefined }],
        },
        weeks: 1,
        backlog: false,
      });
      return { run, options };
    };
    expect(runWith(6).run.lots[0].status).toBe("blocked");
    const { run, options } = runWith(7);
    expect(run.lots[0].status).toBe("complete");
    const at = run.lots[0].end! - 1;
    const stores = storageReport(base.site, options, run, at);
    expect(stores.find((s) => s.asset.id === "TK2")).toMatchObject({
      capacity: 7,
      opening: 1,
      stored: 6,
      free: 0,
    });
    expect(stores.find((s) => s.asset.id === "TK")!.stored).toBe(0);
    expect(stockHistory(run, "TK2", 1).peak).toBe(6);
    const first = Math.min(
      ...run.lots[0].items
        .filter((i) => i.kind === "slit")
        .map((i) => i.frozen!),
    );
    const atDock = (minute: number) =>
      storageReport(base.site, options, run, minute).find(
        (s) => s.asset.id === "TK2",
      );
    expect(atDock(first - 1)).toMatchObject({ booked: 6, stored: 0, free: 0 });
    // Two bundles share the first release and arrive simultaneously.
    expect(
      run.lots[0].items.filter((i) => i.kind === "slit" && i.frozen === first),
    ).toHaveLength(2);
    expect(atDock(first)).toMatchObject({ booked: 6, stored: 2, free: 0 });
  });
  it("keeps the Monday cadence across weekends and handles zero interval independently", () => {
    const { options } = scenario({ pickupHour: 4, pickupEarlyHours: 48 });
    // Monday 04:00 is two hours before this simulation starts. The next
    // pickup is Tuesday 04:00. Sunday's 04:00 slot falls in the closure.
    expect(collectionTime(0, 1440, options)).toBe(22 * 60);
    expect(collectionTime(SAT22, WEEK, options)).toBe(WEEK - 120);
    expect(collectionTime(SAT22, WEEK, { ...options, logistics24: true })).toBe(
      6 * 1440 - 120,
    );
    expect(
      collectionTime(7, WEEK, {
        ...options,
        pickupHours: 0,
        pickupEarlyHours: 0,
      }),
    ).toBe(7);
  });
  it("counts a shipment only after the actual slot and skips closed slots", () => {
    const { options } = scenario();
    expect(collectionTime(1440, 5 * 1440, options)).toBe(4 * 1440);
    expect(collectionTime(4 * 1440 + 1, 5 * 1440, options)).toBe(5 * 1440);
    expect(collectionTime(SAT22 + 5, WEEK, options)).toBe(WEEK);
    expect(
      collectionTime(SAT22 + 5, WEEK, { ...options, logistics24: true }),
    ).toBe(6 * 1440);
    expect(latestTransfer(SUN22 + 30, 60, options)).toBe(SAT22 - 30);
    const input = scenario({ pickupHours: 168 });
    const { run } = planningReport(input);
    expect(run.area).toBeGreaterThan(0);
    expect(run.onTime).toBe(0);
  });
  it("keeps overlapping campaigns and their no-target comparison on identical demand", () => {
    const input = scenario();
    const report = planningReport({ ...input, repeat: true, weeks: 4 });
    expect(report.plans.map((p) => p.orders.length)).toEqual([1, 1, 0, 0]);
    expect(report.run.lots.map((l) => l.id)).toEqual([
      "W1-A01-1",
      "W1-A01-2",
      "W2-A01-1",
      "W2-A01-2",
    ]);
    expect(report.control.plannedArea).toBe(report.run.plannedArea);
    expect(
      report.operations
        .filter((o) => o.week === 2 && o.booked)
        .every((o) => o.plannedStart >= 2 * WEEK),
    ).toBe(true);
    expect(report.run.lots[2].filmStart).toBeGreaterThanOrEqual(2 * WEEK);
  });
});
