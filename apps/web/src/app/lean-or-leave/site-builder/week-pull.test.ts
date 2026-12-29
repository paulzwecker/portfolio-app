import { describe, expect, it } from "vitest";
import { legacyCampus } from "./campus";
import { baselineV7Study } from "./baseline-v7";
import { weekRoutes } from "./week-routes";
import type { Shift } from "./model";
import { SAT22, SUN22, WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import type { WeekLot, WeekOptions } from "./week-model";
import { pullWhenReady } from "./week-pull";

function fixture(
  options: Partial<WeekOptions> = {},
  shifts: Shift[] = ["Früh", "Spät", "Nacht"],
  id = "T2",
) {
  const site = legacyCampus();
  const machine = { ...site.assets.find((a) => a.id === id)!, crew: 1 };
  site.people = shifts.map((shift) => ({
    id: shift,
    name: shift,
    shift,
    skills: [id],
  }));
  const settings = { ...standardWeek(), followMachine: true, ...options };
  const result = simulateWeek(site, { orders: [], campaign: 1 }, settings);
  const cal = new WeekCalendar(site, settings, result, 1);
  const lot: WeekLot = {
    id: "A",
    orderId: "A",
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
  };
  const finished: [string, number][] = [];
  function work(itemId: string, duration: number, bookedAt?: number) {
    cal.enqueue({
      lot,
      machine,
      itemId,
      priority: 1,
      bookedAt,
      resin: "H1",
      label: itemId,
      recipe: {
        productId: "A",
        stepId: "first",
        name: "Test",
        inputs: [],
        phases: [{ name: "Run", minutes: duration }],
      },
      begin: () => {},
      done: () => finished.push([itemId, cal.now]),
    });
  }
  const departures: number[] = [];
  const pull = (target: number, lead: number, itemId = "O1") =>
    pullWhenReady(
      cal,
      { lot, machine, target, requestAt: (ready) => ready - lead, itemId },
      () => departures.push(cal.now),
    );
  const holds = () =>
    result.events.filter((e) => e.label.startsWith("Frozen · Awaiting"));
  return { cal, machine, lot, finished, work, departures, pull, holds };
}

describe("Withdraw against the observed machine queue", () => {
  it("uses the first recipe phase to forecast a withdrawal with a reduced crew", () => {
    const { cal, machine, lot } = fixture({}, ["Früh"]);
    machine.crew = 2;
    const recipe = { phases: [{ name: "Load", minutes: 10, people: 1 }] };
    expect(cal.machineReadyAt(machine)).toBe(Infinity);
    expect(cal.machineReadyAt(machine, 10, recipe)).toBe(10);
    const departures: number[] = [];
    pullWhenReady(
      cal,
      { lot, machine, recipe, target: 50, requestAt: (at) => at - 10 },
      () => departures.push(cal.now),
    );
    cal.run();
    expect(departures).toEqual([40]);
    const empty = fixture({}, []);
    expect(
      empty.cal.machineReadyAt(empty.machine, 12, {
        phases: [{ name: "Run", minutes: 5, attendance: "automatic" }],
      }),
    ).toBe(12);
  });
  it("rechecks the remaining workload and never counts a future booking as a reservation", () => {
    const { cal, work, pull, departures, finished, holds } = fixture();
    work("running", 130);
    work("later", 120, 400);
    cal.at(10, () => pull(40, 30));
    cal.at(30, () => work("queued", 90));
    cal.run();
    expect(departures).toEqual([190]);
    expect(holds()).toMatchObject([
      { itemId: "O1", start: 10, end: 100, plannedAt: 130 },
      { itemId: "O1", start: 100, end: 190, plannedAt: 220 },
    ]);
    expect(finished).toEqual([
      ["running", 130],
      ["queued", 220],
      ["later", 520],
    ]);
  });

  it.each([
    [false, 0, 50],
    [true, 0, 140],
    [true, 20, 120],
    [true, 200, 50],
  ] as const)(
    "respects the original request when follow = %s and buffer = %i",
    (followMachine, stagingBufferMinutes, minute) => {
      const { cal, pull, departures } = fixture({
        followMachine,
        stagingBufferMinutes,
        outageAsset: "T2",
        outageStart: 30,
        outageMinutes: 120,
      });
      cal.at(50, () => pull(60, 10));
      cal.run();
      expect(departures).toEqual([minute]);
    },
  );

  it("does not charge a weekend twice when a technical stop overlaps the shift closure", () => {
    const { cal, work, pull, departures, finished } = fixture({
      outageAsset: "T2",
      outageStart: SAT22 - 20,
      outageMinutes: 1500,
    });
    cal.at(SAT22 - 40, () => {
      work("previous", 60);
      pull(SAT22 + 100, 15);
    });
    cal.run();
    expect(finished).toEqual([["previous", SUN22 + 80]]);
    expect(departures).toEqual([SUN22 + 65]);
  });

  it("keeps the existing schedule for an unrelated outage and waits out missing qualifications", () => {
    const { cal, work, machine, finished } = fixture(
      {
        outageAsset: "F1",
        outageStart: 400,
        outageMinutes: 900,
      },
      ["Früh", "Nacht"],
    );
    cal.at(430, () => {
      work("early", 60);
      expect(cal.machineReadyAt(machine, 440)).toBe(970);
      expect(cal.machineReadyAt(machine, 1200)).toBe(1200);
    });
    cal.run();
    expect(finished).toEqual([["early", 970]]);
  });

  it("keeps cold stock in place if no shift can run the line", () => {
    const { cal, pull, departures, holds } = fixture({}, []);
    cal.at(20, () => pull(30, 10));
    cal.run();
    expect(departures).toEqual([]);
    expect(holds()).toMatchObject([{ start: 20, end: cal.end }]);
  });

  it("includes the slitter's remaining defect cuts when forecasting a shared machine", () => {
    const { cal, work, machine, finished } = fixture(
      { slitterStops: 3, defectMinutes: 5 },
      undefined,
      "S2",
    );
    work("cut", 40);
    cal.at(17, () => expect(cal.machineReadyAt(machine)).toBe(55));
    cal.run();
    expect(finished).toEqual([["cut", 55]]);
  });

  it("cancels the affected tasks only, including a delayed booking and pending cold withdrawal", () => {
    const { cal, lot, work, pull, finished, departures } = fixture();
    work("running", 80);
    work("queued", 40);
    work("booked", 30, 200);
    work("other", 30);
    cal.at(1, () => pull(30, 20));
    cal.at(10, () => {
      lot.rollLosses = [
        {
          ids: ["running", "queued", "booked", "O1"],
          itemId: "O1",
          at: cal.now,
          bundles: 1,
          area: 500,
        },
      ];
      work("queued", 10);
    });
    cal.run();
    expect(finished).toEqual([["other", 40]]);
    expect(cal.result.events.find((e) => e.itemId === "booked")?.end).toBe(10);
    expect(departures).toEqual([]);
  });
});

it("keeps both films cold for a twelve-hour tape outage without changing the order or the film limit", () => {
  const { site, plan, options } = baselineV7Study();
  const order = { ...plan.orders[0], batches: 1, target: 1000 };
  const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
  const start = 4500,
    delay = 12 * 60;
  route.upperMaterial.outtime = 30;
  order.bookings = [
    { batch: 1, step: "T1", assetId: route.tape.id, at: start },
  ];
  const run = (followMachine: boolean) =>
    simulateWeek(
      site,
      { ...plan, orders: [order] },
      {
        ...options,
        rollBuffers: true,
        followMachine,
        outageAsset: route.tape.id,
        outageStart: start,
        outageMinutes: delay,
      },
    );
  const control = run(false);
  const adaptive = run(true);
  expect(control.issues).toEqual([]);
  expect(adaptive.issues).toEqual([]);
  expect(control.lots[0].status).toBe("expired");
  expect(control.lots[0].end).toBeLessThan(start + delay);
  expect(adaptive.lots[0].status).toBe("complete");
  expect(order.bookings[0].at).toBe(start);
  for (const kind of ["upper", "lower"]) {
    const before = control.lots[0].items.find((i) => i.kind === kind)!;
    const after = adaptive.lots[0].items.find((i) => i.kind === kind)!;
    expect(after.frozen).toBe(before.frozen);
    expect(after.exit).toBe(before.exit! + delay);
    expect(after.available).toBe(start + delay);
    expect(after.expires).toBe(before.expires + delay);
    if (kind === "upper")
      expect(after.expires - after.at - (after.exit! - after.frozen!)).toBe(
        30 * 60,
      );
  }
});
