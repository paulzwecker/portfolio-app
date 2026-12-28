import { it, expect, describe } from "vitest";
import { previewReply } from "./assistant-local";
import {
  simulationForm,
  discussionDraft,
  weeklyCost,
  needsLab,
  capacityIssue,
} from "./simulation-draft";
import { baselineV7Study } from "./baseline-v7";
import { departmentStaff } from "./department-staff";
import { parseForm } from "./monte-carlo";
import { hasRanges } from "./experiment-file";
import type { SimulationRequest } from "./assistant-types";

const lab: SimulationRequest = {
  question: "Does one additional person shorten the Lab queue?",
  targetId: "",
  mode: "experiment",
  scope: "lab",
  weeks: 8,
  trials: 10000,
  lever: "labStaff",
  values: [1, 2, 3],
  metric: "otif",
  includeCost: true,
  rationale: "Cover both shifts.",
};
describe("Experiment proposal on the current plan", () => {
  it("uses the native decision builder, with no silent run-wide ranges or synthetic cost", () => {
    const form = simulationForm(lab);
    expect(hasRanges(form)).toBe(false);
    const { count, gaps } = parseForm(form);
    expect(count).toBe(10000);
    expect(gaps).toHaveLength(3);
    expect(weeklyCost("", 8, gaps[0])).toBeUndefined();
    expect(weeklyCost("450,10", 8, gaps[0])).toBe(3600.8);
    expect(weeklyCost("450.10", 8, gaps[2])).toBe(7201.6);
    expect(weeklyCost("20", 8, { key: "labSlots", value: 2 })).toBeUndefined();
  });
  it("conveys corrected values but keeps source notes, overrides, and seeds private", () => {
    const manual = {
      ...simulationForm(lab),
      description: "private\nnotes",
      values: "4, 6",
      trials: "15",
      seed: "128",
    };
    const request = discussionDraft(manual, {
      scope: "lab",
      weeks: 3,
      targetId: "",
      includeCost: true,
    });
    expect(request.values).toEqual([4, 6]);
    expect(request.trials).toBe(15);
    expect(JSON.stringify(request)).not.toMatch(/128|private/);
    const turn = {
      message: "2 weeks",
      history: [],
      targets: [],
      context: "Simulate",
      simulation: request,
    };
    const revised = previewReply(turn).simulation!;
    const form = simulationForm(revised, manual);
    expect(revised.weeks).toBe(2);
    expect(form).toMatchObject({
      description: manual.description,
      seed: "128",
      values: "4, 6",
      trials: "15",
    });
    expect(() => previewReply({ ...turn, message: "100 weeks" })).toThrow();
  });
  it("requires staff readiness even if a second decision or a goal introduces Lab", () => {
    const form = simulationForm();
    const extra = {
      ...form,
      lever: "vehicles" as const,
      values: "1",
      extra: [
        { lever: "labStaff" as const, unit: "days" as const, values: "2" },
      ],
    };
    expect(needsLab(form)).toBe(false);
    expect(needsLab(extra)).toBe(true);
    expect(
      needsLab({
        ...form,
        monitor: { ...form.monitor, metric: "labStationMinutes" },
      }),
    ).toBe(false);
    expect(
      needsLab({
        ...form,
        goals: [{ metric: "labWaitMinutes", target: "90", required: "80" }],
      }),
    ).toBe(true);
    const study = baselineV7Study();
    study.site.departmentStaff = departmentStaff(study.site);
    study.site.departmentStaff.Lab.Spät = 99;
    expect(capacityIssue(extra, study)).toMatch(/99/);
    expect(capacityIssue({ ...extra, extra: [] }, study)).toBeUndefined();
    expect(() =>
      discussionDraft(extra, {
        scope: "lab",
        weeks: 2,
        targetId: "",
        includeCost: false,
      }),
    ).toThrow(/one decision/);
  });
});
