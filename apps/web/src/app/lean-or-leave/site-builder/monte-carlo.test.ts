import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { initialForm, parseForm, trialCsv } from "./monte-carlo";
import { runTrialSet } from "./monte-carlo-engine";
import { MAX_PROCESS_SEED } from "./week-model";

describe("Monte Carlo study", () => {
  const base = initialForm(1);
  it("accepts only whole trial counts, valid seeds and bounded uncertainty", () => {
    expect(parseForm(base)).toEqual({
      count: 30,
      first: 42,
      gaps: [undefined],
    });
    for (const patch of [
      { trials: "" },
      { trials: "100001" },
      { trials: "1.2" },
      { seed: "0" },
      { seed: String(MAX_PROCESS_SEED + 1) },
      { inputs: { ...base.inputs, labPercent: NaN } },
    ]) {
      expect(() => parseForm({ ...base, ...patch })).toThrow();
    }
  });
  it("converts elapsed gaps and rejects ambiguous or duplicate inputs", () => {
    const film = { ...base, lever: "film" as const };
    expect(
      parseForm(film).gaps.map((g) =>
        g && "hours" in g ? g.hours : undefined,
      ),
    ).toEqual([0, 24, 72, 168]);
    expect(
      parseForm({ ...film, unit: "hours", values: "0, 7 " }).gaps[1],
    ).toEqual({ key: "film", hours: 7 });
    for (const values of [
      "1,",
      "0, 00",
      "  ",
      "1, 2, 3, 4, 5, 6, 7",
      "364",
      "1e2",
      "-1",
      "1.5",
    ]) {
      expect(() => parseForm({ ...film, values })).toThrow();
    }
  });
  it("exports the actual draws and both readings without names or filling missing values", () => {
    const baseline = baselineV7Study();
    baseline.site.name = "Private Name";
    baseline.plan.orders = baseline.plan.orders
      .slice(0, 1)
      .map((o) => ({ ...o, due: 20160 }));
    const form = {
      ...base,
      trials: "2",
      lever: "tape" as const,
      values: "0,1",
    };
    const { gaps } = parseForm(form);
    const input = { baseline, variant: baseline };
    const period = { weeks: 1, backlog: false };
    const samples = [42, 43].map((seed) =>
      runTrialSet(input, period, form.inputs, seed, gaps),
    );
    const csv = trialCsv(
      { input, period, form },
      {
        gaps,
        rows: gaps.map((_, i) => samples.map((s) => s[i])),
        identical: [false, false],
      },
    );
    expect(csv).not.toMatch(/Private Name|NaN|undefined|Infinity/);
    const [header, ...lines] = csv
      .trim()
      .split("\r\n")
      .map((row) => row.split(","));
    expect(lines).toHaveLength(4);
    expect(lines.map((line) => line[header.indexOf("seed")])).toEqual([
      "42",
      "43",
      "42",
      "43",
    ]);
    expect(lines[2][header.indexOf("gapHours")]).toBe("24");
    for (const line of lines) {
      expect(line).toHaveLength(header.length);
      expect(line[header.indexOf("baseline_dueRate")]).toBe("");
      expect(line[header.indexOf("variant_otif")]).not.toBe("");
    }
  });
});
