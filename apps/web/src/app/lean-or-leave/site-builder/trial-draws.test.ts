import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { outcomeKey, staffKey } from "./distribution-keys";
import { createExperiment } from "./experiment-file";
import { replayPair, runTrialSet } from "./monte-carlo-engine";
import { createDrawLog } from "./trial-draws";
import {
  describeSample,
  observedOutcomes,
  sampledRows,
} from "./trial-draws-report";
import type { WeekProcessRun } from "./week-model";

describe("Sampled inputs in trial playback", () => {
  it("counts unique event keys separately per source, preserving zeros but no individual identities", () => {
    const log = createDrawLog();
    for (const n of [0, 0, 1, 2, 3, 4]) log.record("a", "employee-" + n, n);
    log.record("b", "employee-0", 0);
    const snapshot = log.finish();
    log.record("a", "after-finish", 5);
    const { samples, truncated } = structuredClone(snapshot);
    expect(truncated).toBe(false);
    expect(samples.get("a")).toEqual({
      count: 5,
      positive: 4,
      min: 0,
      max: 4,
      total: 10,
      examples: [0, 1, 2, 3],
    });
    expect(samples.get("b")?.count).toBe(1);
    expect(JSON.stringify([...samples])).not.toContain("employee");
    expect(
      describeSample(
        { kind: "bernoulli", origin: "expert", params: [5, 40] },
        "%",
        samples.get("b")!,
      ),
    ).toContain("0 failures");
  });
  it("marks the report as partial when the replay exhausts the trace budget", () => {
    const log = createDrawLog();
    for (let i = 0; i < 2049; i++) log.record(String(i), "a", 1);
    const { samples, truncated } = log.finish();
    expect(truncated).toBe(true);
    expect(samples.size).toBe(2048);
  });
  it("reports actual draws on each plan with their own model or override provenance", () => {
    const study = baselineV7Study();
    study.plan.orders = study.plan.orders.slice(0, 1);
    study.options.uncertainty = {
      receiptDelayHours: {
        kind: "empirical",
        origin: "measured",
        params: [1.25],
        note: "Inbound survey",
      },
    };
    const input = { baseline: study, variant: structuredClone(study) };
    const period = { weeks: 1, backlog: false };
    const form = createExperiment(input, 1);
    const shift = staffKey("Früh");
    form.choices = {
      receiptDelayHours: {
        kind: "empirical",
        origin: "expert",
        params: [2.5],
        note: "Planning review",
      },
      [shift]: { kind: "binomial", origin: "assumption", params: [0] },
      slitterStops: "fixed",
    };
    const [pair] = runTrialSet(
      input,
      period,
      form.inputs,
      42,
      [undefined],
      form.choices,
    );
    const replay = structuredClone(
      replayPair(input, period, undefined, form.choices, form.inputs, pair),
    );
    const rows = sampledRows({ input, period, form }, replay);
    const inbound = rows.find((r) => r.id === "receiptDelayHours")!;
    expect(inbound.a.actual).toContain("1.25 h");
    expect(inbound.a.detail).toContain("Measured · Inbound survey");
    expect(inbound.b.actual).toContain("2.5 h");
    expect(inbound.b.detail).toContain("Override");
    expect(inbound.b.detail).toContain("Expert estimate · Planning review");
    const staffing = rows.find((r) => r.id === shift)!;
    expect(staffing.a.actual).toContain("Fixed");
    expect(staffing.b.actual).toContain("0 absent");
    expect(rows.find((r) => r.id === "slitterStops")!.b.actual).toContain(
      "Fixed",
    );
  });
  it("counts observed retries once even if two lots share a receipt and its decision repeats the result", () => {
    const outcomes = [
      { id: "pass", name: "Pass", probability: 90 },
      { id: "test", name: "Retest", probability: 10 },
    ];
    const site = {
      workflows: [
        {
          id: "lab",
          name: "Lab",
          graph: {
            blocks: [
              {
                id: "check",
                name: "Check",
                kind: "activity" as const,
                outcomes,
              },
            ],
            groups: [],
            edges: [],
          },
        },
      ],
    };
    const visit: WeekProcessRun = {
      modelId: "lab",
      stage: "receiving",
      seed: 1,
      started: 0,
      result: {
        criticalPath: [],
        steps: [],
        duration: 3,
        issues: [],
        personMinutes: 0,
        complete: true,
        events: [
          {
            at: 1,
            blockId: "check",
            state: "done",
            reason: "",
            outcome: "test",
          },
          {
            at: 1,
            blockId: "gate",
            state: "done",
            reason: "",
            outcome: "test",
          },
          {
            at: 3,
            blockId: "check",
            state: "done",
            reason: "",
            outcome: "pass",
          },
        ],
      },
    };
    const counts = observedOutcomes(site, [
      { processRuns: [visit] },
      { processRuns: [{ ...visit, sharedWith: "first" }] },
    ]);
    expect([...counts]).toEqual([
      [outcomeKey("lab", "check", outcomes), [1, 1]],
    ]);
    // A material pick runs separately from an order's preparation, even
    // when both use the same named process.
    const pick = { ...visit, stage: "preparation" as const };
    const withPick = observedOutcomes(site, [
      { processRuns: [visit], stockRuns: [pick] },
    ]);
    expect(withPick.get(outcomeKey("lab", "check", outcomes))).toEqual([2, 2]);
  });
});
