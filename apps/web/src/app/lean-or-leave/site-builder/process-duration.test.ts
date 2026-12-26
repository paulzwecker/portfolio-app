import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import type { Distribution } from "./distribution";
import { processKey } from "./distribution-keys";
import { bindDraws } from "./event-draws";
import { runTrialSet } from "./monte-carlo-engine";
import { clearStaleDuration } from "./process-duration";
import {
  isProcessGraph,
  type ProcessBlock,
  type ProcessGraph,
} from "./process-v7";
import { simulateWeek } from "./week-engine";
import { parseStudy, serializeStudy } from "./week-study";

const key = processKey("inspect", "test");
const fixed = (minutes: number): Distribution => ({
  kind: "empirical",
  params: [minutes],
  origin: "measured",
  note: "Inspection log",
});

function fixture() {
  const study = baselineV7Study();
  const { site, plan } = study;
  const block: ProcessBlock = {
    id: "test",
    name: "Inspection",
    kind: "activity",
    minutes: 10,
    people: 1,
    durationDistribution: fixed(20),
  };
  const graph: ProcessGraph = { groups: [], edges: [], blocks: [block] };
  site.workflows = [{ id: "inspect", name: "Inspection", graph }];
  plan.commitments = [];
  plan.orders = plan.orders.slice(0, 1);
  plan.orders[0].batches = 1;
  plan.orders[0].process = {
    modelId: "inspect",
    releaseId: "test",
    stage: "resin",
  };
  return { study, graph, block };
}

describe("Linked process durations", () => {
  it("keeps the normal run nominal and scopes the experiment override to the variant", () => {
    const { study } = fixture();
    const baseline = parseStudy(serializeStudy(study));
    const { site, plan, options } = baseline;
    expect(site.workflows![0].graph.blocks[0].durationDistribution).toEqual(
      fixed(20),
    );
    const trial = (value: Distribution | "fixed") =>
      runTrialSet(
        { baseline, variant: structuredClone(baseline) },
        { weeks: 1, backlog: false },
        {
          receiptDelayHours: 0,
          labPercent: 0,
          changeoverPercent: 0,
          processDraws: false,
        },
        42,
        [undefined],
        { [key]: value },
      )[0];
    const override = trial(fixed(80));
    expect(override.b.staffHours - override.a.staffHours).toBeCloseTo(1);
    expect(override.a.staffHours - trial("fixed").a.staffHours).toBeCloseTo(
      10 / 60,
    );
    expect(
      simulateWeek(site, plan, options).lots[0].process?.result.duration,
    ).toBe(10);
  });

  it("keeps the duration on an order supplied by the pinned baseline", () => {
    const { study: baseline } = fixture();
    const variant = structuredClone(baseline);
    variant.plan.orders = [];
    const [pair] = runTrialSet(
      { baseline, variant },
      { weeks: 1, backlog: false },
      {
        receiptDelayHours: 0,
        labPercent: 0,
        changeoverPercent: 0,
        processDraws: false,
      },
      42,
      [undefined],
    );
    expect(pair.b).toEqual(pair.a);
  });

  it("redraws the activity on retry without changing which attempt passes", () => {
    const {
      study: { site, plan, options },
      graph,
      block,
    } = fixture();
    block.outcomes = [
      { id: "pass", name: "Pass", probability: 50 },
      { id: "retry", name: "Retry", probability: 50 },
    ];
    graph.blocks.push(
      { id: "gate", name: "Result", kind: "decision" },
      { id: "release", name: "Release", kind: "event" },
    );
    graph.edges.push(
      { from: "test", to: "gate", kind: "information" },
      { from: "gate", to: "release", when: "pass" },
      { from: "gate", to: "test", when: "retry", retryLimit: 1 },
    );
    plan.orders[0].process = {
      modelId: "inspect",
      releaseId: "release",
      stage: "resin",
      seed: 4,
    };
    bindDraws(site, 11, {
      [key]: { kind: "uniform", params: [5, 60], origin: "expert" },
    });
    const run = () => simulateWeek(site, plan, options).lots[0].process!.result;
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.complete).toBe(true);
    const ends = result.events
      .filter((e) => e.blockId === "test" && e.state === "done")
      .map((e) => e.at);
    expect(ends).toHaveLength(2);
    expect(ends[1] - ends[0]).not.toBe(ends[0]);
    expect(run()).toEqual(result);
  });

  it("rejects conflicting imports and drops stale settings when a block changes its timing model", () => {
    const { block, graph } = fixture();
    const changes: Partial<ProcessBlock>[] = [
      { minutes: 0 },
      { kind: "event" },
      { maxMinutes: 15 },
      { times: [{ people: 1, minutes: 20 }] },
      { states: [{ id: "s", name: "Work", minutes: 20 }] },
    ];
    for (const change of changes) {
      const changed = { ...block, ...change };
      expect(isProcessGraph({ ...graph, blocks: [changed] })).toBe(false);
      expect(clearStaleDuration(changed).durationDistribution).toBeUndefined();
    }
    expect(
      clearStaleDuration({ ...block, minutes: 25 }).durationDistribution,
    ).toEqual(fixed(20));
  });
});
