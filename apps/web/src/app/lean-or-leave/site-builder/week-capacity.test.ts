import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { campusSite } from "./campus";
import { currentPlanning } from "./planning-rules";
import { planningReport } from "./production-plan";
import { defaultSupport } from "./support";
import { SAT22, SUN22 } from "./week-calendar";
import { machineCapacity, plannedOperations } from "./week-capacity";
import { standardWeek } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { WEEK, type WeekPlan } from "./week-model";
import { weekExample } from "./week-routes";

function fixture() {
  const { site, plan, options } = baselineV7Study();
  const order = { ...plan.orders[0], batches: 1, target: 1000 };
  const direct: WeekPlan = { campaign: 1, orders: [order] };
  const control = simulateWeek(site, direct, options);
  const films = (at: number): WeekPlan => ({
    ...direct,
    orders: [
      {
        ...order,
        bookings: ["O1", "U1"].map((step) => ({
          step,
          batch: 1,
          assetId: "F2",
          at,
        })),
      },
    ],
  });
  return { site, options, control, direct, films };
}

describe("Machine planning", () => {
  it("forecasts available slitting after the planned tape run without pinning the slitter", () => {
    const { site, options, direct } = fixture();
    const report = planningReport({
      site,
      options: { ...options, rollBuffers: true },
      plan: { ...direct, rules: currentPlanning },
      weeks: 3,
      backlog: false,
    });
    expect(report.issues).toEqual([]);
    const tape = report.operations.find((op) => op.step === "T1")!;
    expect(tape.plannedStart).toBe(2 * WEEK);
    const cuts = report.operations.filter((op) => op.assetId === "S2");
    expect(cuts).toHaveLength(2);
    for (const cut of cuts) {
      expect(cut).toMatchObject({ estimated: true, booked: false });
      expect(cut.plannedStart).toBeGreaterThan(tape.plannedStart);
    }
    const capacity = (week: number) =>
      machineCapacity(
        site,
        options,
        report.run,
        report.operations,
        (week - 1) * WEEK,
        week * WEEK,
      ).find((c) => c.asset.id === "S2")!.booked;
    expect(capacity(1)).toBe(0);
    expect(capacity(3)).toBeGreaterThan(0);
  });
  it("keeps every projected start and duration independent of an unexpected receipt delay", () => {
    const { site, options, direct } = fixture();
    site.materials!.find((m) => m.id === "base")!.deliveryLeadDays = 0;
    for (const plan of [direct, { ...direct, rules: currentPlanning }]) {
      const scenario = { site, options, plan, weeks: 1, backlog: false };
      const forecast = planningReport(scenario);
      const late = planningReport({
        ...scenario,
        options: { ...options, receiptDelayHours: 12 },
      });
      expect(late.issues).toEqual([]);
      expect(late.run.lots[0].start).toBeGreaterThan(
        forecast.run.lots[0].start!,
      );
      const slots = (x: typeof forecast) =>
        x.operations.map(({ id, planned, booked, estimated }) => ({
          id,
          planned,
          booked,
          estimated,
        }));
      expect(slots(late)).toEqual(slots(forecast));
      expect(late.plans).toEqual(forecast.plans);
    }
  });

  it("uses physical operations for a partial order, with two film sides and one pass for both master rolls", () => {
    const { site, options, control, direct } = fixture();
    const before = structuredClone({ site, control, direct });
    const rows = plannedOperations(site, [direct], control, control, options);
    expect(rows.map((o) => o.step)).toEqual([
      "mix",
      "O1",
      "U1",
      "T1",
      "T1.1-S",
      "T1.2-S",
    ]);
    expect(
      rows.every((o) => o.complete && !o.estimated && !o.booked && !o.overlap),
    ).toBe(true);
    expect(rows[2]).toMatchObject({
      plannedStart: 1777,
      plannedEnd: 1841,
      actualStart: 1777,
      actualEnd: 1841,
      setup: 12,
      work: 52,
    });
    expect(rows.reduce((n, o) => n + o.setup, 0)).toBe(control.setup);
    expect(rows.reduce((n, o) => n + o.work, 0)).toBe(
      control.events
        .filter((e) => e.kind === "work")
        .reduce((n, e) => n + e.end - e.start, 0),
    );
    expect({ site, control, direct }).toEqual(before);
  });

  it("keeps overlapping target reservations distinct from serialized actual work and preserves unedited targets", () => {
    const { site, options, control, films } = fixture();
    const plan = films(2880);
    const run = simulateWeek(site, plan, options);
    expect(run.issues).toEqual([]);
    const rows = plannedOperations(site, [plan], control, run, options);
    const shifted = rows.filter((o) => o.overlap);
    expect(shifted).toHaveLength(2);
    expect(
      shifted.every(
        (o) => o.assetId === "F2" && o.booked && o.plannedStart === 2880,
      ),
    ).toBe(true);
    expect(rows.find((o) => o.step === "T1")).toMatchObject({
      plannedStart: 1946,
      booked: false,
      actualStart: 3101,
    });
    const [from, to] = [2880, 2932];
    const capacity = machineCapacity(site, options, run, rows, from, to);
    const film = capacity.find((c) => c.asset.id === "F2")!;
    expect(film).toMatchObject({
      booked: 104,
      available: 52,
      missing: 52,
      utilization: 200,
      work: 52,
      setup: 0,
    });
    expect(film.operations).toEqual(shifted);
    expect(
      machineCapacity(site, options, run, rows, to, to + 12).find(
        (c) => c.asset.id === "F2",
      ),
    ).toMatchObject({ work: 0, setup: 12, booked: 12 });
    expect(
      machineCapacity(site, options, run, rows, 3101, 3201).find(
        (c) => c.asset.id === "T2",
      ),
    ).toMatchObject({ booked: 0, work: 100, operations: [{ step: "T1" }] });
  });

  it("excludes closures from split operations and reconciles every setup minute in the reference week", () => {
    const { site, plan, options } = baselineV7Study();
    const run = simulateWeek(site, plan, options);
    const ops = plannedOperations(site, [plan], run, run, options);
    const totals = machineCapacity(site, options, run, ops, 0, WEEK);
    expect(totals.reduce((n, c) => n + c.setup, 0)).toBe(run.setup);
    expect(totals.find((c) => c.asset.id === "M2")).toMatchObject({
      booked: 6920,
      available: WEEK,
      setup: 295,
    });
    expect(totals.find((c) => c.asset.id === "F2")).toMatchObject({
      booked: 5858,
      available: WEEK - 1440,
      setup: 1434,
    });
    const split = ops.find((o) => o.lotId === "A22-1" && o.step === "T10")!;
    expect(split.plannedStart).toBeLessThan(SAT22);
    expect(split.plannedEnd).toBeGreaterThan(SUN22);
    const closed = machineCapacity(site, options, run, [split], SAT22, SUN22);
    expect(closed.find((c) => c.asset.id === split.assetId)).toMatchObject({
      available: 0,
      booked: 0,
      work: 0,
      setup: 0,
      operations: [],
    });
    expect(closed.find((c) => c.asset.id === "M2")!.available).toBe(1440);
  });

  it("preserves estimated load when no material can be released without making up completions", () => {
    const { site, direct, options } = fixture();
    options.freezerSlots = 1;
    options.freezerOpening = 1;
    options.fasterAsset = "M2";
    const run = simulateWeek(site, direct, options);
    expect(run.lots[0].status).toBe("blocked");
    const rows = plannedOperations(site, [direct], run, run, options);
    expect(rows).toHaveLength(6);
    expect(
      rows.every(
        (o) =>
          o.estimated &&
          o.actualStart === undefined &&
          !o.complete &&
          o.work === 0 &&
          !o.overlap,
      ),
    ).toBe(true);
    expect(rows[0].plannedEnd - rows[0].plannedStart).toBe(
      Math.ceil(445 * 0.9),
    );
    expect(rows.at(-1)?.plannedEnd).toBe(direct.orders[0].due);
  });

  it("includes only qualified staff by shift and respects exclusive assignments and relief", () => {
    const { site, direct, options } = fixture();
    for (const p of site.people) if (p.shift === "Früh") p.assignment = "M1";
    const run = simulateWeek(site, direct, options);
    const cap = (crewBonus: number) =>
      machineCapacity(site, { ...options, crewBonus }, run, [], 470, 490).find(
        (c) => c.asset.id === "M2",
      )!;
    expect(cap(0).available).toBe(10);
    expect(cap(1).available).toBe(10);
    expect(cap(2).available).toBe(20);
    const plan = fixture().direct;
    plan.orders[0].bookings = [{ step: "mix", batch: 1, assetId: "M2", at: 0 }];
    const rows = plannedOperations(site, [plan], run, run, options);
    const unstaffed = machineCapacity(site, options, run, rows, 0, 480).find(
      (c) => c.asset.id === "M2",
    )!;
    expect(unstaffed).toMatchObject({
      booked: 445,
      available: 0,
      missing: 445,
    });
    expect(unstaffed.utilization).toBeUndefined();
  });

  it("carries target times in the originating week's coordinates without aliasing identical order IDs", () => {
    const { site, options, direct, films } = fixture();
    const plans = [films(WEEK + 2880), direct];
    const control = simulatePeriod(site, [direct, direct], options);
    const run = simulatePeriod(site, plans, options);
    const rows = plannedOperations(site, plans, control, run, options);
    expect(run.issues).toEqual([]);
    expect(new Set(rows.map((o) => o.id)).size).toBe(12);
    const first = simulateWeek(site, direct, options);
    const short = plannedOperations(site, [direct], first, first, options);
    expect(rows.find((o) => o.week === 1 && o.step === "O1")?.id).toBe(
      short.find((o) => o.step === "O1")?.id,
    );
    expect(
      rows.find((o) => o.lotId === "W1-A01-1" && o.step === "O1"),
    ).toMatchObject({
      week: 1,
      batch: 1,
      orderId: "A01",
      plannedStart: WEEK + 2880,
      booked: true,
    });
    expect(
      rows.find((o) => o.lotId === "W2-A01-1" && o.step === "O1"),
    ).toMatchObject({ week: 2, batch: 1, orderId: "A01", booked: false });
    const count = (from: number, to: number) =>
      machineCapacity(site, options, run, rows, from, to).find(
        (c) => c.asset.id === "F2",
      )!;
    expect(count(0, WEEK).booked).toBe(0);
    expect(count(WEEK, 2 * WEEK).booked).toBe(count(0, 2 * WEEK).booked);
    expect(count(0, 2 * WEEK).available).toBe(2 * (WEEK - 1440));
    expect(count(0, 52 * WEEK).available).toBe(52 * (WEEK - 1440));
  });

  it("shows rewinder hours on their reserved shifts and removes the entire committed team from flexible capacity", () => {
    const site = campusSite();
    const options = standardWeek();
    const plan = { campaign: 1, orders: [] };
    for (const p of site.people)
      if (p.shift === "Spät") {
        p.skills = p.skills.filter((id) => id !== "M1");
        if (["P038", "P039"].includes(p.id)) p.skills.push("M1");
      }
    const run = simulateWeek(site, plan, options);
    const rows = plannedOperations(site, [plan], run, run, options);
    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every(
        (o) =>
          !o.editable && o.assetId === "U2" && o.label.startsWith("Rework"),
      ),
    ).toBe(true);
    const capacities = machineCapacity(site, options, run, rows, 480, 960);
    expect(capacities.find((c) => c.asset.id === "U2")!.available).toBe(480);
    expect(capacities.find((c) => c.asset.id === "M1")!.available).toBe(0);
    const off = structuredClone(site);
    off.support = defaultSupport();
    off.support.rework.enabled = false;
    const free = simulateWeek(off, plan, options);
    expect(
      machineCapacity(off, options, free, [], 480, 960).find(
        (c) => c.asset.id === "M1",
      )!.available,
    ).toBe(480);
    const week = machineCapacity(site, options, run, rows, 0, WEEK);
    expect(week.find((c) => c.asset.id === "U2")!.available).toBe(
      run.support!.reworkShifts * 480,
    );
  });

  it("counts concurrent orders, a technical stop and staff breaks only once across a shift boundary", () => {
    const { site, options } = fixture();
    const mixer = site.assets.find((a) => a.id === "M2")!;
    mixer.parts.forEach((part, index) => {
      part.maintenance = {
        elapsed: part.hours,
        duration: index === 0 ? 300 : 200,
      };
    });
    options.outageAsset = "M2";
    options.outageStart = 10;
    options.outageMinutes = 20;
    options.breakMode = "fixed";
    const run = simulateWeek(site, { campaign: 1, orders: [] }, options);
    expect(run.maintenance).toMatchObject({
      orders: [
        { queued: 0, start: 30, end: 330 },
        { queued: 0, start: 330, end: 530 },
      ],
      blockedMinutes: 510,
      waitingMinutes: 10,
      serviceMinutes: 500,
    });
    const minutes = (from: number, to: number) =>
      machineCapacity(site, options, run, [], from, to).find(
        (c) => c.asset.id === "M2",
      )!.available;
    // The technician takes M2 after its stop. Both early breaks occur on
    // the locked machine. The two late breaks still cost 45 minutes.
    expect(minutes(0, 480)).toBe(0);
    expect(minutes(470, 580)).toBe(50);
    expect(minutes(530, 660)).toBe(130);
    expect(minutes(0, 960)).toBe(385);
  });

  it("leaves a due mixer in production through pickup and clips open service to the observed week", () => {
    const { site, direct, options } = fixture();
    const part = site.assets.find((a) => a.id === "M2")!.parts[0];
    part.maintenance = { elapsed: part.hours - 1, duration: WEEK };
    const run = simulateWeek(site, direct, options);
    const order = run.maintenance!.orders[0];
    expect(order.queued).toBeGreaterThan(order.due);
    expect(order.end).toBeUndefined();
    const minutes = (from: number, to: number) =>
      machineCapacity(site, options, run, [], from, to).find(
        (c) => c.asset.id === "M2",
      )!.available;
    expect(minutes(0, order.queued!)).toBe(order.queued);
    expect(minutes(order.queued!, WEEK)).toBe(0);
    expect(minutes(WEEK - 1, WEEK + 1)).toBe(1);
  });

  it("keeps a standalone machine reservation at cutoff without claiming completion", () => {
    const site = weekExample();
    site.workflows = [
      {
        id: "reserved",
        name: "Maintenance",
        graph: {
          groups: [],
          edges: [],
          blocks: [
            {
              id: "check",
              name: "Calibration",
              kind: "activity",
              minutes: 100,
              assetId: "M1",
              people: 1,
            },
          ],
        },
      },
    ];
    const plan: WeekPlan = {
      campaign: 1,
      orders: [
        {
          id: "D",
          routeId: "",
          release: WEEK - 20,
          due: WEEK,
          priority: 1,
          batches: 1,
          process: {
            modelId: "reserved",
            releaseId: "check",
            stage: "delivery",
          },
        },
      ],
    };
    const options = standardWeek();
    const run = simulateWeek(site, plan, options);
    const rows = plannedOperations(site, [plan], run, run, options);
    expect(rows).toMatchObject([
      {
        assetId: "M1",
        lotId: "D-1",
        orderId: "D",
        step: "check",
        work: 20,
        editable: false,
        complete: false,
      },
    ]);
  });
});
