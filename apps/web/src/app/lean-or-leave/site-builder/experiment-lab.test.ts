import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { departmentStaff } from "./department-staff";
import {
  axesFor,
  capacity,
  labCoverageLabel,
  labShiftCount,
  settingLabel,
} from "./experiment-design";
import { fixedRanges, openExperiment, saveExperiment } from "./experiment-file";
import { initialForm, trialCsv } from "./monte-carlo";
import { applySetting, replayPair, runTrialSet } from "./monte-carlo-engine";
import { standardWeek } from "./week-defaults";
import { weekExample } from "./week-routes";
import type { WeekStudy } from "./week-study";

const period = { weeks: 1, backlog: false };
const form = {
  ...initialForm(1),
  lever: "labStaff" as const,
  values: capacity.labStaff.values,
  inputs: { ...fixedRanges, processDraws: true },
};
const settings = axesFor(form, []);
function workload() {
  const site = weekExample();
  site.workflows = [
    {
      id: "inspection",
      name: "Sample release",
      graph: {
        groups: [],
        edges: [],
        blocks: [
          {
            id: "test",
            name: "Test sample",
            kind: "activity",
            assetId: "lab",
            owner: "Lab",
            people: 1,
            minutes: 20,
          },
        ],
      },
    },
  ];
  site.departmentStaff = {
    ...departmentStaff(site),
    Lab: { Früh: 1, Spät: 1, Nacht: 1 },
  };
  const study: WeekStudy = {
    site,
    plan: {
      campaign: 1,
      commitments: [],
      orders: [0, 480].map((release, i) => ({
        id: "D" + i,
        release,
        routeId: "",
        batches: 2,
        priority: 1,
        due: release + 30,
        process: {
          stage: "delivery",
          modelId: "inspection",
          releaseId: "test",
        },
      })),
    },
    options: { ...standardWeek(), labSlots: 2 },
  };
  return { baseline: study, variant: study };
}

describe("Lab coverage experiments", () => {
  it("isolates staffing by shift, validates headcount and keeps the plant and plan intact", () => {
    const { baseline } = workload();
    const before = structuredClone(baseline);
    const changed = applySetting(baseline, settings[2]);
    expect(changed.site.departmentStaff).toEqual({
      ...departmentStaff(baseline.site),
      Lab: { Früh: 2, Spät: 2, Nacht: 1 },
    });
    expect(changed.site.people).toBe(baseline.site.people);
    expect(changed.options).toBe(baseline.options);
    expect(changed.plan).toBe(baseline.plan);
    expect(baseline).toEqual(before);
    expect(labShiftCount(7)).toBe(3);
    expect(labCoverageLabel(5)).toBe("Early + Night");
    expect(settingLabel(settings[1], form)).toBe("+1 Lab · Late");
    expect(() => axesFor({ ...form, values: "0" }, [])).toThrow();
    expect(() => axesFor({ ...form, values: "8" }, [])).toThrow();
    baseline.site.departmentStaff!.Lab.Früh = 99;
    expect(() => applySetting(baseline, settings[0])).toThrow(/99/);
    expect(
      applySetting(baseline, settings[1]).site.departmentStaff!.Lab.Früh,
    ).toBe(99);
  });
  it("compares competing linked samples, preserves demand, exports and replays the same paired observations", () => {
    const input = workload();
    const before = structuredClone(input);
    const copy = openExperiment(saveExperiment({ input, form, period }));
    expect(axesFor(copy.form, copy.form.extra)).toEqual(settings);
    const pairs = runTrialSet(input, period, form.inputs, 42, settings);
    expect(pairs.map((r) => r.a.labWaitMinutes)).toEqual([40, 40, 40]);
    expect(pairs.map((r) => r.b.labWaitMinutes)).toEqual([20, 20, 0]);
    expect(pairs.map((r) => r.b.dueRate)).toEqual([50, 50, 100]);
    expect(pairs[0].a.dueRate).toBe(0);
    const replay = replayPair(
      copy.input,
      copy.period,
      settings[2],
      copy.form.choices,
      copy.form.inputs,
      pairs[2],
    );
    expect(replay.a.metrics.labWaitMinutes).toBe(40);
    expect(replay.b.metrics.labWaitMinutes).toBe(0);
    expect(replay.b.plans[0].orders).toEqual(replay.a.plans[0].orders);
    const csv = trialCsv(copy, {
      gaps: settings,
      rows: pairs.map((p) => [p]),
      identical: [false, false, false],
    });
    expect(csv).toContain("labStaff=Early + Late");
    expect(csv).toContain("variant_labWaitMinutes");
    expect(input).toEqual(before);
  });
  it("excludes busy test benches and leaves unobserved Lab demand unavailable", () => {
    const input = workload();
    input.baseline.options.labSlots = 1;
    const [row] = runTrialSet(input, period, form.inputs, 42, settings);
    expect(row.a.labWaitMinutes).toBe(0);
    expect(row.b.labWaitMinutes).toBe(0);
    expect(row.b.dueRate).toBe(0);
    const unlinked = baselineV7Study();
    unlinked.plan.orders = unlinked.plan.orders.slice(0, 1);
    const [none] = runTrialSet(
      { baseline: unlinked, variant: unlinked },
      period,
      form.inputs,
      42,
      [settings[0]],
    );
    expect(none.a.labWaitMinutes).toBeUndefined();
    expect(none.b.labWaitMinutes).toBeUndefined();
  });
});
