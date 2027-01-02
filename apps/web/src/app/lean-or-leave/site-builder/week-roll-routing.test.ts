import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { fibreId } from "./changeovers";
import { SAT22, SUN22, WeekCalendar } from "./week-calendar";
import { emptyPlan, standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { rollFlow, type FilmTransfer } from "./week-flow";
import { isolate } from "./week-isolation";
import type { WeekItem, WeekLot, WeekOptions } from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";

function fixture(options: Partial<WeekOptions> = {}) {
  const site = weekExample();
  const route = weekRoutes(site).routes[0];
  const { freezer, thaw, film } = route.upper;
  const { tape, tapeRecipe, upperMaterial, dispatch } = route;
  const settings = { ...standardWeek(), production24: true, ...options };
  const result = simulateWeek(site, emptyPlan(), settings);
  result.capacity[freezer.id] = 1;
  result.capacity[thaw.id] = 1;
  const calendar = new WeekCalendar(site, settings, result, 1);
  const storage = calendar.storage;
  const item: WeekItem = {
    id: "A-1-O1",
    kind: "upper",
    parents: [],
    assetId: film.id,
    area: 1000,
    at: 0,
    expires: 500,
  };
  const lot: WeekLot = {
    id: "A-1",
    orderId: "A",
    routeId: route.id,
    product: route.upper.product.name,
    kg: 250,
    packs: "",
    units: [],
    items: [item],
    area: 0,
    plannedArea: 0,
    usedKg: 0,
    status: "open",
    reason: "",
  };
  const after = (delay: number, done: () => void) =>
    calendar.at(calendar.now + delay, done);
  const deadlines: number[] = [];
  const flow = rollFlow(calendar, storage, lot, freezer, thaw, after, (row) =>
    deadlines.push(row.expires),
  );
  const roll: FilmTransfer["roll"] = { lengthM: 1000, crateKg: 250 };
  const arrivals: number[] = [];
  function send(directMinutes: number, target?: number) {
    flow.supply(
      film,
      tape,
      tapeRecipe,
      item,
      { ...upperMaterial, thaw: 0.5, warm: 0 },
      10,
      target,
      () => arrivals.push(calendar.now),
      undefined,
      { roll, directMinutes },
    );
  }
  function reject() {
    isolate(lot, item, calendar.now, 1, 1000);
    storage.isolate(lot, dispatch, 1, item);
  }
  return {
    calendar,
    lot,
    result,
    item,
    tape,
    send,
    reject,
    roll,
    arrivals,
    deadlines,
    freezer,
    thaw,
  };
}

function bookedPair(
  step?: string,
  scenario?: "another product" | "late fibre" | "late tape",
) {
  const { site, plan, options } = baselineV7Study();
  const [order] = plan.orders;
  const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
  order.batches = 1;
  delete order.target;
  order.filmM = 1000;
  order.filmRolls = {
    dailyM: 12000,
    packMinutes: 5,
    labelMinutes: 2,
    directMinutes: 90,
  };
  const orders = [order];
  if (scenario === "another product") {
    // A03 uses the same lines as A01 for a different product.
    const other = {
      ...order,
      id: "A03",
      routeId: plan.orders[2].routeId,
      release: 3000,
    };
    orders.push(other);
  }
  if (step)
    orders[orders.length - 1].bookings = [
      { batch: 1, step, assetId: route.upper.film.id, at: 5000 },
    ];
  route.upperMaterial.outtime = route.lowerMaterial.outtime = 48;
  options.isolateExpiredRolls = true;
  if (scenario === "late tape")
    order.bookings!.push({
      batch: 1,
      step: "T1",
      assetId: route.tape.id,
      at: 5400,
    });
  if (scenario === "late fibre") {
    const fibre = fibreId(route.tapeRecipe);
    site.materials!.find((m) => m.id === fibre)!.deliveryLeadDays = 0;
    options.receiptDelayHours = 84;
  }
  const run = simulateWeek(site, { ...plan, orders }, options);
  expect(run.issues).toEqual([]);
  const lot = run.lots.find((l) => l.orderId === order.id)!;
  const film = (step: string) => {
    const id = lot.id + "-" + step;
    const roll = lot.filmRuns!.find((r) => r.id === id)!.roll!;
    const item = lot.items.find((i) => i.id === id)!;
    return { roll, item };
  };
  return film;
}

it("keeps a shared test running when only a roll-specific task should stop", () => {
  for (const scope of ["shared", "roll", "wrap"]) {
    const { calendar, lot, item, reject, tape } = fixture();
    const finished: number[] = [];
    calendar.sample({
      asset: tape,
      lot,
      itemId: item.id,
      people: 1,
      left: 5,
      ...(scope === "roll"
        ? { rollHandling: true as const }
        : scope === "wrap"
          ? { handling: "Wrap film roll" }
          : {}),
      done: () => finished.push(calendar.now),
    });
    calendar.at(1, reject);
    calendar.run();
    expect(finished).toEqual(scope === "shared" ? [5] : []);
  }
});

describe("Individual film transfer", () => {
  it.each([
    ["U1", "O1"],
    ["O1", "U1"],
  ])(
    "protects the first film against outtime when only %s is booked",
    (late, early) => {
      const film = bookedPair(late);
      const { roll, item } = film(early);
      expect(roll).toMatchObject({ destination: "freezer", demandAt: 5000 });
      expect(item).toMatchObject({ frozen: 1912, exit: 3800, available: 5000 });
      expect(item.release).toBeLessThan(item.available!);
      expect(item.removedAt).toBeUndefined();
      expect(item.consumed).toBeGreaterThanOrEqual(film(late).item.available!);
      expect(item.consumed).toBeLessThan(item.expires);
      expect(film("O2").roll.destination).toBe("tape");
    },
  );

  it("keeps an unbooked pair direct when another pair or product has a booking", () => {
    for (const film of [
      bookedPair(),
      bookedPair("U2"),
      bookedPair("U1", "another product"),
    ]) {
      expect(film("O1").roll).toMatchObject({
        destination: "tape",
        demandAt: 1912,
      });
      expect(film("O1").item.available).toBe(1912);
    }
  });

  it("holds for a later fibre delivery even if the partner film is booked earlier", () => {
    const film = bookedPair("U1", "late fibre");
    for (const step of ["O1", "O2"]) {
      const { roll, item } = film(step);
      expect(roll).toMatchObject({ destination: "freezer", demandAt: 5040 });
      expect(item).toMatchObject({ exit: 3840, available: 5040 });
    }
  });

  it("uses the later tape booking for both dispatch and withdrawal", () => {
    const { roll, item } = bookedPair("U1", "late tape")("O1");
    expect(roll).toMatchObject({ destination: "freezer", demandAt: 5400 });
    expect(item).toMatchObject({ exit: 4200, available: 5400 });
  });

  it("uses the inclusive direct window while the roll is still waiting for its own lab result", () => {
    const { calendar, item, send, roll, arrivals } = fixture();
    send(30, 40);
    calendar.at(60, () => {
      item.release = calendar.now;
    });
    calendar.run();
    expect(roll).toMatchObject({ destination: "tape", demandAt: 40 });
    expect(arrivals).toEqual([10]);
    expect(item).toMatchObject({ available: 10, release: 60, expires: 500 });
    expect(item.frozen).toBeUndefined();
  });

  it("holds the film cold until the booking even without the global buffer switch and keeps the release independent", () => {
    const { calendar, item, send, roll, arrivals, deadlines, freezer, thaw } =
      fixture();
    send(30, 210);
    calendar.at(90, () => {
      item.release = calendar.now;
    });
    calendar.run();
    expect(roll).toMatchObject({ destination: "freezer", demandAt: 210 });
    expect(item).toMatchObject({
      frozen: 10,
      release: 90,
      exit: 160,
      available: 210,
    });
    expect(deadlines).toEqual([650]);
    expect(arrivals).toEqual([210]);
    expect(calendar.storage.free(freezer)).toBe(1);
    expect(calendar.storage.free(thaw)).toBe(1);
  });

  it("sees the tape queue without a booking and rechecks it before thawing", () => {
    const { calendar, lot, item, tape, send, roll, arrivals, result } =
      fixture();
    const previous: WeekLot = {
      ...lot,
      id: "other",
      orderId: "other",
      items: [],
    };
    function work(minutes: number) {
      calendar.enqueue({
        lot: previous,
        machine: tape,
        priority: 1,
        resin: "H1",
        label: "Tape",
        recipe: {
          productId: "other",
          stepId: "other",
          name: "Tape",
          inputs: [],
          phases: [{ name: "Production", minutes }],
        },
        begin: () => {},
        done: () => {},
      });
    }
    work(160);
    calendar.at(10, () => send(30));
    calendar.at(40, () => work(65));
    calendar.run();
    expect(roll).toMatchObject({ destination: "freezer", demandAt: 160 });
    expect(result.events.filter((e) => e.machineHold)).toMatchObject([
      { start: 20, end: 110, plannedAt: 160 },
      { start: 110, end: 175, plannedAt: 225 },
    ]);
    expect(item.exit).toBe(175);
    expect(arrivals).toEqual([225]);
    expect(item.release).toBeUndefined();
  });

  it("does not thaw into a tape shutdown that starts after put-away but before direct arrival", () => {
    const { calendar, item, send, roll, arrivals } = fixture({
      outageAsset: "T1",
      outageStart: 20,
      outageMinutes: 155,
      travelTimes: [{ from: "F1", to: "T1", minutes: 25 }],
    });
    send(5);
    calendar.run();
    expect(roll).toMatchObject({ destination: "freezer", demandAt: 175 });
    expect(item).toMatchObject({ frozen: 10, exit: 125 });
    expect(arrivals).toEqual([175]);
  });

  it("preserves the cold stock when the tape line has no qualified crew", () => {
    const { calendar, item, tape, send, roll, arrivals, freezer } = fixture();
    tape.crew = 100;
    send(90);
    calendar.run();
    expect(roll.destination).toBe("freezer");
    expect(roll.demandAt).toBeUndefined();
    expect(item.frozen).toBe(10);
    expect(item.exit).toBeUndefined();
    expect(arrivals).toEqual([]);
    expect(calendar.storage.free(freezer)).toBe(0);
  });

  it("includes handling and a known weekend closure in the earliest direct arrival", () => {
    const { calendar, item, send, roll, arrivals } = fixture({
      dynamicLogistics: true,
    });
    item.expires = SUN22 + 60;
    calendar.at(SAT22 - 7, () => send(0, SUN22 + 7));
    calendar.run();
    expect(roll).toMatchObject({ destination: "tape", demandAt: SUN22 + 7 });
    expect(arrivals).toEqual([SUN22 + 7]);
    expect(item.release).toBeUndefined();
  });

  it.each([0, 1, 2])(
    "redirects a hold known at minute %i before direct departure into cold quarantine",
    (hold) => {
      const { calendar, item, send, roll, arrivals, freezer } = fixture({
        dynamicLogistics: true,
      });
      if (hold === 0) roll.heldAt = 0;
      else
        calendar.at(hold, () => {
          roll.heldAt = calendar.now;
        });
      send(60);
      calendar.run();
      expect(roll.destination).toBe("freezer");
      expect(item.frozen).toBe(hold === 0 ? 14 : 16);
      expect(item.exit).toBeUndefined();
      expect(item.release).toBeUndefined();
      expect(arrivals).toEqual([]);
      expect(calendar.storage.free(freezer)).toBe(0);
    },
  );

  it("reroutes a queued direct transfer once when the result arrives before a vehicle", () => {
    const { calendar, item, send, roll, arrivals, result } = fixture({
      dynamicLogistics: true,
    });
    item.expires = SUN22 + 60;
    calendar.at(SAT22 + 10, () => send(60));
    calendar.at(SAT22 + 20, () => {
      roll.heldAt = calendar.now;
    });
    calendar.run();
    expect(result.loadedTrips).toBe(1);
    expect(roll.destination).toBe("freezer");
    expect(item.frozen).toBe(SUN22 + 14);
    expect(item.exit).toBeUndefined();
    expect(arrivals).toEqual([]);
  });

  it("completes a dispatched trip even if the decision arrives in transit", () => {
    const { calendar, item, send, roll, arrivals } = fixture({
      dynamicLogistics: true,
    });
    send(60);
    calendar.at(3, () => {
      roll.heldAt = calendar.now;
    });
    calendar.run();
    expect(roll.destination).toBe("tape");
    expect(item.release).toBeUndefined();
    expect(item.available).toBe(14);
    expect(arrivals).toEqual([14]);
  });

  it.each([12, 90, 153, 154])(
    "retains a cold roll when a hold at %i precedes loaded withdrawal",
    (hold) => {
      const { calendar, item, send, roll, arrivals, freezer, thaw } = fixture({
        dynamicLogistics: true,
        returnMinutes: 0,
      });
      send(60, 210);
      calendar.at(hold, () => {
        roll.heldAt = calendar.now;
      });
      calendar.run();
      expect(item.frozen).toBe(14);
      expect(item.exit).toBeUndefined();
      expect(item.release).toBeUndefined();
      expect(arrivals).toEqual([]);
      expect(calendar.storage.free(freezer)).toBe(0);
      expect(calendar.storage.free(thaw)).toBe(1);
    },
  );

  it.each([166, 180, 197])(
    "finishes a dispatched withdrawal but keeps the film at thawing when placed on hold at %i",
    (hold) => {
      const { calendar, item, send, roll, arrivals, freezer, thaw } = fixture({
        dynamicLogistics: true,
        returnMinutes: 0,
      });
      send(60, 210);
      calendar.at(hold, () => {
        roll.heldAt = calendar.now;
      });
      calendar.run();
      expect(item.exit).toBe(154);
      expect(item.release).toBeUndefined();
      expect(arrivals).toEqual([]);
      expect(calendar.storage.free(freezer)).toBe(1);
      expect(calendar.storage.free(thaw)).toBe(0);
    },
  );

  it.each([5, 90, 178])(
    "isolates a rejected roll at minute %i and releases only its own reservations",
    (time) => {
      const { calendar, item, send, reject, arrivals, freezer, thaw } = fixture(
        { dynamicLogistics: true, returnMinutes: 0 },
      );
      send(30, 210);
      calendar.at(time, reject);
      calendar.run();
      expect(item.removedAt).toBe(time);
      expect(item.release).toBeUndefined();
      expect(item.available).toBeUndefined();
      expect(arrivals).toEqual([]);
      expect(calendar.storage.free(freezer)).toBe(1);
      expect(calendar.storage.free(thaw)).toBe(1);
    },
  );
});
