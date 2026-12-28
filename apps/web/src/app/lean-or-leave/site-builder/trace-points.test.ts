import { describe, expect, it } from "vitest";
import { createTracker, tracePoints, type Trace } from "./convergence";
import { initialForm } from "./monte-carlo";
import type { TrialPair, TrialMetrics } from "./monte-carlo-engine";

const form = initialForm(1);
form.goals = [
  { metric: "otif", target: "90", required: "95" },
  { metric: "freezerPeak", target: "10", required: "90" },
];

function pair(otif?: number, freezerPeak?: number): TrialPair {
  const b: TrialMetrics = {
    otif,
    freezerPeak,
    dueRate: undefined,
    releaseHours: undefined,
    sale: 0,
    loss: 0,
    area: 0,
    setupHours: 0,
    staffHours: 0,
    staffWaitMinutes: 0,
    labWaitMinutes: undefined,
    labStationMinutes: undefined,
    open: 0,
    blocked: 0,
    orders: 0,
    dueOrders: 0,
  };
  return {
    a: { ...b, otif: 80 },
    b,
    seed: 1,
    draw: { receiptDelayHours: 0, labPercent: 0, changeoverPercent: 0 },
  };
}

const joint: Trace = { kind: "rate", watch: 2 };

describe("Live convergence traces", () => {
  it("uses only bounded checkpoint history for rates and preserves the exact last reading", () => {
    const tracker = createTracker(form, 2);
    const n = 100000;
    const yes = pair(93, 9),
      no = pair(82, 9),
      missing = pair(98);
    const rows = Array.from({ length: n }, (_, i) =>
      i % 3 === 0 ? missing : i % 3 === 1 ? yes : no,
    );
    tracker.ingest([Array(n).fill(no), rows], false);
    const snapshot = tracker.snapshot();
    expect(snapshot.history.length).toBeLessThanOrEqual(121);
    // Charting a known setting can proceed without reading the raw KPI rows.
    const points = tracePoints([], snapshot, joint, 1);
    expect(points[0]).toMatchObject({ n: 30, count: 20, value: 50 });
    expect(points.at(-1)).toMatchObject({ n, count: 66666, value: 50 });
    expect(points.length).toBeLessThanOrEqual(122);
    expect(points).toEqual(tracePoints(rows, snapshot, joint));
    expect(tracePoints([], snapshot, joint, 0).at(-1)?.value).toBe(0);
    expect(
      tracePoints([], snapshot, { kind: "rate", watch: 0 }, 1).at(-1)?.count,
    ).toBe(n);
  });

  it("keeps historical snapshots independent of later batches and window compaction", () => {
    const all = Array.from({ length: 501 }, (_, i) =>
      i % 2 ? pair(90, 10) : pair(70, 0),
    );
    const split = createTracker(form, 1);
    split.ingest([all.slice(0, 51)], false);
    const early = split.snapshot();
    const initial = tracePoints([], early, joint);
    expect(initial[0].n).toBe(1);
    expect(initial.at(-1)?.n).toBe(51);
    split.ingest([all.slice(51)], false);
    expect(tracePoints([], early, joint)).toEqual(initial);
    const once = createTracker(form, 1);
    once.ingest([all], false);
    expect(tracePoints([], split.snapshot(), joint)).toEqual(
      tracePoints([], once.snapshot(), joint),
    );
  });

  it("bounds percentage means and preserves negative paired changes", () => {
    const tracker = createTracker(form, 1);
    const rows = [pair(0), pair(100), pair()];
    tracker.ingest([rows], false);
    const snapshot = tracker.snapshot();
    expect(
      tracePoints(rows, snapshot, { kind: "mean", metric: "otif" }).at(-1),
    ).toEqual({ n: 3, count: 2, value: 50, low: 0, high: 100 });
    expect(
      tracePoints(rows, snapshot, { kind: "change", metric: "otif" }).at(-1),
    ).toMatchObject({ n: 3, count: 2, value: -30 });
    expect(tracePoints(rows, snapshot, joint)).toEqual([]);
  });
});
