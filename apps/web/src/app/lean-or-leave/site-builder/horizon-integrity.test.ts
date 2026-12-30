import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { fixedRanges, openExperiment, saveExperiment } from "./experiment-file";
import { projectHorizon } from "./horizon";
import { horizonSettings } from "./horizon-options";
import { labExample } from "./lab-example";
import { automaticInspection } from "./lab-protocol";
import { initialForm } from "./monte-carlo";
import { applySetting, replayPair, runTrialSet } from "./monte-carlo-engine";
import { poolCheckChoices } from "./pool-inspections";
import { sameHorizon, type PlanningHorizon } from "./production-plan";
import { withLabWork } from "./sample-plan";
import { assessReadiness } from "./simulation-readiness";
import { WEEK } from "./week-model";

const setting = { key: "labStaff" as const, value: 3 };
const inputs = { ...fixedRanges, processDraws: true };
function example() {
  const study = labExample(baselineV7Study());
  const id = study.plan.orders[0].id;
  return { input: { baseline: study, variant: study }, id, study };
}
function inspect(period: PlanningHorizon) {
  const { input } = example();
  const [pair] = runTrialSet(input, period, inputs, 42, [setting]);
  return replayPair(input, period, setting, {}, inputs, pair);
}

describe("Customer demand and measurement windows", () => {
  it("only extends a receiving check by selection and keeps both sides on the same demand", () => {
    const { id, study } = example();
    const before = structuredClone(study);
    const input = { baseline: study, variant: applySetting(study, setting) };
    const standard = horizonSettings(8, "pool");
    const period = horizonSettings(8, "pool", undefined, id);
    expect(horizonSettings(8, "pool", { poolCheck: "" }, id)).toEqual(standard);
    expect(sameHorizon(period, standard)).toBe(false);
    const { plans, adjusted } = projectHorizon(input, period);
    const original = projectHorizon(input, standard).plans;
    const demand = (s: typeof plans) =>
      s.flatMap((p) =>
        p.orders.map((o) => [o.id, o.routeId, o.batches, o.due, o.release]),
      );
    expect(demand(plans)).toEqual(demand(adjusted));
    expect(demand(plans)).toEqual(demand(original));
    const orders = plans.flatMap((p) => p.orders);
    expect(orders.length).toBeGreaterThan(study.plan.orders.length);
    expect(orders.every((o) => o.process?.stage === "receiving")).toBe(true);
    expect(adjusted).toEqual(plans);
    expect(
      original.flatMap((p) => p.orders.filter((o) => o.process)),
    ).toHaveLength(25);
    const coverage = assessReadiness(study, "lab", undefined, period);
    expect(coverage.blocked).toBe(false);
    const total = orders.reduce((n, o) => n + o.batches, 0);
    expect(
      coverage.checks.find((c) => c.label === "Order coverage")?.detail,
    ).toContain(
      `${orders.length} of ${orders.length} orders · ${total} of ${total} batches`,
    );
    expect(study).toEqual(before);
  });
  it("never propagates a named delivery, a stale link or a rule onto unrelated routes", () => {
    const { id, study, input } = example();
    const period = horizonSettings(8, "pool", { poolCheck: id });
    const [source, ...others] = study.plan.orders;
    for (const o of others) delete o.process;
    const checked = projectHorizon(input, period).plans.flatMap(
      (p) => p.orders,
    );
    expect(checked.some((o) => o.routeId !== source.routeId)).toBe(true);
    expect(
      checked
        .filter((o) => o.routeId !== source.routeId)
        .every((o) => !o.process),
    ).toBe(true);
    source.process!.deliveryId = "shared-lot";
    expect(poolCheckChoices(study)).toEqual([]);
    expect(() => projectHorizon(input, period)).toThrow(/eligible/);
    expect(assessReadiness(study, "lab", undefined, period).blocked).toBe(true);
  });
  it("retains a full tail of demand only for continuous repeats and protects against empty windows", () => {
    const { input, study } = example();
    const legacy = horizonSettings(8, "repeat");
    const period = horizonSettings(8, "repeat", {
      continuous: true,
      warmupWeeks: 1,
    });
    expect(projectHorizon(input, legacy).plans.at(-1)?.orders).toHaveLength(0);
    const plans = projectHorizon(input, period).plans;
    expect(plans.flatMap((p) => p.orders)).toHaveLength(8 * 25);
    expect(sameHorizon(legacy, period)).toBe(false);
    expect(
      assessReadiness(study, "lab", undefined, { ...legacy, warmupWeeks: 7 })
        .blocked,
    ).toBe(true);
    expect(() => projectHorizon(input, { ...period, warmupWeeks: 8 })).toThrow(
      /week/,
    );
  });
  it("pairs the same first inspections in short and longer runs and clips observations without resetting work", () => {
    const once = inspect(horizonSettings(1, "repeat"));
    const longer = horizonSettings(2, "repeat", { continuous: true });
    const twice = inspect(longer);
    const measured = inspect({ ...longer, warmupWeeks: 1 });
    const duration = (r: typeof once.a, lot: string) =>
      r.run.events
        .filter(
          (e) => e.blockId === "inspect" && e.kind === "lab" && e.lotId === lot,
        )
        .reduce((n, e) => n + (e.end - e.start), 0);
    expect(duration(once.a, "A01-1")).toBeGreaterThan(0);
    expect(duration(once.a, "A01-1")).toBe(duration(twice.a, "W1-A01-1"));
    expect(duration(twice.a, "W1-A01-1")).toBe(duration(twice.b, "W1-A01-1"));
    expect(duration(twice.a, "W1-A01-1")).not.toBe(
      duration(twice.a, "W2-A01-1"),
    );
    expect(twice.a.metrics.orders).toBe(50);
    expect(measured.a.metrics.orders).toBe(25);
    for (const k of ["a", "b"] as const) {
      const { run, metrics } = measured[k];
      expect(run.lots.map((l) => [l.id, l.start, l.end])).toEqual(
        twice[k].run.lots.map((l) => [l.id, l.start, l.end]),
      );
      const area = run.lots
        .flatMap((l) => l.items)
        .filter((i) => i.kind === "slit" && (i.release ?? 0) > WEEK)
        .reduce((n, i) => n + i.area, 0);
      expect(metrics.area).toBeCloseTo(area);
      const events = run.events.filter((e) => e.end > WEEK);
      const minutes = (es: typeof events) =>
        es.reduce((n, e) => n + e.end - Math.max(WEEK, e.start), 0);
      expect(metrics.labWaitMinutes).toBe(
        minutes(
          events.filter((e) => e.processOwner === "Lab" && e.kind === "staff"),
        ),
      );
      expect(metrics.labStationMinutes).toBe(
        minutes(
          events.filter(
            (e) => e.kind === "wait" && e.label.endsWith("Test station busy"),
          ),
        ),
      );
    }
  }, 30000);
  it("validates active production protocols and automated inspections on a real pool comparison", () => {
    const raw = baselineV7Study();
    const staffed = withLabWork(raw, automaticInspection);
    expect(assessReadiness(raw, "lab").blocked).toBe(true);
    expect(assessReadiness(staffed, "lab").blocked).toBe(false);
    const study = labExample(raw, automaticInspection);
    const input = { baseline: study, variant: study };
    const period = horizonSettings(
      4,
      "pool",
      { warmupWeeks: 1 },
      study.plan.orders[0].id,
    );
    const saved = saveExperiment({
      input,
      period,
      form: { ...initialForm(4), inputs },
    });
    const loaded = openExperiment(saved);
    expect(loaded.period).toEqual(period);
    const [pair] = runTrialSet(input, period, inputs, 42, [setting]);
    const replay = replayPair(
      loaded.input,
      loaded.period,
      setting,
      {},
      inputs,
      pair,
    );
    expect(
      replay.a.run.events.some(
        (e) => e.start >= WEEK && e.blockId === "lab-review",
      ),
    ).toBe(true);
    expect(pair.a.orders).toBeGreaterThan(0);
    expect(pair.a.labStationMinutes).toBeGreaterThan(0);
    expect(pair.a.labWaitMinutes).toBeDefined();
    for (const patch of [
      { poolCheck: "deleted" },
      { continuous: true },
      { warmupWeeks: 4 },
      { warmupWeeks: -1 },
    ]) {
      const invalid = JSON.parse(saved);
      Object.assign(invalid.period, patch);
      expect(() => openExperiment(JSON.stringify(invalid))).toThrow();
    }
  }, 30000);
});
