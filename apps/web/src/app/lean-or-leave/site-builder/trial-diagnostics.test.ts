import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { simulationForm } from "./simulation-draft";
import { labExample } from "./lab-example";
import { parseForm } from "./monte-carlo";
import { prepareTrialSet, replayPair } from "./monte-carlo-engine";
import { observeTrial, compareTrials } from "./trial-diagnostics";
import {
  campaignRequest,
  diagnose,
  analysisReply,
  diagnosticQuestion,
  pairedQueues,
} from "./diagnostic-report";
import { createTracker } from "./convergence";
import type { Series } from "./monte-carlo-panel";

function runLab() {
  const study = labExample(baselineV7Study());
  const input = { baseline: study, variant: study },
    period = { weeks: 1, backlog: true, repeat: false };
  const form = simulationForm({
    lever: "labStaff",
    values: [3],
    weeks: 1,
    trials: 3,
    scope: "lab",
    targetId: "",
    metric: "otif",
    includeCost: true,
    question: "Compare",
    rationale: "Extra person",
    mode: "experiment",
  });
  // Reproduce a short fixed three-seed diagnostic fixture.
  form.monitor = { ...form.monitor, automatic: false, early: false };
  const { gaps, first } = parseForm(form);
  const run = prepareTrialSet(input, period, gaps, form.choices);
  const rows = [[0, 1, 2].map((i) => run(form.inputs, first + i)[0])];
  const tracker = createTracker(form, 1);
  tracker.ingest(rows, false);
  const series: Series = {
    request: { input, period, form },
    selected: 0,
    output: { gaps, rows, identical: [false] },
    snapshot: tracker.snapshot(),
    elapsed: 3,
    added: 3,
    planned: 3,
    workers: 1,
    reason: "limit",
    target: "90",
    metric: "otif",
  };
  return series;
}
describe("Lab experiment evidence", () => {
  it("tracks both queues, delayed mixers and net losses, verified against the same seed", () => {
    const s = runLab();
    const report = diagnose(s);
    expect(report.queues).toMatchObject({ staffB: 0, shifted: 3 });
    expect(report.queues!.ratio).toBeGreaterThan(70);
    expect(report.summary).toContain("Distribution stability is pending");
    expect(report.trace).toMatchObject({
      seed: 43,
      machine: "M3",
      lot: "A22-1",
      ahead: "A23-1",
      earlierRelease: 167,
      laterBy: 2164,
      areaDelta: -5000,
    });
    expect(report.orders?.matched).toBe(75);
    const { input, period, form } = s.request,
      pair = s.output.rows[0][1];
    expect([pair.a.labStationMinutes, pair.b.labStationMinutes]).toEqual([
      883, 6494,
    ]);
    const replay = () =>
      replayPair(
        input,
        period,
        s.output.gaps[0],
        form.choices,
        form.inputs,
        pair,
      );
    const r = replay();
    const a = observeTrial(r.a),
      b = observeTrial(r.b);
    expect(a.batches.get("A22-1")).toMatchObject({
      release: 3582,
      start: 5339,
    });
    expect(b.batches.get("A22-1")).toMatchObject({
      release: 3415,
      start: 7503,
    });
    expect(compareTrials(a, b)).toEqual(pair.evidence);
    expect(pair.evidence).toMatchObject({
      mixedA: 31,
      mixedB: 31,
      gained: 1,
      missed: 1,
    });
    pair.evidence!.gained++;
    expect(replay).toThrow(/does not match/);
    expect(analysisReply(report, "Wo ist der Engpass?")).toContain(
      "Station wait",
    );
    expect(analysisReply(report, "Was ist mit der Reihenfolge?")).toContain(
      "A22-1",
    );
    expect(
      analysisReply(report, "Wie viele Aufträge waren verspätet?"),
    ).toContain("overdue");
    expect(analysisReply(report, "Was testen wir als nächstes?")).toContain(
      "campaign",
    );
    expect(diagnosticQuestion("Add Lab stations")).toBeUndefined();
    expect(
      diagnosticQuestion(
        "Kannst du eine neue Simulation mit vier Laboranten starten?",
      ),
    ).toBeUndefined();
    expect(
      diagnosticQuestion("Please run an experiment with OTIF"),
    ).toBeUndefined();
    expect(analysisReply(report, "Brauchen wir mehr Samples?")).toContain(
      "pending",
    );
    pair.b.labWaitMinutes = undefined;
    expect(diagnose(s).headline).toContain("Partial Lab evidence");
  }, 30000);
  it("checks a campaign hypothesis on both copies and holds all other inputs fixed", () => {
    const s = runLab();
    const prior = JSON.stringify(s.request);
    const { input, period, form } = campaignRequest(s, "M3", 2);
    expect(input.baseline.plan.campaigns).toEqual({ M3: 2 });
    expect(input.variant.plan.campaigns).toEqual({ M3: 2 });
    expect(form.inputs).toEqual(s.request.form.inputs);
    const { gaps, first } = parseForm(form);
    expect(gaps).toEqual(s.output.gaps);
    const run = prepareTrialSet(input, period, gaps, form.choices);
    const pair = run(form.inputs, first + 1)[0];
    expect(pair.b.area).not.toBe(s.output.rows[0][1].b.area);
    expect(pair.draw).toEqual(s.output.rows[0][1].draw);
    expect(JSON.stringify(s.request)).toEqual(prior);
    expect(() => campaignRequest(s, "M3", 0)).toThrow();
    expect(() => campaignRequest(s, "T1", 2)).toThrow();
    s.request.input.baseline = input.baseline;
    expect(diagnose(s).canCheck).toBe(false);
    expect(() => campaignRequest(s, "M3", 1)).toThrow(/same campaign/);
    expect(
      pairedQueues([{ ...pair, b: { ...pair.b, labWaitMinutes: undefined } }]),
    ).toBeUndefined();
  }, 30000);
});
