import { describe, expect, it } from "vitest";
import { campusSite, legacyCampus } from "./campus";
import { parseProject } from "./storage";
import { defaultSupport, supportSettings, validSupport } from "./support";
import { SupportRuntime } from "./support-runtime";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";

const plan = { orders: [], campaign: 1 };
function fixture() {
  const site = campusSite();
  const s = defaultSupport();
  site.support = s;
  s.supply.travel = 0;
  s.supply.returnMinutes = 0;
  const mixer = site.assets.find((a) => a.id === "M1")!.recipes![0];
  const tape = site.assets
    .find((a) => a.id === "T1")!
    .recipes!.find((r) => r.inputs.some((i) => i.materialId === "c"))!;
  const tapeRun = (lengthM: number, fibre = "c") => ({
    ...tape,
    web: { ...tape.web!, lengthM, rolls: 1 },
    inputs: tape.inputs.map((i) =>
      i.materialId === "c" ? { ...i, materialId: fibre } : i,
    ),
  });
  return { site, s, mixer, tapeRun };
}
function calendar(site: ReturnType<typeof campusSite>) {
  const result = simulateWeek(
    { ...site, support: { ...defaultSupport(), enabled: false } },
    plan,
    standardWeek(),
  );
  return new WeekCalendar(
    site,
    { ...standardWeek(), production24: true },
    result,
    1,
  );
}

describe("Supporting processes", () => {
  it("preserves production-only projects and round trips V6 settings with validation", () => {
    const old = legacyCampus();
    expect(supportSettings(old).enabled).toBe(false);
    expect(
      new SupportRuntime(old).prepareMixer(
        old.assets.find((a) => a.id === "M1")!.recipes![0],
        55,
        "a",
      ),
    ).toBe(55);
    expect(supportSettings(campusSite()).enabled).toBe(true);
    const { site, s } = fixture();
    s.oven.slots = 9;
    expect(parseProject(JSON.stringify(site)).support).toEqual(s);
    s.oven.slots = 0;
    expect(() => parseProject(JSON.stringify(site))).toThrow(
      /Unterstützende Prozesse/,
    );
    expect(
      validSupport({
        ...defaultSupport(),
        rework: { ...s.rework, source: "mixer" as "both" },
      }),
    ).toBe(false);
  });
  it("heats only relevant ingredients, separates operator time and oven slots, and uses preparation lead time", () => {
    const { site, s, mixer } = fixture();
    s.intake.enabled = false;
    s.oven.lead = 0;
    s.oven.slots = 1;
    const one = new SupportRuntime(site);
    expect(one.prepareMixer(mixer, 0, "a")).toBe(500);
    expect(one.prepareMixer(mixer, 0, "b")).toBe(1000);
    expect(one.summary()).toMatchObject({ ovenLoads: 2, ovenWait: 1500 });
    s.oven.slots = 2;
    s.oven.operators = 1;
    const two = new SupportRuntime(site);
    expect(two.prepareMixer(mixer, 0, "a")).toBe(500);
    expect(two.prepareMixer(mixer, 0, "b")).toBe(510);
    s.oven.lead = 600;
    expect(new SupportRuntime(site).prepareMixer(mixer, 0, "a")).toBe(0);
    site.materials!.find((m) => m.id === "base-b")!.warm = 12;
    expect(new SupportRuntime(site).prepareMixer(mixer, 0, "a")).toBe(140);
  });
  it("tests each new delivery lot once and waits for both notification and transport", () => {
    const { site, s, mixer } = fixture();
    s.oven.lead = 0;
    s.oven.enabled = false;
    s.intake.batchesPerLot = 2;
    s.intake.notice = 45;
    const single = { ...mixer, inputs: mixer.inputs.slice(0, 1) };
    const test = site.materials!.find(
      (m) => m.id === single.inputs[0].materialId,
    )!.inspection!;
    const expected =
      test.sampling +
      45 +
      s.intake.scheduling +
      test.measurement +
      s.intake.feedback;
    const run = new SupportRuntime(site);
    expect(run.prepareMixer(single, 0, "a")).toBe(expected);
    expect(run.prepareMixer(single, 0, "b")).toBe(expected);
    expect(run.summary().intakeTests).toBe(1);
    run.prepareMixer(single, 120, "c");
    expect(run.summary().intakeTests).toBe(2);
  });
  it("reserves the shared supply vehicle in actual time order despite advance mixer bookings", () => {
    const { site, s, mixer, tapeRun } = fixture();
    s.intake.enabled = false;
    s.oven.lead = 0;
    s.oven.enabled = false;
    s.supply = { travel: 60, returnMinutes: 15, vehicles: 1 };
    s.creel.lead = 0;
    const run = new SupportRuntime(site);
    expect(run.prepareMixer(mixer, 800, "a")).toBe(860);
    expect(run.prepareTape(tapeRun(900), 0, "b", "T1")).toBe(105);
    expect(run.prepareTape(tapeRun(900), 0, "c", "T2")).toBe(180);
  });
  it("uses a single creel across runs, books fibre offcuts when changing and settles stocks only once", () => {
    const { site, s, tapeRun } = fixture();
    s.rework.enabled = false;
    s.creel.lead = 0;
    site.materials!.find((m) => m.id === "c")!.minRest = 200;
    const cal = calendar(site);
    const run = cal.support;
    expect(run.prepareTape(tapeRun(1000), 0, "a", "T1")).toBe(45);
    expect(run.prepareTape(tapeRun(1000), 50, "b", "T1")).toBe(50);
    expect(run.prepareTape(tapeRun(1400), 100, "c", "T1")).toBe(100);
    expect(cal.result.remainders).toEqual([
      { materialId: "c", unit: "m", scrap: 100, kept: 0 },
    ]);
    expect(run.prepareTape(tapeRun(1000), 110, "d", "T1")).toBe(155);
    run.prepareTape(tapeRun(1000, "g"), 200, "e", "T1");
    expect(cal.result.remainders![0].kept).toBe(2500);
    cal.run();
    expect(run.summary().creelLoads).toBe(3);
    run.summary();
    expect(cal.result.remainders![1]).toEqual({
      materialId: "g",
      unit: "m",
      kept: 2500,
      scrap: 0,
    });
  });
  it("keeps qualified operators for an entire booked shift and shares them outside it", () => {
    const { site, s } = fixture();
    const crew = site.people.filter(
      (p) => p.shift === "Spät" && p.skills.includes("U2"),
    );
    crew.forEach((p) => p.skills.push("T1"));
    const { support } = calendar(site);
    expect(support.workersForShift(site.people, 479)).toHaveLength(
      site.people.length,
    );
    expect(support.workersForShift(site.people, 480)).toHaveLength(
      site.people.length - 2,
    );
    expect(support.workersForShift(site.people, 959)).toHaveLength(
      site.people.length - 2,
    );
    expect(support.workersForShift(site.people, 960)).toHaveLength(
      site.people.length,
    );
    expect(support.summary()).toMatchObject({
      reworkShifts: 7,
      reworkPersonHours: 112,
    });
    s.rework.enabled = false;
    const off = calendar(site).support;
    expect(off.workersForShift(site.people, 480)).toHaveLength(
      site.people.length,
    );
    expect(
      off.summary().freePersonHours - support.summary().freePersonHours,
    ).toBe(112);
  });
  it("carries rework through week boundaries without adding sales or duplicating production", () => {
    const { site, s } = fixture();
    const options = {
      ...standardWeek(),
      production24: true,
      logistics24: true,
      lab24: true,
    };
    const run = simulatePeriod(site, [plan, plan], options);
    expect(run.issues).toEqual([]);
    expect(run.support!.reworkPlanned).toBe(56);
    expect(run.support!.reworkCompleted).toBeGreaterThan(28);
    expect(run.area + run.saleKg).toBe(0);
    expect(
      run.events.some(
        (e) => e.kind === "work" && e.start > WEEK && e.assetId === "U2",
      ),
    ).toBe(true);
    s.rework.processing = 480;
    const invalid = simulateWeek(site, plan, options);
    expect(invalid.issues.join(" ")).toMatch(/Schicht passen/);
    expect(invalid.support).toMatchObject({
      reworkCompleted: 0,
      reworkShifts: 0,
    });
  });
});
