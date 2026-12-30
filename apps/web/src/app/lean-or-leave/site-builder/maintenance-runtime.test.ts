import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import type { Part } from "./model";
import { parseProject } from "./storage";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekLot, type WeekOptions } from "./week-model";
import { weekExample } from "./week-routes";

function component(duration = 20, elapsed = 0, hours = 1): Part {
  return { name: "Drive", hours, maintenance: { duration, elapsed } };
}

function fixture(
  parts: Record<string, Part[]>,
  end = 240,
  settings: Partial<WeekOptions> = {},
) {
  const site = weekExample();
  const options = { ...standardWeek(), production24: true, ...settings };
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  const asset = (id: string) => site.assets.find((a) => a.id === id)!;
  for (const [id, components] of Object.entries(parts))
    asset(id).parts = components;
  site.people = (["Früh", "Spät", "Nacht"] as const).flatMap((shift) =>
    Object.keys(parts).map((id) => ({
      id: id + shift,
      name: id + shift,
      skills: [id],
      shift,
    })),
  );
  const cal = new WeekCalendar(site, options, result, 1, end);
  function work(id: string, lotId: string, minutes: number, bookedAt = 0) {
    const lot: WeekLot = {
      id: lotId,
      orderId: lotId,
      routeId: "r",
      product: "p",
      kg: 1,
      packs: "",
      units: [],
      items: [],
      area: 0,
      plannedArea: 0,
      usedKg: 0,
      status: "open",
      reason: "",
    };
    cal.enqueue({
      lot,
      bookedAt,
      machine: {
        ...asset(id),
        crew: 1,
        changeovers: [{ from: "r", to: "r", people: 1, setup: 7, cleaning: 3 }],
      },
      recipe: {
        productId: "p",
        stepId: "s",
        name: "Produce",
        inputs: [],
        phases: [{ name: "Production", minutes }],
      },
      label: "Produce",
      resin: "r",
      priority: 1,
      begin: () => {},
      done: () => {},
    });
    return lot;
  }
  return { cal, result, work };
}

describe("Component service on the shared production calendar", () => {
  it("takes the machine only after its current operation and counts neither outage nor setup", () => {
    const { cal, result, work } = fixture({ M1: [component()] }, 240, {
      outageAsset: "M1",
      outageStart: 30,
      outageMinutes: 12,
    });
    work("M1", "first", 70);
    work("M1", "next", 65);
    cal.run();
    expect(result.maintenance).toMatchObject({
      serviceMinutes: 40,
      waitingMinutes: 0,
      blockedMinutes: 40,
      completed: 2,
      orders: [
        {
          lotId: "first",
          due: 72,
          queued: 82,
          start: 82,
          end: 102,
          operatingMinutes: 70,
        },
        {
          lotId: "next",
          due: 172,
          queued: 177,
          start: 177,
          end: 197,
          operatingMinutes: 65,
        },
      ],
      counters: [{ workedMinutes: 135, endMinutes: 0 }],
    });
    expect(result.events.filter((e) => e.kind === "setup")).toMatchObject([
      { start: 102, end: 112 },
    ]);
    expect(
      result.events.some(
        (e) =>
          e.label.includes("Maintenance") && e.start === 82 && e.end === 102,
      ),
    ).toBe(true);
  });
  it("books the technician for online service without closing the machine", () => {
    const part = component(20, 1);
    part.maintenance!.requiresStop = false;
    part.maintenance!.requiresCleaning = true;
    const { cal, result, work } = fixture({
      M1: [part],
      M2: [component(15, 1)],
    });
    work("M1", "first", 30);
    work("M2", "next", 30);
    cal.run();
    expect(result.maintenance).toMatchObject({
      serviceMinutes: 35,
      blockedMinutes: 35,
      waitingMinutes: 20,
      orders: [
        { start: 0, end: 20, requiresCleaning: true },
        { start: 20, end: 35 },
      ],
      counters: [{ endMinutes: 10 }, { endMinutes: 30 }],
    });
    expect(result.events.filter((e) => e.kind === "work")).toMatchObject([
      { assetId: "M1", start: 0, end: 30 },
      { assetId: "M2", start: 35, end: 65 },
    ]);
  });
  it("services initially due parts in sequence with one technician and counts blocked machine time once", () => {
    const { cal, result, work } = fixture({
      M1: [component(20, 1), component(10, 1)],
      M2: [component(15, 1)],
    });
    work("M1", "A", 10);
    work("M2", "B", 10);
    cal.run();
    expect(result.maintenance).toMatchObject({
      serviceMinutes: 45,
      waitingMinutes: 30,
      blockedMinutes: 75,
      completed: 3,
      orders: [
        { assetId: "M1", partIndex: 0, due: 0, start: 0, end: 20 },
        { assetId: "M1", partIndex: 1, due: 0, start: 20, end: 30 },
        { assetId: "M2", partIndex: 0, due: 0, start: 30, end: 45 },
      ],
    });
    expect(result.events.filter((e) => e.kind === "work")).toMatchObject([
      { assetId: "M1", start: 30, end: 40 },
      { assetId: "M2", start: 45, end: 55 },
    ]);
  });
  it("splits service holds and planned stops in the waiting lot and shows the actual technician reservation", () => {
    const { cal, result, work } = fixture({ M1: [component(20, 1)] }, 100, {
      outageAsset: "M1",
      outageStart: 5,
      outageMinutes: 20,
    });
    work("M1", "waiting", 10);
    cal.run();
    expect(result.maintenance?.blockedMinutes).toBe(25);
    expect(result.events.filter((e) => e.kind === "wait")).toMatchObject([
      { label: "Maintenance · Produce", start: 0, end: 5 },
      { label: "Technical stop · Produce", start: 5, end: 25 },
      { label: "Maintenance · Produce", start: 25, end: 45 },
    ]);
    expect(result.events.filter((e) => e.maintenance)).toMatchObject([
      { assetId: "M1", resource: "Technician 1", start: 25, end: 45 },
    ]);
  });
  it("keeps a planned outage clear and uses its gap for another machine", () => {
    const { cal, result } = fixture(
      { M1: [component(20, 1)], M2: [component(15, 1)] },
      100,
      { outageAsset: "M1", outageStart: 5, outageMinutes: 20 },
    );
    cal.run();
    expect(result.maintenance).toMatchObject({
      serviceMinutes: 35,
      waitingMinutes: 5,
      blockedMinutes: 40,
      orders: [
        { assetId: "M1", start: 25, end: 45 },
        { assetId: "M2", start: 0, end: 15 },
      ],
    });
  });
  it("carries metered work through Sunday and leaves unfinished service open at cutoff", () => {
    const { cal, result, work } = fixture(
      { M1: [component(20, 1, 2)] },
      WEEK + 40,
    );
    work("M1", "cross-week", 70, WEEK - 40);
    cal.run();
    expect(result.maintenance).toMatchObject({
      serviceMinutes: 10,
      completed: 0,
      orders: [{ due: WEEK + 20, start: WEEK + 30, operatingMinutes: 130 }],
      counters: [{ startMinutes: 60, workedMinutes: 70, endMinutes: 130 }],
    });
    expect(result.maintenance!.orders[0].end).toBeUndefined();
  });
  it("excludes slitter defect stops and keeps a due order open until the machine is released", () => {
    const { cal, result, work } = fixture({ S1: [component()] }, 80, {
      slitterStops: 2,
      defectMinutes: 5,
    });
    work("S1", "A", 90);
    cal.run();
    expect(result.maintenance).toMatchObject({
      completed: 0,
      blockedMinutes: 0,
      serviceMinutes: 0,
      counters: [{ workedMinutes: 70 }],
      orders: [{ due: 65, operatingMinutes: 70 }],
    });
    expect(result.maintenance!.orders[0].queued).toBeUndefined();
  });
  it("leaves unconfigured projects unchanged and never starts service before the mixer's last pickup", () => {
    const { site, plan, options } = baselineV7Study();
    plan.orders = plan.orders.slice(0, 1);
    plan.commitments = [];
    expect(simulateWeek(site, plan, options).maintenance).toBeUndefined();
    const part = site.assets.find((a) => a.id === "M2")!.parts[0];
    part.maintenance = { duration: 45, elapsed: part.hours - 1 };
    const run = simulateWeek(site, plan, options);
    const order = run.maintenance!.orders[0];
    expect(order).toBeDefined();
    const lot = run.lots.find((l) => l.id === order.lotId)!;
    expect(order.due).toBeLessThan(lot.batchEnd!);
    expect(order.start).toBe(lot.mixerFree);
    expect(order.end).toBe(lot.mixerFree! + 45);
    expect(part.maintenance.elapsed).toBe(part.hours - 1);
  });
  it("keeps an unscheduled service profile out of the calendar and carries the active crew requirement", () => {
    const due = component(20, 1),
      paused = component(15, 1);
    due.maintenance = {
      ...due.maintenance!,
      lastService: "2026-03-19",
      staff: 3,
    };
    paused.maintenance = {
      ...paused.maintenance!,
      scheduled: false,
      lastService: "2026-02-27",
      staff: 2,
    };
    const { cal, result } = fixture({ M1: [due], M2: [paused] });
    cal.run();
    expect(result.maintenance?.counters).toHaveLength(1);
    expect(result.maintenance?.orders).toMatchObject([
      { assetId: "M1", start: 0, end: 20, staff: 3 },
    ]);
    const inactive = fixture({ M1: [paused] });
    inactive.cal.run();
    expect(inactive.result.maintenance).toBeUndefined();
  });
  it("round trips valid meters and rejects an impossible opening state or duration", () => {
    const site = weekExample();
    const part = site.assets.find((a) => a.id === "M1")!.parts[0];
    part.maintenance = {
      duration: 1,
      elapsed: part.hours,
      requiresCleaning: true,
      requiresStop: false,
    };
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    for (const settings of [
      { duration: 1, elapsed: part.hours + 1 },
      { duration: 1, elapsed: 0, requiresStop: "false" },
      { duration: 1, elapsed: 0, requiresCleaning: 1 },
      { duration: 1, elapsed: 0, staff: 0 },
      { duration: 1, elapsed: 0, staff: 1.5 },
      { duration: 1, elapsed: 0, scheduled: "no" },
      { duration: 1, elapsed: 0, lastService: "2026-02-29" },
      { duration: 1, elapsed: 0, lastService: "2026-13-01" },
      { duration: 0, elapsed: 0 },
      { duration: 1.5, elapsed: 0 },
      { duration: 10081, elapsed: 0 },
    ]) {
      Object.assign(part, { maintenance: settings });
      expect(() => parseProject(JSON.stringify(site))).toThrow(/Maintenance/);
    }
  });
});
