import { describe, it, expect } from "vitest";
import { type ProcessGraph, simulateProcess } from "./process-v7";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess } from "./process-v7-runtime";
import { weekExample } from "./week-routes";
import { standardWeek } from "./week-defaults";
import { WEEK, type WeekPlan } from "./week-model";
import { simulateWeek } from "./week-engine";
import { emptySite } from "./example";

function booking(): ProcessGraph {
  return {
    groups: [],
    resources: [
      { id: "bayNorth", name: "North", capacity: 1 },
      { id: "bayEast", name: "East", capacity: 1 },
      { id: "fork", name: "Forklift", capacity: 1 },
    ],
    blocks: [
      {
        id: "call",
        name: "Call",
        kind: "activity",
        minutes: 3,
        people: 1,
        owner: "Quality",
        assetId: "bayNorth",
        holdUntil: "unload",
      },
      {
        id: "unload",
        name: "Unload",
        kind: "activity",
        minutes: 10,
        people: 1,
        owner: "Warehouse",
        assetId: "fork",
      },
      {
        id: "notify",
        name: "Notify",
        kind: "message",
        signal: "complete",
        minutes: 2,
      },
    ],
    edges: [
      { from: "call", to: "unload", minutes: 2 },
      { from: "unload", to: "notify" },
    ],
  };
}

describe("Resource retention on the process clock", () => {
  it("returns crew at the end of the request, keeps the asset through handover and staffing waits, then releases it before notification", () => {
    const graph = booking();
    graph.blocks.push(
      {
        id: "busy",
        name: "Prior job",
        kind: "activity",
        owner: "Warehouse",
        people: 2,
        minutes: 12,
      },
      {
        id: "other",
        name: "Other review",
        kind: "activity",
        minutes: 3,
        owner: "Quality",
        people: 1,
      },
      {
        id: "next",
        name: "Next customer",
        kind: "activity",
        minutes: 4,
        assetId: "bayNorth",
      },
    );
    const run = simulateProcess(emptySite(), graph);
    expect(run.issues).toEqual([]);
    expect(run.steps[4]).toMatchObject({ start: 3, end: 6 });
    expect(run.steps[0]).toMatchObject({
      start: 0,
      end: 3,
      resourceId: "bayNorth",
    });
    expect(run.steps[1]).toMatchObject({
      ready: 5,
      start: 12,
      end: 22,
      resourceId: "fork",
    });
    expect(run.steps[5]).toMatchObject({
      start: 22,
      end: 26,
      blockedBy: ["unload"],
    });
    expect(run.steps[5].reason).toContain("reserved through Unload");
    expect(run.criticalPath).toContain("unload");
    expect(run.ownerMinutes).toMatchObject({ Warehouse: 34, Quality: 6 });
    expect(run.events.filter((e) => e.releases)).toEqual([
      expect.objectContaining({
        blockId: "unload",
        state: "done",
        at: 22,
        releases: [{ blockId: "call", resourceId: "bayNorth" }],
      }),
    ]);
  });
  it("passes over an idle machine without qualified staff, without locking it or double-counting operators", () => {
    const graph = booking();
    const site = weekExample();
    site.people = [
      { id: "morning", name: "Operator", shift: "Früh", skills: ["M2"] },
    ];
    graph.blocks[0] = {
      ...graph.blocks[0],
      assetId: "M1",
      owner: undefined,
      alternatives: ["M2"],
    };
    graph.blocks.push({
      id: "test",
      kind: "activity",
      name: "Unstaffed calibration",
      minutes: 5,
      assetId: "M1",
    });
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(run.steps[0]).toMatchObject({
      start: 0,
      resourceId: "M2",
      crew: ["morning"],
    });
    expect(run.steps[3]).toMatchObject({
      start: 0,
      resourceId: "M1",
      crew: [],
    });
    expect(run.ownerMinutes).toEqual({ Production: 3, Warehouse: 10 });
  });
  it("releases on an unreachable signal at the end of a trial, retaining no active crew", () => {
    const graph = booking();
    graph.blocks[1] = {
      id: "unload",
      kind: "wait",
      name: "Permit",
      signal: "permit",
    };
    const run = simulateProcess(emptySite(), graph);
    expect(run.complete).toBe(false);
    expect(run.steps[1].reason).toContain("Waiting for permit");
    expect(run.events.filter((e) => e.releases)).toEqual([
      expect.objectContaining({
        state: "blocked",
        at: 5,
        blockId: "unload",
        releases: [{ blockId: "call", resourceId: "bayNorth" }],
      }),
    ]);
  });
  it("chooses the first eligible free slot and returns only the cancelled visit’s slot", () => {
    const graph = booking();
    graph.blocks[0].alternatives = ["bayEast"];
    graph.blocks[0].people = 0;
    graph.blocks[1].assetId = undefined;
    graph.blocks[1].people = 0;
    const before = structuredClone(graph);
    const site = emptySite();
    const pool = processResources(site, graph, {});
    const start = () => createScheduledProcess(site, graph, {}, pool);
    const a = start(),
      b = start(),
      c = start();
    expect(a.advance(0)).toBe(3);
    expect(b.advance(0)).toBe(3);
    expect(c.advance(0)).toBe(Infinity);
    expect(c.result.steps[0].reason).toMatch(/North.*East/);
    expect([a, b].map((job) => job.result.steps[0].resourceId)).toEqual([
      "bayNorth",
      "bayEast",
    ]);
    a.advance(8);
    b.advance(8);
    b.snapshot(8);
    b.snapshot(8);
    expect(c.advance(8)).toBe(Infinity);
    b.stop(8);
    b.stop(8);
    expect(b.result.events.filter((e) => e.releases)).toEqual([
      expect.objectContaining({
        blockId: "unload",
        at: 8,
        state: "blocked",
        releases: [{ blockId: "call", resourceId: "bayEast" }],
      }),
    ]);
    expect(c.advance(8)).toBe(11);
    expect(c.result.steps[0].resourceId).toBe("bayEast");
    const d = start();
    expect(d.advance(8)).toBe(Infinity);
    a.advance(15);
    expect(d.advance(15)).toBe(18);
    expect(d.result.steps[0].resourceId).toBe("bayNorth");
    expect(graph).toEqual(before);
  });
  it("releases a skipped target and does not claim an asset on the unchosen branch", () => {
    const graph = booking();
    graph.blocks.push(
      {
        id: "decision",
        name: "Accepted?",
        kind: "decision",
        condition: "suspect",
      },
      {
        id: "reject",
        name: "Reject",
        kind: "message",
        signal: "reject",
        minutes: 4,
      },
      {
        id: "next",
        name: "Next call",
        kind: "activity",
        minutes: 2,
        assetId: "bayNorth",
      },
    );
    graph.edges = [
      { from: "call", to: "decision" },
      { from: "decision", to: "unload", when: "yes" },
      { from: "decision", to: "reject", when: "no" },
      { from: "unload", to: "notify" },
    ];
    const run = simulateProcess(emptySite(), graph);
    expect(run.issues).toEqual([]);
    expect(run.steps[1].state).toBe("skipped");
    expect(run.events.filter((e) => e.releases)).toEqual([
      expect.objectContaining({
        blockId: "unload",
        state: "skipped",
        at: 3,
        releases: [{ blockId: "call", resourceId: "bayNorth" }],
      }),
    ]);
    expect(run.steps.at(-1)).toMatchObject({
      start: 3,
      resourceId: "bayNorth",
    });
  });
  it("does not reserve a third copy when multiple holds end on the same step, even after cancellation", () => {
    const graph = booking();
    graph.blocks.push({
      id: "bay",
      name: "Bay",
      kind: "activity",
      assetId: "bayEast",
      minutes: 2,
      holdUntil: "unload",
    });
    graph.edges.push({ from: "bay", to: "unload" });
    const site = emptySite();
    const pool = processResources(site, graph, {});
    const start = () => createScheduledProcess(site, graph, {}, pool);
    const a = start();
    a.advance(1);
    a.stop(1);
    expect(a.result.events.flatMap((e) => e.releases ?? [])).toHaveLength(2);
    const b = start(),
      c = start();
    b.advance(1);
    c.advance(1);
    expect(c.result.steps.filter((s) => s.state === "waiting")).toHaveLength(2);
    b.advance(15);
    expect(b.result.events.flatMap((e) => e.releases ?? [])).toEqual([
      { blockId: "call", resourceId: "bayNorth" },
      { blockId: "bay", resourceId: "bayEast" },
    ]);
    c.advance(15);
    expect(c.result.steps.filter((s) => s.state === "active")).toHaveLength(2);
  });
});

function plan(graph: ProcessGraph, arrivals: number[]) {
  const site = weekExample();
  site.workflows = [{ id: "receive", name: "Receiving", graph }];
  const orders: WeekPlan["orders"] = arrivals.map((release, i) => ({
    id: "Order" + i,
    routeId: "",
    batches: 1,
    priority: 1,
    release,
    due: WEEK,
    process: {
      stage: "delivery",
      modelId: "receive",
      releaseId: "notify",
      seed: 1,
    },
  }));
  const options = standardWeek();
  return {
    site,
    options,
    run: () =>
      simulateWeek(site, { campaign: 1, orders, commitments: [] }, options),
  };
}

describe("Calendar integration for retained resources", () => {
  it("prefers an asset released at this minute by a later calendar job", () => {
    const slow = booking();
    slow.blocks[0].alternatives = ["bayEast"];
    slow.blocks.unshift({
      id: "check",
      name: "Check",
      kind: "activity",
      minutes: 16,
    });
    slow.edges.unshift({ from: "check", to: "call" });
    const site = weekExample();
    site.workflows = [
      { id: "one", name: "Check first", graph: slow },
      { id: "two", name: "Direct", graph: booking() },
    ];
    const orders: WeekPlan["orders"] = ["one", "two"].map((id, i) => ({
      id,
      routeId: "",
      batches: 1,
      priority: 1,
      release: i,
      due: WEEK,
      process: { stage: "delivery", modelId: id, releaseId: "notify", seed: 1 },
    }));
    const week = simulateWeek(
      site,
      { campaign: 1, orders, commitments: [] },
      standardWeek(),
    );
    expect(week.issues).toEqual([]);
    expect(week.lots[1].process?.result.steps[1]).toMatchObject({ end: 15 });
    expect(week.lots[0].process?.result.steps[1]).toMatchObject({
      resourceId: "bayNorth",
      start: 16,
    });
  });
  it("holds the same capacity over a shift change and logs no extra crew", () => {
    const graph = booking();
    const { run } = plan(graph, [474, 479]);
    const week = run();
    expect(week.issues).toEqual([]);
    const [first, second] = week.lots;
    expect(first.process?.released).toBe(true);
    expect(first.process?.result.personMinutes).toBe(13);
    expect(second.process?.result.steps[0]).toMatchObject({
      start: 10,
      end: 13,
      wait: 10,
    });
    const held = week.events.filter(
      (e) => e.lotId === first.id && e.label === "Reserved · Call",
    );
    expect(held).toMatchObject([
      { assetId: "bayNorth", start: 477, end: 489, crew: [] },
    ]);
    expect(first.end).toBe(491);
  });
  it("skips a stopped preferred machine, retains the replacement and unblocks other orders at release", () => {
    const graph = booking();
    graph.blocks[0] = {
      ...graph.blocks[0],
      assetId: "M1",
      owner: "Production",
      people: 0,
      alternatives: ["M2"],
    };
    const { options, run } = plan(graph, [0, 3]);
    Object.assign(options, {
      outageAsset: "M1",
      outageStart: 0,
      outageMinutes: 23,
    });
    const week = run();
    expect(week.issues).toEqual([]);
    expect(week.lots[0].process?.result.steps[0]).toMatchObject({
      resourceId: "M2",
      start: 0,
    });
    expect(week.lots[1].process?.result.steps[0]).toMatchObject({
      resourceId: "M2",
      start: 12,
    });
    expect(
      week.events.some(
        (e) =>
          e.label === "Reserved · Call" &&
          e.assetId === "M2" &&
          e.resource === "M2",
      ),
    ).toBe(true);
  });
  it("pauses unloading on an outage of its reserved machine, keeping the lock and excluding downtime from labor", () => {
    const graph = booking();
    graph.blocks[0] = {
      ...graph.blocks[0],
      assetId: "M1",
      owner: "Production",
      people: 0,
    };
    const { options, run } = plan(graph, [0, 3]);
    Object.assign(options, {
      outageAsset: "M1",
      outageStart: 8,
      outageMinutes: 5,
    });
    const week = run();
    expect(week.issues).toEqual([]);
    expect(week.lots[0].process?.result.steps[1]).toMatchObject({
      start: 5,
      end: 20,
      wait: 5,
    });
    expect(week.lots[0].process?.result.personMinutes).toBe(10);
    expect(week.lots[1].process?.result.steps[0]).toMatchObject({ start: 17 });
  });
});
