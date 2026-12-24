import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import {
  bookingIssues,
  bookingSteps,
  pruneBookings,
  validBookings,
} from "./week-bookings";
import { standardWeek } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import {
  WEEK,
  type OperationBooking,
  type WeekOrder,
  type WeekPlan,
  type WeekRoute,
} from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";

const wednesday = 2 * 24 * 60;
const empty: WeekPlan = { orders: [], campaign: 1 };

function fixture() {
  const site = weekExample();
  const route = weekRoutes(site).routes.find(
    (r) =>
      r.resin === "H1" && r.upper.mixer.id === "M2" && r.upper.film.id === "F2",
  )!;
  const order: WeekOrder = {
    id: "A",
    routeId: route.id,
    batches: 1,
    release: 0,
    due: WEEK,
    priority: 1,
  };
  const options = standardWeek();
  const plan: WeekPlan = { orders: [order], campaign: 1 };
  const run = () => simulateWeek(site, plan, options);
  const book = (step: string, at: number, batch = 1): OperationBooking => ({
    step,
    at,
    batch,
    assetId: bookingSteps(order, route, batch).find((s) => s.step === step)!
      .assetId,
  });
  return { site, route, order, options, plan, run, book };
}

function films(order: WeekOrder, route: WeekRoute, at: number) {
  return Array.from({ length: order.batches }, (_, i) =>
    bookingSteps(order, route, i + 1)
      .filter((s) => s.assetId === route.upper.film.id)
      .map(({ step, assetId }) => ({ step, assetId, batch: i + 1, at })),
  ).flat();
}

describe("Machine bookings in a continuous plant calendar", () => {
  it("mixes both A01 lots on Monday, reserves each lot for F2 and waits until Wednesday to make film", () => {
    const { site, plan, options } = baselineV7Study();
    const [order] = plan.orders;
    const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
    const baseline = { ...plan, orders: [order], frozen: true };
    const original = structuredClone(baseline);
    const scenario = { ...options, freezerSlots: 300, freezerOpening: 297 };
    const direct = simulateWeek(site, baseline, scenario);
    const delayed = simulateWeek(
      site,
      {
        ...baseline,
        orders: [{ ...order, bookings: films(order, route, wednesday) }],
      },
      scenario,
    );
    expect(baseline).toEqual(original);
    expect(direct.lots[0].filmStart).toBe(1725);
    expect(delayed.issues).toEqual([]);
    expect(delayed.lots.map((l) => l.start)).toEqual([0, 450]);
    expect(delayed.lots.map((l) => l.filmStart)).toEqual([2880, 3274]);
    expect(delayed.peak.TK).toBe(299);
    expect(delayed.peak.TK).toBeGreaterThan(direct.peak.TK);
    expect(delayed.area).toBe(6000);
    expect(delayed.area).toBe(direct.area);
    expect(delayed.onTime).toBe(1);
    for (const lot of delayed.lots) {
      expect(lot.units[0].exit).toBe(1665);
      expect(lot.ready).toBe(wednesday);
      expect(lot.filmStart!).toBeGreaterThanOrEqual(lot.labEnd!);
      for (const row of lot.items.filter(
        (i) => i.kind === "upper" || i.kind === "lower",
      )) {
        expect(row.assetId).toBe("F2");
        expect(
          row.parents.every((id) => lot.units.some((u) => u.id === id)),
        ).toBe(true);
      }
      expect(lot.units.reduce((n, u) => n + u.usedKg, 0)).toBeCloseTo(
        lot.usedKg,
      );
    }
  });

  it("keeps a frozen reservation and pauses the resin clock across two week boundaries", () => {
    const { site, order, route, plan, options, run } = fixture();
    const target = 2 * WEEK + wednesday;
    order.bookings = films(order, route, target);
    options.freezerSlots = 300;
    options.freezerOpening = 297;
    const first = run();
    expect(first.lots[0]).toMatchObject({
      status: "open",
      usedKg: 0,
      items: [],
    });
    expect(first.lots[0].reason).toContain("Reserved for");
    expect(
      first.lots[0].units.every(
        (u) => u.frozen !== undefined && u.exit === undefined,
      ),
    ).toBe(true);
    const reservation = first.events.find((e) => e.kind === "storage")!;
    expect(reservation.end).toBe(WEEK);
    expect(reservation.start).toBeLessThan(first.lots[0].units[0].frozen!);
    expect(first.peak.TK).toBe(300);
    expect(first.opening?.TK).toBe(297);
    const continuation = simulatePeriod(site, [plan, empty, empty], options);
    const [lot] = continuation.lots;
    expect(lot.status).toBe("complete");
    expect(lot.filmStart).toBe(target);
    expect(lot.units[0].exit).toBe(target - 19 * 60);
    expect(lot.expires).toBe(
      lot.batchEnd! + 100 * 60 + lot.units[0].exit! - lot.units[0].frozen!,
    );
    expect(continuation.events.find((e) => e.kind === "storage")).toMatchObject(
      {
        start: reservation.start,
        end: lot.units[0].exit,
        units: 3,
        lotId: "W1-A-1",
      },
    );
    expect(continuation.onTime).toBe(0);
    expect(continuation.area).toBe(4000);
  });

  it("charges opening stock and already reserved arrivals before admitting another lot", () => {
    const { order, route, options, run } = fixture();
    options.freezerSlots = 300;
    options.freezerOpening = 297;
    order.batches = 2;
    order.bookings = films(order, route, wednesday);
    const result = run();
    const [first, second] = result.lots;
    expect(result.peak.TK).toBe(300);
    const wait = result.events.find(
      (e) => e.lotId === second.id && e.assetId === "TK" && e.kind === "wait",
    )!;
    expect(wait.start).toBe(second.batchEnd);
    expect(wait.end).toBe(first.units[0].exit);
    expect(second.units[0].pickup!).toBeGreaterThanOrEqual(wait.end);
    expect(second.ready!).toBeGreaterThan(wednesday);
    options.freezerOpening = 298;
    const blocked = run();
    expect(blocked.lots[0].status).toBe("blocked");
    expect(blocked.lots[0].reason).toMatch(/needs 3 slots.*2 free/);
    expect(blocked.area).toBe(0);
    options.packaging = "moulds";
    expect(run().lots[0].status).toBe("complete");
  });

  it("calculates slot demand from declared containers per slot where no recipe packaging exists", () => {
    const { route, options, run } = fixture();
    delete route.upper.mixer.recipes!.find(
      (r) => r.productId === route.upper.product.id,
    )!.packaging;
    route.upper.material.quantity = 80;
    route.upper.material.containersPerSlot = 2;
    options.freezerSlots = 3;
    const [lot] = run().lots;
    expect(lot.status).toBe("complete");
    expect(lot.units.map((u) => u.kg)).toEqual([160, 160, 30]);
    route.upper.material.containersPerSlot = 1;
    expect(run().lots[0].status).toBe("blocked");
  });

  it("leaves later orders blocked by freezer demand until their outtime expires", () => {
    const { order, route, options, run } = fixture();
    options.freezerSlots = 3;
    order.batches = 2;
    order.bookings = films(order, route, 2 * WEEK + wednesday);
    const result = run();
    expect(result.lots.map((l) => l.status)).toEqual(["open", "expired"]);
    expect(result.lots[1].reason).toContain("outtime");
    expect(result.lots[1].usedKg).toBe(0);
    expect(result.events.find((e) => e.kind === "loss")?.assetId).toBe("TK");
  });

  it("retains the wait at the cutoff when another reservation still occupies the last slot", () => {
    const { order, route, options, run } = fixture();
    options.freezerSlots = 3;
    order.batches = 2;
    route.upper.material.outtime = 500;
    order.bookings = films(order, route, 2 * WEEK + wednesday);
    const result = run();
    expect(result.lots[1].reason).toMatch(/No space available/);
    expect(
      result.events.some(
        (e) =>
          e.kind === "wait" &&
          e.lotId === "A-2" &&
          e.end === WEEK &&
          e.assetId === "TK",
      ),
    ).toBe(true);
  });

  it("accounts for full vehicle waves, empty returns, minimum cooling, and weekend logistics", () => {
    const { order, route, options, run, site, plan } = fixture();
    options.vehicleSlots = 1;
    order.bookings = films(order, route, wednesday);
    const [oneVehicle] = run().lots;
    expect(oneVehicle.units.map((u) => u.exit)).toEqual([1590, 1665, 1740]);
    expect(oneVehicle.ready).toBe(wednesday);
    options.vehicleSlots = 4;
    options.coldMinutes = 1800;
    const [cooled] = run().lots;
    expect(
      cooled.units[0].exit! - cooled.units[0].frozen!,
    ).toBeGreaterThanOrEqual(1800);
    expect(cooled.filmStart!).toBeGreaterThan(wednesday);
    order.bookings = films(order, route, WEEK);
    const next = simulatePeriod(site, [plan, empty], options);
    expect(next.lots[0].units[0].arrived).toBe(8160);
    expect(next.lots[0].filmStart).toBe(WEEK);
  });

  it("moves each machine operation independently, including shared master-roll work and a single slit", () => {
    const { book, order, run } = fixture();
    order.bookings = [
      book("mix", 30),
      book("O1", 2000),
      book("T1", 3000),
      book("T1.2-S", 3600),
    ];
    const result = run();
    expect(result.issues).toEqual([]);
    const [lot] = result.lots;
    expect(lot.status).toBe("complete");
    expect(lot.start).toBe(30);
    expect(lot.filmStart!).toBeLessThan(2000);
    for (const b of order.bookings) {
      const first = result.events.find(
        (e) =>
          e.assetId === b.assetId &&
          ["setup", "work"].includes(e.kind) &&
          e.itemId === (b.step === "mix" ? undefined : lot.id + "-" + b.step),
      )!;
      expect(first.start).toBeGreaterThanOrEqual(b.at);
    }
    const cut = lot.items.find((i) => i.id === "A-1-T1.1-S")!;
    expect(cut.release!).toBeLessThan(3600);
  });

  it("does not reserve machines before their targets and sorts already waiting bookings by target", () => {
    const { book, order, plan, run } = fixture();
    const make = (id: string, at: number) => ({
      ...order,
      id,
      bookings: [book("mix", at)],
    });
    plan.orders = [make("B", 250), make("C", 210), order];
    const result = run();
    expect(
      result.lots
        .slice()
        .sort((a, b) => a.start! - b.start!)
        .map((l) => l.id),
    ).toEqual(["A-1", "C-1", "B-1"]);
    expect(
      result.events.find(
        (e) =>
          e.lotId === "B-1" &&
          e.kind === "wait" &&
          e.label.startsWith("Planned start"),
      ),
    ).toMatchObject({ start: 0, end: 250 });
  });

  it("offsets a later week's targets and honors material release even after a target has passed", () => {
    const { book, order, plan, site, options } = fixture();
    order.release = 300;
    order.batches = 2;
    order.bookings = [book("mix", 0), book("mix", 900, 2)];
    const result = simulatePeriod(site, [empty, plan], options);
    expect(result.lots.map((l) => l.start)).toEqual([WEEK + 300, WEEK + 900]);
  });

  it("does not keep recording a planned wait after material expiry", () => {
    const { book, order, run } = fixture();
    order.bookings = [book("T1", WEEK + 1)];
    const result = run();
    const [lot] = result.lots;
    expect(lot.status).toBe("expired");
    const wait = result.events.find(
      (e) =>
        e.itemId === "A-1-T1" &&
        e.kind === "wait" &&
        e.label.startsWith("Planned start"),
    )!;
    expect(wait.end).toBe(lot.end);
  });

  it("rejects stale operations, line changes, duplicate slots, ambiguous syntax and invalid opening stock", () => {
    const { book, order, route, options, run } = fixture();
    const entry = book("O1", 0);
    for (const bad of [
      { at: -1 },
      { at: 1.2 },
      { at: 52 * WEEK },
      { batch: 0 },
      { batch: 2 },
      { step: "U01" },
      { step: "T1.0-S" },
      { step: "O161" },
      { assetId: "" },
      { extra: "invalid" },
    ]) {
      expect(validBookings([{ ...entry, ...bad }], 1)).toBe(false);
    }
    expect(validBookings([entry, entry], 1)).toBe(false);
    for (const bad of [{ step: "T5" }, { step: "T1.3-S" }, { assetId: "F1" }]) {
      order.bookings = [{ ...entry, ...bad }];
      expect(bookingIssues(order, route)).toHaveLength(1);
      expect(run().events).toEqual([]);
    }
    order.bookings = [entry, book("O4", 42)];
    order.target = 1000;
    expect(pruneBookings(order, route).bookings).toEqual([entry]);
    expect(pruneBookings(order).bookings).toBeUndefined();
    delete order.bookings;
    for (const n of [-1, 0.5, 301]) {
      options.freezerSlots = 300;
      options.freezerOpening = n;
      expect(run().issues.length).toBeGreaterThan(0);
    }
  });
});
