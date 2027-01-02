import { describe, expect, it } from "vitest";
import type { Recipe } from "./model";
import { mixingProgram } from "./mixing-sequence";
import { nominalDuration } from "./nominal-mixer";
import { defaultShiftPolicy } from "./shift-policy";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import type { WeekLot } from "./week-model";
import { timingSteps } from "./week-review";
import { weekExample } from "./week-routes";

function fixture({
  policy = false,
  ready = 35,
  shortfall = 0,
  end = 100,
  start = 0,
  qualified = true,
  walkMinutes = 0,
  runMinutes,
}: {
  policy?: boolean;
  ready?: number;
  shortfall?: number;
  end?: number;
  start?: number;
  qualified?: boolean;
  walkMinutes?: number;
  runMinutes?: number;
} = {}) {
  const site = weekExample();
  const options = standardWeek();
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  site.shiftPolicy = {
    ...defaultShiftPolicy(),
    mode: "fixed",
    enabled: policy,
    walkMinutes,
    relief: false,
  };
  site.people = [
    {
      id: "worker",
      name: "Operator",
      shift: "Früh",
      skills: qualified ? ["M1", "M2"] : ["M2"],
    },
  ];
  const cal = new WeekCalendar(site, options, result, 1, end);
  const machine = (id: string) => ({
    ...site.assets.find((a) => a.id === id)!,
    crew: 1,
  });
  const recipe: Recipe = {
    productId: "resin",
    stepId: "mix",
    name: "Charge resin",
    inputs: [
      { materialId: "A", name: "Base", amount: 405, unit: "kg" },
      { materialId: "B", name: "Filler", amount: 80, unit: "kg" },
    ],
    phases: [
      { name: "Feed A", charge: "A", minutes: 5, attendance: "manual" },
      { name: "Blend", minutes: 20, attendance: "automatic" },
      { name: "Feed B", charge: "B", minutes: 5, attendance: "manual" },
      {
        name: "Control",
        check: { materialId: "B", shortfall, topUpMinutes: 4 },
        minutes: 3,
        attendance: "manual",
      },
    ],
  };
  function job(id: string, machineId: string) {
    const lot: WeekLot = {
      id,
      orderId: id,
      routeId: "",
      product: "",
      kg: 485,
      packs: "",
      units: [],
      items: [],
      area: 0,
      plannedArea: 0,
      usedKg: 0,
      status: "open",
      reason: "",
    };
    result.lots.push(lot);
    return {
      lot,
      machine: machine(machineId),
      recipe,
      priority: 1,
      resin: "H1",
      label: "Mix",
      begin: () => {
        lot.reason = "Mixing";
      },
      done: () => {
        lot.batchEnd = cal.now;
      },
    };
  }
  const first = job("first", "M1");
  let supplied = ready <= 0;
  cal.at(ready, () => {
    supplied = true;
  });
  const requests: [string, number][] = [];
  cal.enqueue({
    ...first,
    bookedAt: start,
    runMinutes,
    chargeWait: (id) => {
      requests.push([id, cal.now]);
      if (id === "B" && !supplied) return "Awaiting weighing · Filler";
    },
  });
  const other = (
    id: string,
    machineId: string,
    bookedAt: number,
    minutes: number,
  ) => {
    const next = job(id, machineId);
    cal.enqueue({
      ...next,
      bookedAt,
      recipe: {
        ...recipe,
        inputs: [],
        phases: [{ name: "Load", minutes, attendance: "manual" }],
      },
    });
    return next.lot;
  };
  return { cal, result, other, first, requests, recipe, options };
}

describe("Mixer additions on the plant clock", () => {
  it.each([true, false])(
    "leaves a worker available elsewhere while mixing automatically or waiting for the second ingredient (breaks %s)",
    (policy) => {
      const { cal, result, other, first, requests } = fixture({ policy });
      const second = other("second", "M2", 5, 26);
      const queued = other("queued", "M1", 5, 5);
      cal.run();
      expect(second.start).toBe(5);
      expect(second.batchEnd).toBe(31);
      expect(first.lot.batchEnd).toBe(43);
      expect(queued.start).toBeGreaterThanOrEqual(43);
      const steps = timingSteps(first.lot, result).rows.find(
        (s) => s.title === "Mixer",
      )!.events;
      expect(steps).toMatchObject([
        {
          kind: "work",
          start: 0,
          end: 5,
          crew: ["worker"],
          mix: { kind: "charge", materialId: "A", amount: 405 },
        },
        { kind: "work", start: 5, end: 25, crew: [] },
        {
          kind: "wait",
          start: 25,
          end: 35,
          crew: [],
          waitingForCharge: "B",
          label: "Feed B · Awaiting weighing · Filler",
        },
        {
          kind: "work",
          start: 35,
          end: 40,
          crew: ["worker"],
          mix: { kind: "charge", materialId: "B", amount: 80 },
        },
        {
          kind: "work",
          start: 40,
          end: 43,
          crew: ["worker"],
          mix: { kind: "check", amount: 0 },
        },
      ]);
      expect(requests.find(([id]) => id === "B")).toEqual(["B", 25]);
      const work = result.events
        .filter((e) => e.crew?.includes("worker"))
        .sort((a, b) => a.start - b.start);
      for (let i = 1; i < work.length; i++)
        expect(work[i].start).toBeGreaterThanOrEqual(work[i - 1].end);
    },
  );
  it("uses the shift calendar for the walk back to a later manual addition", () => {
    const { cal, result, other, first } = fixture({
      policy: true,
      walkMinutes: 3,
      ready: 0,
    });
    const second = other("second", "M2", 5, 10);
    cal.run();
    expect(second.start).toBe(8);
    expect(second.batchEnd).toBe(18);
    expect(result.shifts!.walkMinutes).toBe(6);
    expect(first.lot.batchEnd).toBe(36);
  });
  it("delays the addition indefinitely at the horizon, never invents a charge or releases the mixer", () => {
    const { cal, first, other, result } = fixture({
      ready: Infinity,
      end: 1500,
      policy: true,
    });
    const queued = other("queued", "M1", 30, 10);
    const second = other("second", "M2", 30, 10);
    cal.run();
    expect(cal.now).toBe(1500);
    expect(queued.start).toBeUndefined();
    expect(second.batchEnd).toBe(40);
    expect(first.lot.batchEnd).toBeUndefined();
    expect(first.lot.reason).toContain("Awaiting weighing");
    expect(result.events.filter((e) => e.waitingForCharge)).toMatchObject([
      { start: 25, end: 1500, crew: [] },
    ]);
    expect(result.events.filter((e) => e.mix)).toMatchObject([
      { mix: { materialId: "A" } },
    ]);
  });
  it("books the short charge, check, correction and recheck once despite interruptions", () => {
    const { cal, result, first } = fixture({
      ready: 0,
      shortfall: 2,
      start: 152,
      end: 250,
      policy: true,
    });
    const forecast: number[] = [];
    for (const minute of [178, 214, 215, 217, 219, 220, 221])
      cal.at(minute, () => forecast.push(cal.machineReadyAt(first.machine)));
    cal.run();
    const records = result.events.filter((e) => e.mix);
    expect(records.map((e) => [e.end, e.mix!.kind, e.mix!.amount])).toEqual([
      [157, "charge", 405],
      [212, "charge", 78],
      [215, "check", 2],
      [219, "topUp", 2],
      [222, "recheck", 0],
    ]);
    expect(records[2].label).toContain("Filler · 2 kg short");
    expect(records[3].label).toContain("Top up · Filler · 2 kg");
    expect(records[4].label).toContain("Recheck · Filler · Passed");
    expect(result.events.find((e) => e.end === 180)?.mix).toBeUndefined();
    expect(
      records
        .filter((e) => e.mix!.kind === "charge" || e.mix!.kind === "topUp")
        .reduce((n, e) => n + e.mix!.amount, 0),
    ).toBe(485);
    expect(forecast).toEqual([185, 215, 222, 222, 222, 222, 222]);
    expect(first.lot.batchEnd).toBe(222);
  });
  it("keeps a corrected dose uncommitted if the horizon cuts through manual work", () => {
    const { cal, result, first } = fixture({ ready: 0, shortfall: 2, end: 35 });
    cal.run();
    expect(first.lot.batchEnd).toBeUndefined();
    expect(result.events.filter((e) => e.mix).map((e) => e.mix!.kind)).toEqual([
      "charge",
      "charge",
      "check",
    ]);
    expect(result.events.at(-1)).toMatchObject({
      kind: "work",
      start: 33,
      end: 35,
    });
  });
  it("preserves every addition even at a shorter cycle than the number of phases", () => {
    const { cal, result, first, recipe, options } = fixture({
      ready: 0,
      runMinutes: 1,
      shortfall: 2,
    });
    const parts = mixingProgram(recipe, 1)!;
    expect(parts.map((p) => p.minutes)).toEqual([1, 1, 1, 1, 4, 1]);
    expect(
      nominalDuration(
        {
          ...recipe,
          phases: recipe.phases.map((p) => ({ ...p, minutes: 0.1 })),
        },
        "M1",
        options,
      ),
    ).toBe(4);
    cal.run();
    expect(first.lot.batchEnd).toBe(9);
    expect(result.events.filter((e) => e.mix).map((e) => e.mix)).toEqual(
      parts.flatMap((p) => (p.mix ? [p.mix] : [])),
    );
  });
  it("requires a qualified mixer operator for every manual charge", () => {
    const { cal, result, first } = fixture({ qualified: false, policy: true });
    cal.run();
    expect(first.lot.start).toBeUndefined();
    expect(result.events.filter((e) => e.mix)).toEqual([]);
    expect(result.events[0]).toMatchObject({ kind: "staff", crew: [] });
    expect(result.events[0].label).toContain("Feed A");
  });
});
