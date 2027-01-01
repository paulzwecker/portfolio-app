import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { comparisonChanges } from "./comparison-inputs";
import { HorizonComparison } from "./horizon-comparison";
import { calculateStudy } from "./study-results";
import { readStudy, serializeStudy, type WeekStudy } from "./week-study";

const savedAt = "2026-12-26T14:00:00.000Z";
function fixture() {
  const baseline: WeekStudy = {
    ...baselineV7Study(),
    period: { weeks: 1, week: 1, demand: "carry" },
  };
  baseline.plan.orders = baseline.plan.orders.slice(0, 1);
  const study = structuredClone(baseline);
  const component = study.site.assets.find((a) => a.id === "M2")!.parts[0];
  const bin = study.site.assets.find((a) => a.id === "KB2")!.place!;
  component.maintenance = { elapsed: 499, duration: 57 };
  bin.occupied = 0;
  bin.replenishment = { unitsPerSlot: 7.5, leadMinutes: 117 };
  return {
    study,
    component,
    bin,
    comparison: { mode: "week" as const, baseline },
  };
}

describe("Maintenance and Kanban comparisons", () => {
  it("shows effective opt-in settings, then saves only the aggregates for the enabled side", () => {
    const { study, comparison } = fixture();
    study.options.breakMode = "adaptive";
    const { rows } = comparisonChanges({
      baseline: comparison.baseline,
      variant: study,
    });
    expect(rows.map((r) => r.after)).toContain(
      "Agitator · 500 h interval · 499 h elapsed · 57 min service",
    );
    expect(rows.map((r) => r.after)).toContain("7.5 kg per slot · 117 min");
    const { outcome, result } = calculateStudy({ study, comparison });
    expect(result.a.equipment).toEqual({});
    expect(outcome.baseline).not.toHaveProperty("kanbanSignals");
    expect(outcome.baseline).not.toHaveProperty("maintenanceMinutes");
    expect(outcome.variant.taken).toBeGreaterThan(0);
    expect(outcome.variant.taken).toBe(outcome.variant.required);
    expect(outcome.variant).toMatchObject({
      maintenanceOrders: 1,
      maintenanceCompleted: 1,
      maintenanceMinutes: 57,
      maintenanceWaitMinutes: 0,
      maintenanceBlockedMinutes: 57,
      kanbanSignals: 1,
      kanbanTrips: 1,
      kanbanDeliveries: 1,
      kanbanStockouts: 1,
      kanbanWaitMinutes: 117,
      kanbanIssues: 0,
    });
    const text = serializeStudy(study, { ...outcome, savedAt }, comparison);
    const opened = readStudy(text);
    expect(opened.recorded?.variant).toEqual(outcome.variant);
    expect(calculateStudy(opened).outcome).toEqual(outcome);
    for (const patch of [
      { maintenanceCompleted: 2 },
      { kanbanDeliveries: 2 },
      { kanbanTrips: 1.5 },
      { kanbanWaitMinutes: undefined },
      { maintenanceMinutes: -1 },
    ]) {
      expect(() =>
        serializeStudy(
          study,
          { ...outcome, variant: { ...outcome.variant, ...patch }, savedAt },
          comparison,
        ),
      ).toThrow(/summary/);
    }
  });
  it("round-trips metrics from a rack with Kanban on only one slot", () => {
    const { study, bin } = fixture();
    const rack = study.site.assets.find((a) => a.id === "KB2")!;
    delete rack.place;
    rack.kind = "rack";
    rack.storage = {
      layout: { bays: 1, levels: 1, slots: rack.capacity },
      uses: [
        {
          bay: 1,
          level: 1,
          slot: 1,
          role: "kanban",
          place: { ...bin, reorderAt: 0 },
        },
      ],
    };
    expect(study.site.assets.some((a) => a.place?.replenishment)).toBe(false);
    const { outcome } = calculateStudy({ study });
    expect(outcome.variant).toHaveProperty("kanbanSignals");
    const opened = readStudy(serializeStudy(study, { ...outcome, savedAt }));
    expect(opened.recorded?.variant).toEqual(outcome.variant);
    expect(calculateStudy(opened).outcome).toEqual(outcome);
  });

  it("retains version 6 shift results and rejects a new rule under a legacy engine", () => {
    const {
      study,
      comparison: { baseline },
    } = fixture();
    useLegacyResinPacks(baseline.site);
    useLegacyResinPacks(study.site);
    baseline.options.breakMode = "fixed";
    const { outcome } = calculateStudy({ study: baseline });
    const old = (file: string) =>
      JSON.stringify({ ...JSON.parse(file), schema: 6, engine: 6 });
    const restored = readStudy(
      old(serializeStudy(baseline, { ...outcome, savedAt })),
    );
    expect(restored.engine).toBe(6);
    expect(restored.recorded?.variant.taken).toBeGreaterThan(0);
    expect(calculateStudy(restored).outcome).toEqual(outcome);
    expect(() => readStudy(old(serializeStudy(study)))).toThrow(
      /newer production week/,
    );
  });
  it("keeps the two features independent and calls out unsupplied locations", () => {
    const { study, component, bin } = fixture();
    delete component.maintenance;
    bin.replenishment!.unitsPerSlot = 1;
    const html = renderToStaticMarkup(createElement(HorizonComparison, study));
    expect(html).toContain("Check Kanban supply");
    expect(html).toContain("Stockouts");
    expect(html).not.toContain("Maintenance orders due");
    delete bin.replenishment;
    component.maintenance = { elapsed: 0, duration: 20 };
    const { outcome } = calculateStudy({ study });
    expect(outcome.variant.maintenanceOrders).toBe(0);
    expect(outcome.variant).not.toHaveProperty("kanbanWaitMinutes");
    expect(
      readStudy(serializeStudy(study, { ...outcome, savedAt })).recorded
        ?.variant,
    ).toEqual(outcome.variant);
  });
});
