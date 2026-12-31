import { addTruckArrivals } from "./arrival-module";
import { describe, expect, it, vi } from "vitest";
import { emptySite } from "./example";
import { processOutlook } from "./process-outlook";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { insertShared } from "./shared-process";

const site = emptySite();

function twoVisits(): ProcessGraph {
  const part = {
    id: "check",
    name: "Check in",
    graph: {
      groups: [],
      resources: [{ id: "dock", name: "Dock", capacity: 1 }],
      blocks: [
        {
          id: "assign",
          kind: "activity" as const,
          name: "Use dock",
          assetId: "dock",
          minutes: 5,
          maxMinutes: 15,
        },
      ],
      edges: [],
    },
  };
  let graph: ProcessGraph = { groups: [], blocks: [], edges: [] };
  for (let i = 0; i < 2; i++) {
    const next = insertShared(graph, part);
    if (typeof next === "string") throw Error(next);
    graph = next.graph;
  }
  return graph;
}

describe("Process trial schedule outlook", () => {
  it("uses elapsed work to push back a competing use, then catches up on completion", () => {
    const graph = twoVisits();
    const before = structuredClone(graph);
    // Give the trial two known draws without exposing them to the projection.
    const actual = simulateProcess(site, {
      ...graph,
      blocks: graph.blocks.map((b, i) => ({
        ...b,
        minutes: i ? 5 : 14,
        maxMinutes: undefined,
      })),
    });
    expect(actual.complete).toBe(true);
    const observeDraw = vi.fn();
    const forecast = (m: number) =>
      processOutlook(site, graph, { observeDraw }, actual, m);
    const started = forecast(0);
    expect(started.rows.map((r) => r.group)).toEqual([
      "Check in #1",
      "Check in #2",
    ]);
    expect(started).toMatchObject({ planEnd: 20, forecastEnd: 20 });
    const late = forecast(11);
    expect(late.rows[0].actual).toEqual({ start: 0 });
    expect(late.rows[0].forecast).toEqual({ start: 0, end: 14 });
    expect(late.rows[1]).toMatchObject({
      plan: { start: 10, end: 20 },
      forecast: { start: 14, end: 24 },
      delta: 4,
    });
    expect(late.rows[1].actual).toEqual({});
    expect(forecast(14).rows[1].actual).toEqual({ start: 14 });
    const finished = forecast(19);
    expect(finished).toMatchObject({ planEnd: 20, forecastEnd: 19 });
    expect(finished.rows[1]).toMatchObject({
      delta: -1,
      actual: { start: 14, end: 19 },
    });
    expect(graph).toEqual(before);
    expect(observeDraw).not.toHaveBeenCalled();
  });

  it("cannot see future times, forced decisions or skipped paths", () => {
    const graph: ProcessGraph = {
      groups: [],
      blocks: [
        {
          id: "check",
          kind: "activity",
          name: "Documents",
          minutes: 8,
          maxMinutes: 14,
          outcomes: [
            { id: "ok", name: "Ready", probability: 90 },
            { id: "bad", name: "Missing", probability: 10 },
          ],
        },
        { id: "decide", kind: "decision", name: "Check" },
        { id: "dock", kind: "activity", name: "Assign", minutes: 5 },
        { id: "hold", kind: "activity", name: "Clarify", minutes: 20 },
      ],
      edges: [
        { from: "check", to: "decide", kind: "information", minutes: 2 },
        { from: "decide", to: "dock", when: "ok" },
        { from: "decide", to: "hold", when: "bad" },
      ],
    };
    const options = { seed: 11, forcedOutcomes: { check: "bad" } };
    const actual = simulateProcess(site, graph, options);
    const good = { seed: 17, forcedOutcomes: { check: "ok" } };
    const alternative = simulateProcess(site, graph, good);
    expect(actual.issues).toEqual([]);
    const before = processOutlook(site, graph, options, actual, 7);
    expect(before).toEqual(processOutlook(site, graph, good, alternative, 7));
    expect(before.rows[2].forecast).toEqual({ start: 13, end: 18 });
    expect(before.rows[2].actual).toEqual({});
    const at = actual.steps[0].end!;
    const known = processOutlook(site, graph, options, actual, at);
    expect(known.rows[0].actual).toMatchObject({ outcome: "bad" });
    expect(known.rows[2].forecast).toEqual({ skipped: true });
    expect(known.rows[2].actual).toEqual({});
    expect(known.forecastEnd).toBe(at + 22);
    expect(
      processOutlook(site, graph, options, actual, at + 2).rows[2].actual,
    ).toEqual({ skipped: true });
  });

  it("keeps a blocked resource from looking like a completed schedule", () => {
    const graph: ProcessGraph = {
      groups: [],
      blocks: [{ id: "start", kind: "wait", name: "Wait", signal: "permit" }],
      edges: [],
    };
    const actual = simulateProcess(site, graph);
    const projection = processOutlook(site, graph, {}, actual, 0);
    expect(projection.forecastEnd).toBeUndefined();
    expect(projection.notice).toMatch(/dependencies/);
    expect(projection.rows[0].forecast).toEqual({});
  });

  it("does not read a live callback or treat the last retry as a first visit", () => {
    const graph = twoVisits();
    const actual = simulateProcess(site, graph);
    const facts = vi.fn();
    expect(processOutlook(site, graph, { facts }, actual, 3).notice).toMatch(
      /readings/,
    );
    expect(facts).not.toHaveBeenCalled();
    graph.edges.push({
      from: graph.blocks[1].id,
      to: graph.blocks[0].id,
      retryLimit: 1,
    });
    expect(processOutlook(site, graph, {}, actual, 3).notice).toMatch(
      /retries/,
    );
  });
});

describe("Truck arrivals in the rolling forecast", () => {
  it.each(["valid", "missing", "denied"])(
    "replays each minute for %s documents",
    { timeout: 20000 },
    (result) => {
      const example = addTruckArrivals(site, {
        blocks: [],
        edges: [],
        groups: [],
      });
      if (typeof example === "string") throw Error(example);
      const { graph, site: plant } = example;
      const [first, second] = graph.groups.filter((g) => g.shared);
      const block = (group: typeof first, key: string) =>
        group.shared!.members.find((m) => m.key === key)!.id;
      const papers = block(first, "papers");
      const options = { seed: 246, forcedOutcomes: { [papers]: result } };
      const actual = simulateProcess(plant, graph, options);
      expect(actual.issues).toEqual([]);
      const paperFinish = actual.steps.find((s) => s.blockId === papers)!.end!;
      const original = processOutlook(
        plant,
        graph,
        {},
        simulateProcess(plant, graph),
        0,
      );
      for (let minute = 0; minute <= actual.duration; minute++) {
        const outlook = processOutlook(plant, graph, options, actual, minute);
        expect(outlook.notice).toBeUndefined();
        expect(outlook.planEnd).toBe(original.planEnd);
        expect(outlook.rows.map((r) => r.plan)).toEqual(
          original.rows.map((r) => r.plan),
        );
        for (const row of outlook.rows) {
          expect(row.actual.start ?? 0).toBeLessThanOrEqual(minute);
          expect(row.actual.end ?? 0).toBeLessThanOrEqual(minute);
          if (row.actual.start !== undefined)
            expect(row.forecast.start).toBe(row.actual.start);
          if (row.actual.end !== undefined)
            expect(row.forecast.end).toBe(row.actual.end);
        }
        const dock = outlook.rows.find((r) => r.id === block(first, "dock"))!;
        const other = outlook.rows.find((r) => r.id === block(second, "dock"))!;
        if (minute < paperFinish) {
          expect(outlook).toEqual(
            processOutlook(
              plant,
              graph,
              {},
              simulateProcess(plant, graph),
              minute,
            ),
          );
        } else if (result === "denied") {
          expect(dock.forecast.skipped).toBe(true);
          expect(other.forecast.start).toBeLessThan(other.plan.start!);
        } else {
          expect(dock.forecast.start).toBeGreaterThanOrEqual(
            paperFinish + (result === "missing" ? 12 : 0),
          );
        }
        if (minute === actual.duration)
          expect(outlook.forecastEnd).toBe(actual.duration);
      }
    },
  );

  it("uses a supplied reading only once the step has run", () => {
    const graph: ProcessGraph = {
      groups: [],
      blocks: [
        { id: "arrival", kind: "activity", minutes: 7, name: "Arrival" },
        {
          id: "read",
          kind: "activity",
          name: "Inspection needed",
          read: "inspectionDue",
        },
        {
          id: "assess",
          kind: "decision",
          name: "Inspect?",
          predicate: { operator: "eq", value: 1 },
        },
        { id: "inspect", name: "Inspect", kind: "activity", minutes: 12 },
        { id: "skip", name: "No check", kind: "event" },
      ],
      edges: [
        { from: "arrival", to: "read", kind: "control" },
        { from: "read", to: "assess", kind: "information" },
        { from: "assess", to: "inspect", when: "yes" },
        { from: "assess", to: "skip", when: "no" },
      ],
    };
    const forecast = (inspectionDue: number, minute: number) => {
      const options = { facts: { inspectionDue } };
      const actual = simulateProcess(site, graph, options);
      expect(actual.issues).toEqual([]);
      return processOutlook(site, graph, options, actual, minute);
    };
    expect(forecast(1, 6)).toEqual(forecast(0, 6));
    expect(forecast(1, 7).forecastEnd).toBe(19);
    expect(forecast(0, 7).forecastEnd).toBe(7);
  });
});
