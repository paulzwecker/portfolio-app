import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { legacyCampus } from "./campus";
import { SAT22, SUN22, WeekCalendar } from "./week-calendar";
import { machineCapacity, plannedOperations } from "./week-capacity";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import {
  WEEK,
  type WeekEvent,
  type WeekLot,
  type WeekOptions,
} from "./week-model";

const lot = (id: string): WeekLot => ({
  id,
  orderId: id,
  routeId: "",
  product: "",
  kg: 0,
  packs: "",
  units: [],
  items: [],
  area: 0,
  plannedArea: 0,
  usedKg: 0,
  status: "open",
  reason: "",
});

function fixture(settings: Partial<WeekOptions> = {}, end = WEEK) {
  const site = legacyCampus();
  const options = {
    ...standardWeek(),
    dynamicLogistics: true,
    returnMinutes: 7,
    ...settings,
  };
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  const cal = new WeekCalendar(site, options, result, 1, end);
  const departed: number[] = [];
  const delivered: number[] = [];
  const move = (from: string, to: string, at = 0, travel = 10) => {
    const row = lot(from + to);
    cal.at(at, () =>
      cal.service(
        row,
        "logistics",
        site.assets[0],
        options.vehicles,
        travel,
        row.id,
        () => {
          delivered.push(cal.now);
          row.status = "complete";
          row.end = cal.now;
        },
        { from, to, units: 2, depart: () => departed.push(cal.now) },
      ),
    );
    return row;
  };
  return { cal, result, departed, delivered, move };
}

function checkPool(events: WeekEvent[]) {
  const ends = new Map<string, number>();
  for (const e of events) {
    if (!e.transportPhase) continue;
    expect(e.crew).toEqual([e.driverId]);
    for (const key of [e.resource, e.driverId]) {
      expect(key).toBeTruthy();
      expect(e.start).toBeGreaterThanOrEqual(ends.get(key!) ?? 0);
      ends.set(key!, e.end);
    }
  }
}

describe("Warehouse dispatch", () => {
  it("uses the last drop-off as the next origin and never changes stock on an empty leg", () => {
    const { cal, result, move, departed, delivered } = fixture();
    move("A", "B");
    move("C", "D");
    move("D", "E");
    cal.run();
    expect(departed).toEqual([2, 23, 37]);
    expect(delivered).toEqual([14, 35, 49]);
    expect(result.events.filter((e) => e.units === 0)).toMatchObject([
      { start: 14, end: 21, from: "B", to: "C", transportPhase: "empty" },
    ]);
    expect(
      result.events
        .filter((e) => e.transportPhase)
        .map((e) => e.transportPhase),
    ).toEqual([
      "pickup",
      "loaded",
      "dropoff",
      "empty",
      "pickup",
      "loaded",
      "dropoff",
      "pickup",
      "loaded",
      "dropoff",
    ]);
    checkPool(result.events);
  });

  it.each([
    [2, 1, "Driver busy"],
    [1, 2, "Vehicle busy"],
  ] as const)(
    "limits %i trucks and %i drivers even while loading",
    (vehicles, drivers, label) => {
      const { cal, result, move, departed, delivered } = fixture({
        vehicles,
        drivers,
      });
      move("A", "B");
      move("B", "A");
      cal.run();
      expect(result.events.find((e) => e.kind === "wait")).toMatchObject({
        label,
        start: 0,
        end: 14,
      });
      expect(departed).toEqual([2, 16]);
      expect(delivered).toEqual([14, 28]);
      checkPool(result.events);
    },
  );

  it("resumes a split load at its last position after closure without reloading it", () => {
    const { cal, result, move, departed, delivered } = fixture();
    move("A", "B", SAT22 - 7);
    move("B", "C", SAT22 + 60);
    cal.run();
    expect(departed).toEqual([SAT22 - 5, SUN22 + 9]);
    expect(result.loadedTrips).toBe(2);
    expect(delivered).toEqual([SUN22 + 7, SUN22 + 21]);
    expect(result.events.filter((e) => e.from === "A")).toMatchObject([
      { start: SAT22 - 5, end: SAT22, progressStart: 0, progressEnd: 0.5 },
      { start: SUN22, end: SUN22 + 5, progressStart: 0.5, progressEnd: 1 },
    ]);
    expect(
      result.events.some(
        (e) => e.crew?.length && e.start < SUN22 && e.end > SAT22,
      ),
    ).toBe(false);
    checkPool(result.events);
  });

  it("does not deliver beyond the horizon or pick up a lot lost during the approach", () => {
    const { cal, result, move, departed, delivered } = fixture({}, 29);
    move("A", "B");
    const lost = move("C", "D");
    cal.at(18, () => {
      lost.status = "expired";
      lost.end = cal.now;
    });
    move("C", "E");
    cal.run();
    expect(departed).toEqual([2, 23]);
    expect(delivered).toEqual([14]);
    expect(result.events.filter((e) => e.from === "C")).toMatchObject([
      { to: "E", start: 23, end: 29, progressEnd: 0.6 },
    ]);
    checkPool(result.events);
  });

  it("keeps a shared creel in transit when its first consumer expires", () => {
    const { site, options } = baselineV7Study();
    options.dynamicLogistics = true;
    site.support!.creel.lead = 0;
    const tape = site.assets.find((a) => a.id === "T2")!;
    const recipe = tape.recipes!.find((r) =>
      r.inputs.some((i) => i.materialId === "c"),
    )!;
    recipe.web = { ...recipe.web!, lengthM: 1000, rolls: 1 };
    site.materials!.find((m) => m.id === "c")!.spoolLengthM = 3500;
    const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
    const cal = new WeekCalendar(site, options, result, 1);
    const withdrawn = lot("A"),
      next = lot("B");
    const product = site.products.find((p) => p.id === recipe.productId)!;
    const flow = product.flows!.find(
      (f) =>
        f.kind === "material" &&
        f.materialId === "c" &&
        "assetId" in f.to &&
        f.to.assetId === tape.id,
    )!;
    flow.from = { assetId: "cores" };
    const arrivals: [string, number][] = [];
    for (const consumer of [withdrawn, next])
      cal.support.whenTapeReady(
        recipe,
        consumer,
        tape,
        product,
      )(() => arrivals.push([consumer.id, cal.now]));
    cal.at(30, () => {
      withdrawn.status = "expired";
    });
    cal.run();
    expect(arrivals).toEqual([["B", 109]]);
    expect(result.loadedTrips).toBe(1);
    expect(cal.support.summary().creelLoads).toBe(1);
    expect(
      result.events.find((e) => e.transportPhase === "loaded"),
    ).toMatchObject({ from: "cores", to: tape.id });
  });

  it("shares the fleet from raw materials and creels through resin, film, rolls and dispatch", () => {
    const { site, plan, options } = baselineV7Study();
    plan.orders = [{ ...plan.orders[0], batches: 1, target: 1000 }];
    const run = simulateWeek(site, plan, {
      ...options,
      vehicles: 3,
      drivers: 1,
      dynamicLogistics: true,
    });
    expect(run.issues).toEqual([]);
    const lot = run.lots[0];
    expect(lot.status).toBe("complete");
    const loaded = run.events.filter((e) => e.transportPhase === "loaded");
    expect(loaded.map((e) => e.from)).toEqual(
      expect.arrayContaining([
        "stock",
        "AB2",
        "TK",
        "RT",
        "fibres",
        "F2",
        "T2",
        "S2",
      ]),
    );
    expect(new Set(loaded.map((e) => e.driverId)).size).toBe(1);
    expect(run.loadedTrips).toBe(loaded.length);
    expect(lot.start).toBeGreaterThanOrEqual(
      loaded.find((e) => e.from === "stock")!.end + 2,
    );
    expect(
      run.events.find((e) => e.assetId === "T2" && e.kind === "work")!.start,
    ).toBeGreaterThanOrEqual(loaded.find((e) => e.from === "fibres")!.end + 2);
    expect(lot.end).toBe(loaded.at(-1)!.end + 2);
    checkPool(run.events);
  });
});

describe("Slitter interruptions and machine availability", () => {
  it("resumes the interrupted defect cut with the same roll and counts the outage once", () => {
    const { site, plan, options } = baselineV7Study();
    plan.orders = [{ ...plan.orders[0], batches: 1, target: 1000 }];
    options.slitterStops = 3;
    const control = simulateWeek(site, plan, options);
    const first = control.events.find((e) => e.stopIndex === 1)!;
    options.outageAsset = first.assetId;
    options.outageStart = first.start + 2;
    options.outageMinutes = 90;
    const run = simulateWeek(site, plan, options);
    expect(run.issues).toEqual([]);
    const stops = run.events.filter(
      (e) => e.itemId === first.itemId && e.stopIndex,
    );
    expect(stops.map((e) => [e.stopIndex, e.end - e.start])).toEqual([
      [1, 2],
      [1, 3],
      [2, 5],
      [3, 5],
    ]);
    expect(stops.every((e) => e.crew?.length)).toBe(true);
    expect(run.events.find((e) => e.kind === "closed")).toMatchObject({
      start: first.start + 2,
      end: first.start + 92,
      label: "Technical stop",
      crew: [],
    });
    const ops = plannedOperations(site, [plan], control, run, options);
    const cap = machineCapacity(
      site,
      options,
      run,
      ops,
      first.start,
      first.start + 95,
    ).find((row) => row.asset.id === first.assetId);
    expect(cap).toMatchObject({ stops: 5, work: 0, available: 5 });
    expect(
      ops.filter((e) => e.assetId === first.assetId).map((e) => e.stops),
    ).toEqual([15, 15]);
    expect(run.lots[0].end).toBe(control.lots[0].end! + 90);
  });

  it("uses the chosen cut duration for both roll work and unfinished capacity estimates", () => {
    const { site, plan, options } = baselineV7Study();
    plan.orders = [{ ...plan.orders[0], batches: 1, target: 1000 }];
    options.slitterStops = 3;
    options.fasterAsset = "S2";
    options.defectMinutes = 11;
    const run = simulateWeek(site, plan, options);
    expect(run.issues).toEqual([]);
    const slit = plannedOperations(site, [plan], run, run, options).filter(
      (op) => op.assetId === "S2",
    );
    expect(slit.map((op) => op.stops)).toEqual([33, 33]);
    // Booking the first roll outside the week leaves no reference work.
    // The nominal load must still include all three defect cuts.
    plan.orders[0].bookings = [
      { batch: 1, assetId: "S2", step: "T1.1-S", at: 10080 },
    ];
    const unfinished = simulateWeek(site, plan, options);
    expect(unfinished.issues).toEqual([]);
    const estimate = (minutes: number) =>
      plannedOperations(site, [plan], unfinished, unfinished, {
        ...options,
        defectMinutes: minutes,
      }).find((op) => op.step === "T1.1-S")!;
    expect(estimate(11).estimated).toBe(true);
    expect(estimate(11).plannedEnd - estimate(5).plannedEnd).toBe(18);
  });

  it("places even dense cuts inside the running web, after setup and before cleaning", () => {
    const { site, plan, options } = baselineV7Study();
    plan.orders = [{ ...plan.orders[0], batches: 1, target: 1000 }];
    const run = simulateWeek(site, plan, { ...options, slitterStops: 30 });
    const work = run.events.filter(
      (e) =>
        e.assetId === "S2" && e.kind === "work" && e.itemId === "A01-1-T1.1-S",
    );
    const cuts = work.filter((e) => e.stopIndex);
    expect(new Set(cuts.map((e) => e.stopIndex)).size).toBe(30);
    expect(cuts.reduce((sum, e) => sum + e.end - e.start, 0)).toBe(150);
    expect(cuts[0].start - work[0].start).toBeGreaterThan(6);
    expect(work.at(-1)!.end - cuts.at(-1)!.end).toBeGreaterThanOrEqual(4);
  });

  it("also suspends modeled machine work and frees its crew during a technical stop", () => {
    const { site, plan, options } = baselineV7Study();
    site.workflows = [
      {
        id: "trial",
        name: "Machine trial",
        graph: {
          groups: [],
          edges: [{ from: "check", to: "signal" }],
          blocks: [
            {
              id: "check",
              name: "Test machine",
              kind: "activity",
              minutes: 60,
              people: 1,
              assetId: "M2",
            },
            {
              id: "signal",
              name: "Notify planner",
              kind: "message",
              signal: "ready",
              minutes: 5,
            },
          ],
        },
      },
    ];
    plan.orders = [
      {
        id: "A",
        routeId: "",
        batches: 1,
        priority: 1,
        release: 0,
        due: WEEK,
        process: { stage: "delivery", modelId: "trial", releaseId: "signal" },
      },
    ];
    const run = simulateWeek(site, plan, {
      ...options,
      outageAsset: "M2",
      outageStart: 10,
      outageMinutes: 20,
    });
    expect(run.issues).toEqual([]);
    expect(run.lots[0]).toMatchObject({
      status: "complete",
      end: 85,
      process: { result: { personMinutes: 60 } },
    });
    expect(run.events.filter((e) => e.signal)).toMatchObject([
      { start: 80, end: 85, blockId: "signal" },
    ]);
    expect(run.events.find((e) => e.kind === "closed")).toMatchObject({
      start: 10,
      end: 30,
      crew: [],
      label: "Test machine · Technical stop",
    });
  });

  it("preserves setup minutes and avoids subtracting a weekend outage twice", () => {
    const { site, plan, options } = baselineV7Study();
    plan.orders = [{ ...plan.orders[0], batches: 1, target: 1000 }];
    const baseline = simulateWeek(site, plan, options);
    const setup = baseline.events.filter(
      (e) => e.kind === "setup" && e.assetId === "F2",
    );
    const start = setup[0].start,
      end = setup.at(-1)!.end;
    options.outageAsset = "F2";
    options.outageStart = start + 1;
    options.outageMinutes = 20;
    const run = simulateWeek(site, plan, options);
    expect(run.setup).toBe(baseline.setup);
    expect(
      run.events
        .filter((e) => e.kind === "setup" && e.assetId === "F2")
        .map((e) => [e.start, e.end]),
    ).toEqual([
      [start, start + 1],
      [start + 21, end + 20],
    ]);
    options.outageStart = SAT22 - 5;
    options.outageMinutes = 20;
    const closed = machineCapacity(site, options, run, [], SAT22 - 10, SUN22);
    expect(closed.find((c) => c.asset.id === "F2")?.available).toBe(5);
  });
});
