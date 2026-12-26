import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { componentCatalog } from "./component-catalog";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekEvent } from "./week-model";
import {
  reviewOrders,
  roles,
  type ShiftRole,
  standardChecks,
  shiftLog,
  precedingUse,
  timingSteps,
  shiftAt,
} from "./week-review";
function example() {
  const study = baselineV7Study();
  const { site, plan, options } = study;
  const graph = componentCatalog(site, site.products[0], {
    blocks: [],
    edges: [],
    groups: [],
  })
    .flatMap((s) => s.items)
    .find((i) => i.name === "Sample release and retest")!
    .part();
  for (const b of graph.blocks)
    b.outcomes?.forEach((v, i) => {
      v.probability = i ? 0 : 100;
    });
  site.workflows!.push({ id: "lab-new", name: "Lab trial", graph });
  plan.orders[0].process = {
    modelId: "lab-new",
    stage: "receiving",
    releaseId: "release",
    seed: 1,
  };
  return { ...study, run: simulateWeek(site, plan, options) };
}
describe("Weekly review", () => {
  it("reconciles all output and on-time changes with individual orders at unchanged demand", () => {
    const { site, plan, options, run } = example();
    const before = structuredClone(plan);
    const { normal, sameBooking, rolling } = standardChecks(
      site,
      plan,
      options,
    )!;
    expect(plan).toEqual(before);
    expect(rolling).toBe(true);
    expect(run.issues).toEqual([]);
    expect([normal.area, normal.onTime]).toEqual([64000, 21]);
    expect([run.area, run.onTime]).toEqual([66000, 22]);
    expect([sameBooking.area, sameBooking.onTime]).toEqual([64000, 21]);
    const rows = reviewOrders(plan, run, normal);
    expect(rows.filter((r) => r.status === "On time")).toHaveLength(run.onTime);
    expect(
      rows
        .flatMap((r) => r.entries)
        .filter((e) => e.area)
        .map((e) => [e.lot.id, e.area, e.lot.end]),
    ).toEqual([["A17-1", 2000, WEEK - 25]]);
    expect(
      rows
        .filter((r) => r.prior !== "On time" && r.status === "On time")
        .map((r) => r.order.id),
    ).toEqual(["A22"]);
    expect(rows.find((r) => r.order.id === "A17")?.status).toBe("Open");
    const first = run.lots.find((l) => l.id === "A17-1")!;
    const trace = timingSteps(first, run, "A17-1-T2.2-S");
    expect(trace.rows.filter((row) => row.item).map((row) => row.item)).toEqual(
      ["A17-1-T2.2-S", "A17-1-T2.2", "A17-1-U2", "A17-1-O2"],
    );
    expect(
      trace.rows
        .find((row) => row.title === "Tape line")
        ?.events.some((e) => e.assetId === "T1" && e.kind === "work"),
    ).toBe(true);
    expect(
      trace.rows
        .flatMap((row) => row.events)
        .some((e) => e.itemId === "A17-1-T1"),
    ).toBe(false);
  });
  it("keeps planned mixer starts distinct from resource queues, including dates past cutoff", () => {
    const { site, plan, options } = baselineV7Study();
    for (const at of [180, WEEK + 60]) {
      const first = {
        ...plan.orders[0],
        batches: 1,
        bookings: [{ batch: 1, assetId: "M2", step: "mix", at }],
      };
      const run = simulateWeek(site, { ...plan, orders: [first] }, options);
      const [lot] = run.lots;
      expect(lot.start).toBe(at < WEEK ? at : undefined);
      const { rows } = timingSteps(lot, run);
      const mixer = rows.find((row) => row.title === "Mixer")!;
      const wait = mixer.events.find((e) => e.plannedAt !== undefined)!;
      expect(wait).toMatchObject({
        kind: "wait",
        start: 0,
        end: Math.min(at, WEEK),
        plannedAt: at,
        assetId: "M2",
      });
      expect(precedingUse(wait, run.events, site)).toBeUndefined();
      expect(
        rows.flatMap((r) => r.events).filter((e) => e.plannedAt !== undefined),
      ).toEqual([wait]);
    }
  });
  it("separates expiry during a postponed tape run from the completed mix", () => {
    const { site, plan, options } = baselineV7Study();
    const first = {
      ...plan.orders[0],
      batches: 1,
      bookings: [{ batch: 1, assetId: "T2", step: "T1", at: WEEK + 60 }],
    };
    const run = simulateWeek(site, { ...plan, orders: [first] }, options);
    const [lot] = run.lots;
    expect(lot.status).toBe("expired");
    const { rows } = timingSteps(lot, run);
    expect(rows[0]).toMatchObject({
      title: "Outtime",
      at: lot.end,
      note: lot.reason,
    });
    expect(
      rows
        .find((r) => r.title === "Mixer")!
        .events.some((e) => e.kind === "loss"),
    ).toBe(false);
    expect(
      rows
        .find((r) => r.item === lot.id + "-T1")
        ?.events.find((e) => e.plannedAt !== undefined)?.end,
    ).toBe(lot.end);
  });
  it("keeps stand-alone deliveries when removing modeled checks", () => {
    const { site, plan, options } = example();
    plan.orders.push({
      id: "D01",
      routeId: "",
      priority: 1,
      batches: 1,
      release: 1,
      due: WEEK,
      process: { ...plan.orders[0].process!, stage: "delivery" },
    });
    const controls = standardChecks(site, plan, options)!;
    for (const control of [controls.normal, controls.sameBooking])
      expect(
        control.lots.find((l) => l.id === "D01-1")?.process?.released,
      ).toBe(true);
  });
  it("accounts for every person-minute of a modeled receipt and separates weekend closures from mixing", () => {
    const { site, run } = example();
    const rolesByTime = (Object.keys(roles) as ShiftRole[]).map((role) => {
      const minutes = shiftLog(site, run, 0, role)
        .rows.filter(
          ({ event }) =>
            event.lotId === "A01-1" && event.processStage === "receiving",
        )
        .reduce(
          (n, { event, start, end }) =>
            n + (end - start) * (event.crew?.length ?? 0),
          0,
        );
      return { role, minutes };
    });
    const lot = run.lots.find((l) => l.id === "A01-1")!;
    expect(rolesByTime.reduce((n, r) => n + r.minutes, 0)).toBe(
      lot.process!.result.personMinutes,
    );
    expect(rolesByTime.filter((r) => r.minutes).map((r) => r.role)).toEqual(
      expect.arrayContaining(["warehouse", "lab", "quality"]),
    );
    const late = timingSteps(
      run.lots.find((l) => l.id === "A25-1")!,
      run,
    ).rows;
    for (const [title, service] of [
      ["Shipping route", "logistics"],
      ["Resin inspection", "lab"],
    ])
      expect(
        late
          .find((s) => s.title === title)
          ?.events.some((e) => e.kind === "closed" && e.service === service),
      ).toBe(true);
    expect(
      late.find((s) => s.title === "Mixer")!.events.some((e) => e.service),
    ).toBe(false);
    const open = run.lots.find((l) => l.id === "A17-2")!;
    expect(
      timingSteps(open, run).rows.some(
        (s) => s.title === "Unfinished operation",
      ),
    ).toBe(true);
  });
  it("links only the matching resource handoff, never activities that simply end at the same time", () => {
    const { site } = baselineV7Study();
    const wait: WeekEvent = {
      lotId: "A",
      assetId: "lab",
      start: 0,
      end: 20,
      kind: "wait",
      label: "Test station busy",
      service: "lab",
    };
    const test: WeekEvent = {
      ...wait,
      start: 20,
      end: 40,
      kind: "lab",
      label: "Test",
      resource: "Lab lab 2",
    };
    const prior = { ...test, start: 0, end: 20, lotId: "B" };
    const other = { ...prior, resource: "Lab lab 1", lotId: "C" };
    expect(precedingUse(wait, [other, wait, test], site)).toBeUndefined();
    expect(precedingUse(wait, [other, wait, test, prior], site)).toBe(prior);
    expect(
      precedingUse(
        {
          ...wait,
          service: undefined,
          label: "Qualification M1 · assigned to Prepare",
        },
        [other, wait, test, prior],
        site,
      ),
    ).toBeUndefined();
    expect(
      precedingUse(
        { ...wait, kind: "staff" },
        [other, wait, test, prior],
        site,
      ),
    ).toBeUndefined();
  });
  it("clips work to each shift, detects actual crew conflicts and separates unnamed lab resources", () => {
    const { site, plan, options } = baselineV7Study();
    const run = simulateWeek(site, plan, options);
    const e: WeekEvent = {
      lotId: "A",
      assetId: "M1",
      start: 475,
      end: 485,
      kind: "work",
      label: "Mix",
      crew: ["P1", "P2"],
    };
    run.events = [
      e,
      { ...e, lotId: "B", assetId: "M2", crew: ["P1"], start: 485, end: 486 },
      { ...e, lotId: "C", assetId: "lab", crew: undefined, kind: "lab" },
    ];
    expect(shiftLog(site, run, 0, "mixer").minutes).toBe(10);
    expect(shiftLog(site, run, 1, "mixer").minutes).toBe(11);
    expect(shiftLog(site, run, 1, "mixer", "P2").minutes).toBe(5);
    expect(shiftLog(site, run, 1, "mixer").parallel).toHaveLength(0);
    run.events[1].start = 484;
    expect(shiftLog(site, run, 1, "mixer").parallel).toHaveLength(2);
    expect(shiftLog(site, run, 1, "mixer", "P2").parallel).toHaveLength(0);
    expect(shiftLog(site, run, 1, "lab").minutes).toBe(0);
    expect(shiftAt(WEEK)).toBe(20);
  });
});
