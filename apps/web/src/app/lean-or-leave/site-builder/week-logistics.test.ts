import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { legacyCampus } from "./campus";
import { exampleSchedule } from "./example-schedule";
import { planningReport } from "./production-plan";
import { HANDLING_MINUTES, type PickupWindow } from "./week-logistics";
import { SAT22, SUN22, WeekCalendar } from "./week-calendar";
import { machineCapacity, plannedOperations } from "./week-capacity";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import {
  WEEK,
  type WeekEvent,
  type WeekItem,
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
  return { site, cal, result, departed, delivered, move };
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
  it.each([
    [false, 17, 27, 2],
    [true, 23, 35, 3],
  ] as const)(
    "loads only pallets ready at departure and finishes a trip after quarantine (dynamic %s)",
    (dynamicLogistics, departure, arrival, units) => {
      const { cal, result, site, move } = fixture({
        dynamicLogistics,
        vehicleSlots: 3,
      });
      move("A", "B");
      const batch = lot("resin");
      const times: number[] = [];
      const pallets: { id: string }[] = [];
      let ready = 1;
      cal.at(1, () =>
        cal.service(
          batch,
          "logistics",
          site.assets[0],
          1,
          10,
          "Transfer",
          () => times.push(cal.now),
          {
            from: "Mixer",
            to: "Cold",
            units: 1,
            resin: true,
            pallets,
            takeReady(capacity) {
              expect(batch.status).toBe("open");
              expect(cal.now).toBe(departure);
              expect(capacity).toBe(3);
              for (let i = 0; i < Math.min(ready, capacity); i++)
                pallets.push({ id: "P" + i });
              return pallets.length;
            },
            depart: () => times.push(cal.now),
          },
        ),
      );
      cal.at(15, () => ready++);
      cal.at(20, () => {
        ready += 2;
      });
      cal.at(departure + 1, () => {
        batch.end = cal.now;
        batch.status = "blocked";
      });
      cal.run();
      expect(times).toEqual([departure, arrival]);
      expect(result.events.filter((e) => e.label === "Transfer")).toMatchObject(
        [{ start: departure, units, itemIds: pallets.map((p) => p.id) }],
      );
      expect(result.events.filter((e) => e.itemIds)).toHaveLength(1);
    },
  );

  it.each([false, true])(
    "cancels a dispatch on a same-minute rejection without consuming the vehicle (dynamic %s)",
    (dynamicLogistics) => {
      const { cal, site, result, move, departed } = fixture({
        dynamicLogistics,
      });
      const batch = lot("resin");
      const reject = () => {
        batch.end = cal.now;
        batch.status = "blocked";
      };
      const unexpected = (): never => {
        throw Error("Rejected pallets cannot leave");
      };
      cal.at(0, () => {
        cal.service(
          batch,
          "logistics",
          site.assets[0],
          1,
          10,
          "Transfer",
          unexpected,
          {
            from: "Mixer",
            to: "Cold",
            units: 1,
            resin: true,
            takeReady: unexpected,
            depart: unexpected,
          },
        );
        if (dynamicLogistics) cal.at(1, () => cal.at(HANDLING_MINUTES, reject));
        else cal.service(batch, "lab", site.assets[0], 1, 0, "Test", reject);
      });
      move("Mixer", "Other", dynamicLogistics ? HANDLING_MINUTES : 0);
      cal.run();
      expect(departed).toEqual([dynamicLogistics ? 2 * HANDLING_MINUTES : 0]);
      expect(result.events.some((e) => e.label === "Transfer")).toBe(false);
    },
  );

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

describe("Cold-chain dispatch policies", () => {
  function pending(settings: Partial<WeekOptions> = {}, end = WEEK) {
    const f = fixture({ vehicles: 1, logistics24: false, ...settings }, end);
    const { cal, result } = f;
    const departures: [string, number][] = [];
    const arrivals: [string, number][] = [];
    const send = (
      owner: WeekLot,
      id: string,
      cargo: Partial<WeekItem> | boolean = {},
      at = 0,
      travel = 10,
      to = "Y",
      window?: PickupWindow,
    ) => {
      const row: WeekItem = {
        id,
        assetId: "X",
        parents: [],
        at,
        release: at,
        kind: "upper",
        area: 1,
        expires: 300,
        ...(typeof cargo === "boolean" ? {} : cargo),
      };
      cal.at(at, () =>
        cal.service(
          owner,
          "logistics",
          f.site.assets[0],
          cal.options.vehicles,
          travel,
          id,
          () => arrivals.push([id, cal.now]),
          {
            from: "X",
            window,
            to,
            units: 1,
            ...(typeof cargo === "boolean"
              ? { resin: cargo }
              : { rolls: [row] }),
            depart: () => departures.push([id, cal.now]),
          },
          id,
        ),
      );
    };
    const loaded = () =>
      result.events.filter((e) => e.transportPhase === "loaded");
    return { ...f, send, departures, arrivals, loaded };
  }

  it("fills spare slots from released units already waiting and keeps each handoff and wait", () => {
    const { cal, result, departures, arrivals, send, loaded } = pending({
      combineRolls: true,
      vehicleSlots: 2,
    });
    const owner = lot("A");
    send(owner, "first");
    send(owner, "upper", {}, 1);
    send(owner, "lower", { kind: "lower" }, 4);
    send(owner, "extra", {}, 4);
    cal.run();
    expect(departures).toEqual([
      ["first", 2],
      ["upper", 23],
      ["lower", 23],
      ["extra", 44],
    ]);
    expect(arrivals).toEqual([
      ["first", 14],
      ["upper", 35],
      ["lower", 35],
      ["extra", 56],
    ]);
    expect(loaded().map((e) => e.units)).toEqual([1, 2, 1]);
    expect(loaded()[1]).toMatchObject({
      itemId: "upper",
      itemIds: ["upper", "lower"],
    });
    const phases = result.events.filter(
      (e) => e.itemId === "upper" && e.transportPhase,
    );
    expect(phases.map((e) => e.transportPhase)).toEqual([
      "empty",
      "pickup",
      "loaded",
      "dropoff",
    ]);
    for (const phase of phases)
      expect(phase.itemIds).toEqual(["upper", "lower"]);
    expect(result.loadedTrips).toBe(3);
    expect(
      result.events
        .filter((e) => e.kind === "wait" && e.end === 14)
        .map((e) => [e.itemId, e.start]),
    ).toEqual([
      ["upper", 1],
      ["lower", 4],
    ]);
    checkPool(result.events);
  });

  it("keeps pickup windows independent and skips a cancelled companion load", () => {
    const { cal, send, loaded, arrivals } = pending({
      combineRolls: true,
      vehicleSlots: 4,
    });
    const owner = lot("A");
    const slot = { latest: 100, started: false, cancelled: false };
    const separate = { ...slot };
    send(owner, "first", { frozen: 0 }, 0, 10, "Y", slot);
    send(owner, "cancelled", { frozen: 0 }, 0, 10, "Y", {
      ...slot,
      cancelled: true,
    });
    send(owner, "other", { frozen: 0 }, 0, 10, "Y", separate);
    cal.run();
    expect(arrivals.map(([id]) => id)).toEqual(["first", "other"]);
    expect(loaded().map((e) => e.units)).toEqual([1, 1]);
    expect(separate.started).toBe(true);
  });

  it("keeps other lots, routes, durations, held inputs and cold states separate", () => {
    const { cal, send, loaded } = pending({
      combineRolls: true,
      vehicleSlots: 8,
    });
    const owner = lot("A");
    send(owner, "A1");
    send(lot("B"), "B1");
    send(owner, "A2", {}, 0, 10, "Z");
    send(owner, "A3", {}, 0, 11);
    send(owner, "A4", { release: undefined });
    send(owner, "A5", { frozen: 0 });
    cal.run();
    expect(loaded().map((e) => e.units)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("skips a cancelled combined request even when its empty approach has started", () => {
    const { cal, send, loaded, arrivals } = pending({
      combineRolls: true,
      vehicleSlots: 3,
    });
    const owner = lot("A");
    send(lot("B"), "B");
    send(owner, "A1");
    send(owner, "A2");
    cal.at(18, () => {
      owner.status = "expired";
      owner.end = cal.now;
    });
    send(lot("C"), "C");
    cal.run();
    expect(loaded().map((e) => e.itemId)).toEqual(["B", "C"]);
    expect(arrivals).toEqual([
      ["B", 14],
      ["C", 35],
    ]);
  });

  it("ranks only active cargo deadlines, preserves ties, and never interrupts a trip", () => {
    const { cal, send, loaded } = pending({ prioritizeOuttime: true });
    const resin = { ...lot("resin"), expires: 36 };
    send(lot("B"), "busy");
    send(resin, "cold resin", false, 1);
    send(lot("C"), "cold film", { frozen: 0, expires: 3 }, 1);
    send(lot("D"), "later", { expires: 200 }, 2);
    send(lot("E"), "thawed", { frozen: 0, exit: 1, expires: 100 }, 2);
    send(lot("F"), "tie", { expires: 100 }, 3);
    send(resin, "warm resin", true, 4);
    cal.run();
    expect(loaded().map((e) => e.itemId)).toEqual([
      "busy",
      "warm resin",
      "thawed",
      "tie",
      "later",
      "cold resin",
      "cold film",
    ]);
  });

  it("ages frozen requests into the same queue as warm loads without altering actual outtime", () => {
    const order = (maxQueueHours: number) => {
      const { cal, send, loaded } = pending({
        prioritizeOuttime: true,
        maxQueueHours,
      });
      send(lot("A"), "occupied", {}, 0, 70);
      send(lot("B"), "frozen", { frozen: 0, expires: 5 }, 1);
      send(lot("C"), "urgent", { expires: 110 }, 60);
      cal.run();
      return loaded().map((e) => e.itemId);
    };
    expect(order(1)).toEqual(["occupied", "frozen", "urgent"]);
    expect(order(2)).toEqual(["occupied", "urgent", "frozen"]);
  });

  it("allows unrelated work while keeping frozen rolls on site through a closure", () => {
    const { cal, send, departures, arrivals, result } = pending({
      protectColdPickup: true,
    });
    send(lot("A"), "first");
    // A seven-minute approach, two handlings and ten minutes of driving need 21 min.
    send(lot("B"), "cold", { frozen: 0 }, SAT22 - 20);
    send(lot("C"), "warm", {}, SAT22 - 20, 5);
    cal.run();
    expect(departures).toEqual([
      ["first", 2],
      ["warm", SAT22 - 11],
      ["cold", SUN22 + 9],
    ]);
    expect(arrivals.at(-1)).toEqual(["cold", SUN22 + 21]);
    expect(result.events).toContainEqual(
      expect.objectContaining({
        kind: "wait",
        label: "Cold pickup · Waiting for a full driving window",
        itemId: "cold",
      }),
    );
    expect(result.events).toContainEqual(
      expect.objectContaining({
        kind: "closed",
        start: SAT22,
        end: SUN22,
        itemId: "cold",
      }),
    );
  });

  it("admits a cold resin trip finishing at shutdown and falls back for unavoidable closures", () => {
    const { cal, send, arrivals, departures } = pending(
      { protectColdPickup: true },
      3 * WEEK,
    );
    send(lot("A"), "exact", false, SAT22 - 14);
    send(lot("B"), "too long", false, SUN22, WEEK);
    cal.run();
    expect(arrivals[0]).toEqual(["exact", SAT22]);
    expect(departures[1]).toEqual(["too long", SUN22 + 9]);
    expect(arrivals[1]).toEqual([
      "too long",
      SUN22 + 11 + WEEK + (SUN22 - SAT22),
    ]);
  });

  it("keeps every physical clock on a shared trip between the freezer and the lines", () => {
    const { site, options } = baselineV7Study();
    const study = exampleSchedule(site, options);
    const { run } = planningReport({
      ...study,
      plan: { ...study.plan, orders: study.plan.orders.slice(0, 1) },
      options: {
        ...study.options,
        combineRolls: true,
        prioritizeOuttime: true,
        protectColdPickup: true,
      },
      weeks: 3,
      backlog: false,
      repeat: false,
    });
    expect(run.issues).toEqual([]);
    const shared = run.events.filter(
      (e) => e.transportPhase === "loaded" && e.itemIds,
    );
    expect(shared.some((e) => e.from === "TK")).toBe(true);
    expect(shared.some((e) => e.to === "TK")).toBe(true);
    for (const e of shared) {
      const owner = run.lots.find((l) => l.id === e.lotId)!;
      expect(new Set(e.itemIds).size).toBe(e.units);
      expect(e.units).toBeLessThanOrEqual(options.vehicleSlots);
      for (const id of e.itemIds!) {
        const row = owner.items.find((i) => i.id === id)!;
        expect(row.release).toBeLessThanOrEqual(e.start);
        if (e.from === "TK" && e.progressStart === 0)
          expect(row.exit).toBe(e.start);
        const arrival = e.end + HANDLING_MINUTES;
        if (
          e.to === "TK" &&
          e.progressEnd === 1 &&
          arrival < (owner.end ?? Infinity)
        )
          expect(row.frozen).toBe(arrival);
      }
    }
    checkPool(run.events);
  });
});
