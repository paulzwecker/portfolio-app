import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import {
  createExperiment,
  openExperiment,
  saveExperiment,
} from "./experiment-file";
import { validPlanner, type ProductionPlanner } from "./model";
import { differences, normalizeDocument } from "./project-model";
import { parseProject } from "./storage";
import { readStudy, serializeStudy } from "./week-study";

const planner: ProductionPlanner = {
  sequence: "due",
  minutes: 15,
  recovery: "review",
  reviewMinutes: 5,
};

function document() {
  const { site, plan, options } = baselineV7Study();
  return { site, study: { plan, options } };
}

describe("production planning inputs", () => {
  it("keeps the live and pinned plant policies independent across revisions", () => {
    const original = normalizeDocument(document());
    const pinned = { ...original.study!, site: original.site };
    const updated = normalizeDocument({
      site: { ...original.site, planner },
      study: { ...original.study, pinned },
    });
    expect(updated.site.planner).toEqual(planner);
    expect(updated.study!.pinned!.site.planner).toBeUndefined();
    const changed = structuredClone(updated);
    changed.site.planner!.recovery = "fixed";
    expect(differences(updated, changed)).toEqual([
      "Production planning or rescheduling changed",
    ]);
    expect(normalizeDocument(JSON.parse(JSON.stringify(updated)))).toEqual(
      updated,
    );
    const invalid = structuredClone(updated);
    invalid.study!.pinned!.site.planner = { ...planner, minutes: 0 };
    expect(() => normalizeDocument(invalid)).toThrow(/Production planning/);
  });

  it("does not accept run facts or generated mixer slots as model inputs", () => {
    const { site, study } = document();
    expect(validPlanner(undefined)).toBe(true);
    expect(validPlanner({ ...planner, minutes: 1, reviewMinutes: 1440 })).toBe(
      true,
    );
    for (const bad of [
      null,
      [],
      { minutes: 5 },
      { ...planner, sequence: "predicted" },
      { ...planner, minutes: 1.5 },
      { ...planner, minutes: "15" },
      { ...planner, minutes: 1441 },
      { ...planner, recovery: true },
      { ...planner, reviewMinutes: 0 },
      { ...planner, reviewMinutes: 1441 },
      { ...planner, nextOutage: 360 },
    ]) {
      expect(() =>
        parseProject(JSON.stringify({ ...site, planner: bad })),
      ).toThrow(/Production planning/);
    }
    const booking = { batch: 1, step: "mix", assetId: "M2", at: 120 };
    const order = study.plan.orders[0];
    order.bookings = [booking];
    expect(normalizeDocument({ site, study }).study!.plan).toEqual(study.plan);
    Object.assign(booking, { derived: true, duration: 60 });
    expect(() => normalizeDocument({ site, study })).toThrow(/weekly plan/);
    expect(() => serializeStudy({ ...study, site })).toThrow(/weekly plan/);
  });

  it("opens archived v8/v9 inputs without silently applying a newer planner", () => {
    const baseline = baselineV7Study();
    useLegacyResinPacks(baseline.site);
    const variant = structuredClone(baseline);
    const input = { baseline, variant };
    const period = { weeks: 1, backlog: false };
    const form = createExperiment(input, 1);
    const original = JSON.parse(saveExperiment({ input, period, form }));
    for (const engine of [8, 9]) {
      const old = structuredClone(original);
      old.engine = old.baseline.engine = old.variant.engine = engine;
      const opened = openExperiment(JSON.stringify(old));
      expect(opened.input.baseline.site.planner).toBeUndefined();
      expect(readStudy(JSON.stringify(old.variant)).engine).toBe(engine);
      old.variant.site.planner = planner;
      expect(() => openExperiment(JSON.stringify(old))).toThrow(/newer/);
    }
    variant.site.planner = planner;
    const file = saveExperiment({ input, period, form });
    const loaded = openExperiment(file);
    expect(loaded.input.baseline.site.planner).toBeUndefined();
    expect(loaded.input.variant.site.planner).toEqual(planner);
    expect(saveExperiment(loaded)).toEqual(file);
    const mixed = JSON.parse(file);
    mixed.baseline.engine = 9;
    expect(() => openExperiment(JSON.stringify(mixed))).toThrow(/snapshot/);
  });
});
