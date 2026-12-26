import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import type { ProcessGraph } from "./process-v7";
import { defaultShiftPolicy } from "./shift-policy";
import { defaultSupport } from "./support";
import { machineCapacity } from "./week-capacity";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekPlan, type WeekResult } from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";

function fixture(duration = 20) {
  const site = weekExample();
  site.shiftPolicy = { ...defaultShiftPolicy(), enabled: true, mode: "fixed" };
  site.people = [
    { id: "p1", name: "One", shift: "Früh", skills: ["M1", "M2"] },
  ];
  const graph: ProcessGraph = {
    groups: [],
    blocks: [
      {
        id: "inspect",
        name: "Check",
        kind: "activity",
        minutes: duration,
        people: 1,
        assetId: "M1",
      },
    ],
    edges: [],
  };
  site.workflows = [{ id: "inspection", name: "Check", graph }];
  const plan: WeekPlan = {
    orders: [
      {
        id: "D",
        routeId: "",
        batches: 1,
        priority: 1,
        release: 170,
        due: WEEK,
        process: {
          stage: "delivery",
          modelId: "inspection",
          releaseId: "inspect",
        },
      },
    ],
    campaign: 1,
  };
  const options = standardWeek();
  const run = () => simulateWeek(site, plan, options);
  return { site, graph, plan, order: plan.orders[0], options, run };
}

// Compare recorded intervals, including work booked into future rework shifts.
function checkClock(run: WeekResult) {
  expect(run.issues).toEqual([]);
  expect(run.shifts!.taken).toBe(run.shifts!.required);
  const uses = [
    ...run.events.flatMap((e) =>
      (e.crew ?? []).map((personId) => ({
        personId,
        start: e.start,
        end: e.end,
      })),
    ),
    ...run.shifts!.events,
  ]
    .filter((e) => e.end > e.start)
    .sort((a, b) => a.start - b.start);
  const until = new Map<string, number>();
  for (const e of uses) {
    expect(e.start, e.personId).toBeGreaterThanOrEqual(
      until.get(e.personId) ?? 0,
    );
    until.set(e.personId, e.end);
  }
}

describe("Shared shift clock", () => {
  it("stops a modelled check at a fixed break without billing the idle time", () => {
    const { site, run } = fixture();
    const result = run();
    checkClock(result);
    expect(result.lots[0].end).toBe(220);
    expect(result.lots[0].process!.result.personMinutes).toBe(20);
    expect(result.events.filter((e) => e.kind === "staff")).toMatchObject([
      { start: 180, end: 210, crew: [] },
    ]);
    site.shiftPolicy!.enabled = false;
    expect(run().lots[0].end).toBe(190);
  });

  it("requires a qualified handover, respects relief disabled and avoids a handover at completion", () => {
    const { site, graph, run } = fixture();
    site.shiftPolicy!.mode = "staggered";
    site.people.push({ id: "p2", name: "Two", shift: "Früh", skills: ["M2"] });
    expect(run().lots[0].end).toBe(220);
    site.people[1].skills.push("M1");
    const result = run();
    checkClock(result);
    expect(result.lots[0].end).toBe(195);
    expect(result.shifts).toMatchObject({ reliefs: 1, handoverMinutes: 5 });
    expect(result.events.filter((e) => e.kind === "work")).toMatchObject([
      { start: 170, end: 180, crew: ["p1"] },
      { start: 185, end: 195, crew: ["p2"] },
    ]);
    site.shiftPolicy!.relief = false;
    expect(run().lots[0].end).toBe(220);
    site.shiftPolicy!.relief = true;
    graph.blocks[0].minutes = 10;
    expect(run().shifts!.reliefs).toBe(0);
  });

  it("replaces only the operator on break in a two-person crew", () => {
    const { site, graph, run } = fixture();
    site.shiftPolicy!.mode = "staggered";
    graph.blocks[0].people = 2;
    for (const id of ["p2", "p3"])
      site.people.push({ ...site.people[0], id, name: id });
    const result = run();
    checkClock(result);
    expect(result.shifts).toMatchObject({ reliefs: 1, handoverMinutes: 5 });
    expect(result.events.filter((e) => e.kind === "work")).toMatchObject([
      { start: 170, end: 180, crew: ["p1", "p2"] },
      { start: 185, end: 195, crew: ["p2", "p3"] },
    ]);
    expect(result.lots[0].process!.result.personMinutes).toBe(40);
  });

  it("charges the incoming shift for a handover even if in-shift relief is disabled", () => {
    const { site, order, run } = fixture();
    order.release = 470;
    site.shiftPolicy!.relief = false;
    site.people.push({ id: "p2", name: "Two", shift: "Spät", skills: ["M1"] });
    const result = run();
    checkClock(result);
    expect(result.lots[0].end).toBe(495);
    expect(result.lots[0].process!.result.personMinutes).toBe(20);
    expect(
      result.shifts!.events.find((e) => e.kind === "handover"),
    ).toMatchObject({
      start: 480,
      end: 485,
      personId: "p2",
      from: "p1",
      station: "M1",
    });
  });

  it("takes an adaptive break as soon as the block finishes and enforces the latest start", () => {
    const { site, graph, run } = fixture();
    site.shiftPolicy!.mode = "adaptive";
    const result = run();
    checkClock(result);
    expect(result.lots[0].end).toBe(190);
    expect(result.shifts!.events[0]).toMatchObject({
      kind: "regular",
      start: 190,
      end: 220,
    });
    graph.blocks[0].minutes = 110;
    const delayed = run();
    checkClock(delayed);
    expect(delayed.shifts!.events[0]).toMatchObject({
      kind: "regular",
      start: 270,
      end: 300,
    });
    expect(delayed.lots[0].end).toBe(310);
  });

  it("charges a walk before the next process block and never hides it inside work", () => {
    const { graph, order, run } = fixture(10);
    order.release = 0;
    graph.blocks.push({
      ...graph.blocks[0],
      id: "finish",
      assetId: "M2",
      name: "Check M2",
    });
    graph.edges.push({ from: "inspect", to: "finish" });
    order.process!.releaseId = "finish";
    const result = run();
    checkClock(result);
    expect(result.lots[0].end).toBe(23);
    expect(result.lots[0].process!.result.personMinutes).toBe(20);
    expect(result.shifts!.events.find((e) => e.kind === "walk")).toMatchObject({
      personId: "p1",
      from: "M1",
      station: "M2",
      start: 10,
      end: 13,
    });

    // A staffed transport already ends at the next station.
    graph.blocks[0] = {
      id: "inspect",
      name: "Carry",
      kind: "transport",
      from: "M1",
      to: "M2",
      minutes: 10,
      people: 1,
    };
    const carried = run();
    checkClock(carried);
    expect(carried.lots[0].end).toBe(20);
    expect(carried.shifts!.walkMinutes).toBe(0);
  });

  it("keeps a continuous mixer crew exclusive and releases it in automatic mode", () => {
    const { site, options, plan, order, run } = fixture(10);
    options.sampleStaff = true;
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.mixer.id === "M2",
    )!;
    route.upper.mixer.crew = 1;
    route.upper.mixRecipe.phases = [
      { name: "Run", minutes: 60, attendance: "continuous" },
    ];
    plan.orders.push({
      id: "R",
      routeId: route.id,
      release: 0,
      priority: 1,
      batches: 1,
      due: WEEK,
    });
    const mixer = (result: WeekResult) =>
      result.events.find((e) => e.assetId === "M2" && e.kind === "work")!;
    order.release = 5;
    const held = run();
    checkClock(held);
    expect(mixer(held)).toMatchObject({ start: 0, end: 60, crew: ["p1"] });
    expect(
      held.events.find((e) => e.blockId === "inspect" && e.kind === "work"),
    ).toMatchObject({
      start: 63,
      end: 73,
      crew: ["p1"],
    });
    route.upper.mixRecipe.phases[0].attendance = "automatic";
    const automatic = run();
    checkClock(automatic);
    expect(mixer(automatic)).toMatchObject({ start: 0, end: 60, crew: [] });
    expect(
      automatic.events.find(
        (e) => e.blockId === "inspect" && e.kind === "work",
      ),
    ).toMatchObject({
      start: 5,
      end: 15,
      crew: ["p1"],
    });
    plan.orders[1].release = 170;
    const crossing = run();
    checkClock(crossing);
    expect(mixer(crossing)).toMatchObject({ start: 170, end: 230, crew: [] });
    expect(
      machineCapacity(site, options, crossing, [], 170, 230).find(
        (r) => r.asset.id === "M2",
      )!.available,
    ).toBe(60);
  });

  it("subtracts overlapping breaks and outages once and preserves capacity with a spare", () => {
    const { site, options, run } = fixture();
    site.assets.find((a) => a.id === "M1")!.crew = 1;
    const available = () =>
      machineCapacity(site, options, run(), [], 170, 220).find(
        (r) => r.asset.id === "M1",
      )!.available;
    expect(available()).toBe(20);
    options.outageAsset = "M1";
    options.outageStart = 190;
    options.outageMinutes = 30;
    expect(available()).toBe(10);
    options.crewBonus = 1;
    site.shiftPolicy!.mode = "staggered";
    expect(available()).toBe(15);
    site.shiftPolicy!.handoverMinutes = 0;
    expect(available()).toBe(20);
  });

  it("fits each indivisible stock job between the actual crew breaks and flags unworkable jobs", () => {
    const site = campusSite();
    site.support = defaultSupport();
    const settings = site.support.rework;
    settings.frozen = 0;
    const options = { ...standardWeek(), production24: true };
    const run = () => simulateWeek(site, { orders: [], campaign: 1 }, options);
    site.shiftPolicy = {
      ...defaultShiftPolicy(),
      enabled: true,
      mode: "fixed",
    };
    const fixed = run();
    checkClock(fixed);
    expect(fixed.support!.reworkCompleted).toBeGreaterThan(0);
    const capacity = machineCapacity(site, options, fixed, [], 0, WEEK).find(
      (r) => r.asset.id === "U2",
    )!;
    expect(capacity.available).toBe(fixed.support!.reworkShifts * 435);
    expect(fixed.support!.reworkPersonHours).toBe(
      (fixed.support!.reworkShifts * 435 * 2) / 60,
    );
    for (const mode of ["staggered", "random", "adaptive"] as const) {
      site.shiftPolicy.mode = mode;
      checkClock(run());
    }
    settings.processing = 330;
    const impossible = run();
    expect(impossible.support!.reworkCompleted).toBe(0);
    expect(
      impossible.shifts!.events.some(
        (e) => e.kind === "conflict" && e.station === "U2",
      ),
    ).toBe(true);
  });
});
