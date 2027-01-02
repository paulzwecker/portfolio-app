import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { describe, expect, it } from "vitest";
import {
  applyAssistant,
  assistantTargets,
  departmentTargetId,
  targetId,
} from "./assistant-model";
import { baselineV7Study } from "./baseline-v7";
import { changeTime, paperRolls } from "./changeover-time";
import { resinCleaningCrews, validChangeEvents } from "./changeovers";
import { departmentStaff } from "./department-staff";
import { distributionCatalog } from "./distribution-catalog";
import { cellKey, cycleKey } from "./distribution-keys";
import { bindDraws } from "./event-draws";
import {
  createExperiment,
  fixedRanges,
  openExperiment,
  saveExperiment,
} from "./experiment-file";
import { evidence } from "./intake-provenance";
import type { Site } from "./model";
import { fitsMixerSlot } from "./nominal-mixer";
import { scheduleRules } from "./planning-rules";
import { mixerCycle, scaledRecipe, storedRecipe } from "./recipe-scaling";
import { defaultShiftPolicy } from "./shift-policy";
import { parseProject } from "./storage";
import { simulateWeek } from "./week-engine";
import { parseStudy, serializeStudy } from "./week-study";
import { werkSite } from "./werk-v7";

const cycle = "cycle:M2:h1-a-c:resin";
const cleaning = "resinCleaningCrew:M2";
const triangular = [420, 480, 540];
const change = (id: string, ...values: number[]) => ({
  id,
  values,
  reason: "Discussed with shift lead",
  assumption: false,
});
const mixer = (site: Site) => site.assets.find((a) => a.id === "M2")!;
const h1 = (site: Site) => storedRecipe(mixer(site), "h1-a-c", "resin")!;
const cycleId = cycleKey("M2", "h1-a-c", "resin");
function fixture() {
  const study = baselineV7Study();
  study.site.support!.enabled = false;
  study.plan.orders = [study.plan.orders[0], study.plan.orders[2]].map((o) => ({
    ...o,
    batches: 1,
    release: 0,
    target: undefined,
    tolerance: undefined,
  }));
  return study;
}
describe("Controlled Factory Twin assistant changes", () => {
  it("uses the current shared recipe and shows every qualified product, without copying private notes", () => {
    const site = werkSite();
    site.people[0].name = "Private operator";
    const original = structuredClone(site);
    const targets = assistantTargets(site);
    expect(new Set(targets.map((t) => t.id)).size).toBe(targets.length);
    expect(targetId("a:b", "c")).not.toBe(targetId("a", "b:c"));
    expect(JSON.stringify(targets)).not.toContain("Private operator");
    const recipe = targets.find((t) => t.id === cycle)!;
    expect(recipe.current).toBe("Fixed · 420");
    expect(recipe.impact).toContain("Comet · H1-A Carbon");
    expect(recipe.impact).toContain("Comet · H1-B Glass");
    expect(recipe.impact).not.toContain("Boreal");
    expect(applyAssistant(site, [change("capacity:M2", 300)])).toBe(site);
    const updated = applyAssistant(site, [
      change("capacity:M2", 320),
      change(cycle, ...triangular),
      change(cleaning, 2),
      change(departmentTargetId("Warehouse", "Früh"), 4),
      change("leadDays:agent-h1", 7),
    ]);
    expect(mixer(updated).capacity).toBe(320);
    expect(evidence(mixer(updated), "capacity").status).toBe("estimated");
    expect(h1(updated).inputs).toEqual(h1(site).inputs);
    expect(h1(updated).phases.map((p) => p.minutes)).toEqual([30, 430, 20, 25]);
    expect(h1(updated)).toBe(storedRecipe(mixer(updated), "h1-b-g", "resin"));
    expect(mixer(updated).changeEvents?.resinCleaningCrew).toBe(2);
    expect(mixer(updated).changeovers).toBe(mixer(site).changeovers);
    expect(departmentStaff(updated).Warehouse).toEqual({
      ...departmentStaff(site).Warehouse,
      Früh: 4,
    });
    expect(updated.people).toBe(site.people);
    expect(
      updated.materials?.find((m) => m.id === "agent-h1")?.deliveryLeadDays,
    ).toBe(7);
    expect(updated.products).toBe(site.products);
    expect(site).toEqual(original);
    const read = parseProject(JSON.stringify(updated));
    expect(
      distributionCatalog(read).find((v) => v.id === cycleId),
    ).toMatchObject({
      nominal: 480,
      field: "cycle",
      value: { kind: "triangular", params: triangular, origin: "expert" },
    });
    const copy = scaledRecipe(
      mixer(read),
      read.assets.find((a) => a.id === "M1")!,
      h1(read),
      [{ productId: "h1-a-c", stepId: "resin" }],
    );
    expect(copy.uncertainty?.cycle).toBeUndefined();
    const cleared = applyAssistant(read, [change(cycle)]);
    expect(mixerCycle(h1(cleared))?.minutes).toBe(480);
    expect(h1(cleared).uncertainty?.cycle).toBeUndefined();
  });

  it("rejects unsafe values as an atomic operation, including missing directed crew times", () => {
    const site = werkSite();
    const m = mixer(site);
    expect(resinCleaningCrews(m)).toEqual([2, 3]);
    m.changeovers = m.changeovers!.filter(
      (r) => r.people !== 3 || r.from !== "H1" || r.to !== "H2",
    );
    expect(resinCleaningCrews(m)).toEqual([2]);
    expect(
      resinCleaningCrews({
        ...m,
        changeovers: m.changeovers.filter(
          (r) => r.from !== "H1" || r.to !== "H2",
        ),
      }),
    ).toEqual([]);
    expect(
      validChangeEvents({
        ...m,
        changeEvents: { times: [], resinCleaningCrew: 1.5 },
      }),
    ).toBe(false);
    const before = JSON.stringify(site);
    const lead = change("leadDays:agent-h1", 3);
    for (const invalid of [
      change(cycle, 480),
      change(cycle, 50, 100, 150),
      change(cycle, 420, 480, 470),
      change(cycle, 400, 480, Infinity),
      change("capacity:M2", 299),
      change(cleaning, 3),
      change("department:Lab:late", -1),
      change("department:Production:early", 1),
      change("leadDays:agent-h2", 366),
      change("__proto__", 1),
      lead,
    ])
      expect(() => applyAssistant(site, [lead, invalid])).toThrow();
    expect(JSON.stringify(site)).toBe(before);
  });

  it("preserves measured provenance and accepts explicit correction of an assistant assumption", () => {
    const site = werkSite();
    const update = change(cycle, ...triangular);
    const proposal = applyAssistant(site, [{ ...update, assumption: true }]);
    const correction = applyAssistant(proposal, [update]);
    expect(h1(correction).uncertainty?.cycle.origin).toBe("expert");
    const measured = h1(correction).uncertainty!.cycle;
    measured.origin = "measured";
    measured.note = "Validated source";
    expect(applyAssistant(correction, [update])).toBe(correction);
    expect(applyAssistant(correction, [{ ...update, assumption: true }])).toBe(
      correction,
    );
    const variable = assistantTargets(correction).find((t) => t.id === cycle)!;
    expect(variable.current).toContain("Measured");
    expect(variable.current).not.toContain("Validated source");
  });

  it("uses only the nominal cycle when planning, then samples once per actual operation", () => {
    const { site, plan, options } = fixture();
    site.planner = {
      minutes: 30,
      sequence: "due",
      recovery: "fixed",
      reviewMinutes: 5,
    };
    const updated = applyAssistant(site, [
      { ...change(cycle, ...triangular), assumption: true },
    ]);
    expect(h1(updated).uncertainty?.cycle?.origin).toBe("assumption");
    const events: string[] = [];
    bindDraws(
      updated,
      42,
      { [cycleId]: { kind: "empirical", origin: "measured", params: [540] } },
      undefined,
      {
        record: (key, id) => {
          if (key === cycleId) events.push(id);
        },
      },
    );
    const scheduled = scheduleRules(updated, [plan], options);
    expect(scheduled.targets.find((t) => t.step === "mix")?.duration).toBe(
      480 + 25,
    );
    expect(events).toHaveLength(0);
    const run = simulateWeek(updated, plan, options);
    expect(events).toEqual(["A01-1"]);
    expect(run.lots[0].batchEnd! - run.lots[0].start!).toBe(540 + 25);
    expect(mixerCycle(h1(updated))?.minutes).toBe(480);
  });

  it.each([false, true])(
    "reserves extra production operators only for deep cleaning, shifts=%s",
    (shifts) => {
      const { site, plan, options } = fixture();
      site.shiftPolicy = {
        ...defaultShiftPolicy(),
        enabled: shifts,
        relief: false,
        walkMinutes: 0,
        handoverMinutes: 0,
      };
      const updated = applyAssistant(site, [change(cleaning, 3)]);
      const catalog = distributionCatalog(updated);
      const id = cellKey("M2", "cleaning", "H1", "H2", 3);
      expect(catalog.find((v) => v.id === id)?.inactive).toBeUndefined();
      expect(
        catalog.find((v) => v.id === cellKey("M2", "cleaning", "H1", "H2", 2))
          ?.inactive,
      ).toBeTruthy();
      bindDraws(updated, 4, {
        [id]: { kind: "empirical", params: [37], origin: "measured" },
      });
      const result = simulateWeek(updated, plan, options);
      const setup = result.events.filter(
        (e) => e.assetId === "M2" && e.kind === "setup",
      );
      const time = (people: number) =>
        setup
          .filter((e) => e.crew?.length === people)
          .reduce((sum, e) => sum + e.end - e.start, 0);
      expect(time(2)).toBe(25);
      expect(time(3)).toBe(37);
      expect(
        result.events
          .filter((e) => e.assetId === "M2" && e.kind === "work")
          .every((e) => (e.crew?.length ?? 0) <= 2),
      ).toBe(true);
      expect(result.lots[1].batchEnd).toBeDefined();
    },
  );

  it("rechecks the separate qualified cleaning window instead of treating future outages as plan inputs", () => {
    const { site, options } = fixture();
    const updated = applyAssistant(site, [change(cleaning, 3)]);
    const machine = mixer(updated);
    const early = updated.people
      .filter((p) => p.shift === "Früh" && p.skills.includes("M2"))
      .slice(2);
    updated.people = updated.people.filter((p) => !early.includes(p));
    const previous = { resin: "H2", lotId: "earlier" };
    const job = {
      machine,
      recipe: h1(updated),
      resin: "H1",
      lot: { id: "next" },
    };
    const matrix = changeTime(job, previous, 0, paperRolls([]));
    expect(matrix.resinCleaning).toMatchObject({ people: 3, minutes: 56 });
    expect(fitsMixerSlot(updated, options, job, previous, 0, 800)).toBe(false);
    expect(
      fitsMixerSlot(updated, options, job, previous, 0, 480 + 56 + 445),
    ).toBe(true);
    expect(
      changeTime(job, { ...previous, resin: "H1" }, 0, paperRolls([])).setup,
    ).toBe(10);
    // No shift can now handle a different resin. Same-resin work remains
    // feasible and must not trigger the additional cleaning requirement.
    updated.people = updated.people.filter((p) => p.shift === "Früh");
    expect(fitsMixerSlot(updated, options, job, previous, 0, 3_000)).toBe(
      false,
    );
    expect(
      fitsMixerSlot(
        updated,
        options,
        job,
        { ...previous, resin: "H1" },
        0,
        480,
      ),
    ).toBe(true);
  });

  it("replays ordinary engine 10 files and rejects disguised engine 11 settings", () => {
    const study = fixture();
    useLegacyResinPacks(study.site);
    const old = (site: Site) =>
      JSON.stringify({
        ...JSON.parse(serializeStudy({ ...study, site })),
        engine: 10,
      });
    expect(parseStudy(old(study.site)).site.name).toBe(study.site.name);
    const input = { baseline: study, variant: study };
    const form = createExperiment(input, 1);
    const archive = JSON.parse(
      saveExperiment({ input, form, period: { weeks: 1, backlog: false } }),
    );
    archive.engine = archive.baseline.engine = archive.variant.engine = 10;
    expect(openExperiment(JSON.stringify(archive)).form).toEqual(form);
    Object.assign(archive.form.inputs, fixedRanges);
    archive.form.choices[cycleId] = {
      kind: "triangular",
      params: triangular,
      origin: "expert",
    };
    expect(() => openExperiment(JSON.stringify(archive))).toThrow(
      /newer experiment/,
    );
    for (const edit of [change(cleaning, 2), change(cycle, ...triangular)]) {
      const site = applyAssistant(study.site, [edit]);
      expect(() => parseStudy(old(site))).toThrow(/newer production week/);
      expect(parseStudy(serializeStudy({ ...study, site })).site.name).toBe(
        site.name,
      );
    }
  });
});
