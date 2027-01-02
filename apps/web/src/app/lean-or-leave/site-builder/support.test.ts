import { describe, expect, it } from "vitest";
import { campusSite, legacyCampus } from "./campus";
import { parseProject } from "./storage";
import { defaultSupport, supportSettings, validSupport } from "./support";
import { SupportRuntime } from "./support-runtime";
import { WeekCalendar } from "./week-calendar";
import { processJob } from "./week-process-runtime";
import { creelLabel, tapeAnswer, tapeSupplies } from "./tape-supply";
import { tapeStudy } from "./tape-supply.fixture";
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
      /Support processes/,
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
  it("uses one external operator across two stations even when a loaded station is delayed", () => {
    const { site, s, tapeRun } = fixture();
    Object.assign(s.creel, {
      slots: 2,
      operators: 1,
      lead: 0,
      minutes: 45,
      delay: 90,
      delayedStation: 1,
    });
    s.supply.travel = 10;
    const run = new SupportRuntime(site);
    expect(run.prepareTape(tapeRun(3500), 0, "a", "T1")).toBe(145);
    expect(run.prepareTape(tapeRun(3500), 0, "b", "T2")).toBe(100);
    expect(run.prepareTape(tapeRun(3500), 0, "c", "T2")).toBe(145);
    expect(run.summary().creelJobs).toMatchObject([
      {
        station: 1,
        operator: 1,
        start: 0,
        loaded: 45,
        delayMinutes: 90,
        ready: 135,
        departed: 135,
        arrived: 145,
      },
      {
        station: 2,
        operator: 1,
        start: 45,
        queueMinutes: 45,
        loaded: 90,
        delayMinutes: 0,
        ready: 90,
        arrived: 100,
      },
      {
        station: 2,
        operator: 1,
        start: 90,
        queueMinutes: 90,
        loaded: 135,
        delayMinutes: 0,
        ready: 135,
        arrived: 145,
      },
    ]);
  });
  it("can prepare a delayed load in advance in the nominal schedule", () => {
    const { site, s, tapeRun } = fixture();
    s.creel.delay = 110;
    s.supply.travel = 10;
    const run = SupportRuntime.nominal(site);
    expect(run.prepareTape(tapeRun(500), 300, "a", "T1")).toBe(315);
    expect(run.prepareTape(tapeRun(500), 310, "b", "T1")).toBe(315);
    expect(run.summary().creelLoads).toBe(1);
    expect(run.summary().creelJobs[0]).toMatchObject({
      requested: 150,
      loaded: 195,
      ready: 305,
      arrived: 315,
    });
  });
  it("includes both edges in fibre demand once per continuous tape run", () => {
    const { site, s, tapeRun } = fixture();
    s.creel.lead = 0;
    s.creel.delay = 10;
    const cal = calendar(site);
    const tape = tapeRun(1700);
    tape.web.rolls = 2;
    // 3400 good metres plus 75 m and 50 m exceed a 3500 m spool.
    const recipe = { ...tape, startupScrapM: 75, changeoverScrapM: 50 };
    expect(cal.support.prepareTape(recipe, 0, "a", "T1")).toBe(110);
    cal.run();
    const summary = cal.support.summary();
    expect(summary.creelJobs).toMatchObject([
      { loads: 2, loaded: 90, delayMinutes: 20, arrived: 110 },
    ]);
    expect(cal.result.remainders).toMatchObject([
      { materialId: "c", kept: 3475, scrap: 0 },
    ]);
  });
  it("links a delayed external load to both consumers and uses the actual fleet pickup", () => {
    const { site, s, tapeRun } = fixture();
    s.creel.delay = 90;
    s.supply.travel = 60;
    s.rework.enabled = false;
    const options = {
      ...standardWeek(),
      dynamicLogistics: true,
      logistics24: true,
    };
    const result = simulateWeek(site, plan, options);
    const cal = new WeekCalendar(site, options, result, 1);
    const tape = site.assets.find((a) => a.id === "T1")!;
    const product = site.products[0];
    const arrivals: number[] = [];
    for (const [id, at] of [
      ["a", 200],
      ["b", 220],
    ] as const) {
      const lot = processJob(id, product.id);
      cal.at(at, () =>
        cal.support.whenTapeReady(
          tapeRun(1500),
          lot,
          tape,
          product,
          cal.now,
          id + "-T1",
        )(() => arrivals.push(cal.now)),
      );
    }
    cal.run();
    const { creelJobs } = cal.support.summary();
    expect(creelJobs).toMatchObject([
      {
        slots: ["a-T1", "b-T1"],
        requested: 200,
        start: 200,
        loaded: 245,
        ready: 335,
        departed: 337,
        arrived: 399,
      },
    ]);
    expect(arrivals).toEqual([399, 399]);
    expect(creelLabel(creelJobs[0])).toContain("Shared by 2 tape runs");
    expect(result.loadedTrips).toBe(1);
    expect(result.remainders).toMatchObject([
      { materialId: "c", kept: 500, scrap: 0 },
    ]);
  });
  it("distinguishes a creeler disruption from uncovered tape delay in the explanation", () => {
    const explain = (delay: number) => {
      const { site, plan, options } = tapeStudy(undefined, delay);
      return tapeAnswer(tapeSupplies(simulateWeek(site, plan, options))[0]);
    };
    const message = explain(46);
    expect(message).toContain("Fibre delivery · 1 min late");
    expect(message).toContain(
      "Creeler 1 · 0 min queued · 45 min loading · 46 min delay",
    );
    expect(message).toContain("Dispatched Wed 23:41");
    expect(message).toContain("Delivered Thu 00:41");
    const pending = explain(9000);
    expect(pending).toContain("Station blocked");
    expect(pending).toContain("Fibre delivery Pending");
    expect(pending).not.toMatch(/Delivered|Dispatched|9000 min delay/);
  });
  it("records only observed delay and queue, with no saleable remainder from unfinished creels", () => {
    const { site, s, tapeRun } = fixture();
    Object.assign(s.creel, { slots: 1, lead: 0, delay: 180 });
    const cal = calendar(site);
    const request = cal.end - 80;
    cal.support.prepareTape(tapeRun(1000), request, "a", "T1");
    cal.support.prepareTape(tapeRun(1000), request, "b", "T2");
    cal.run();
    const summary = cal.support.summary();
    expect(summary.creelJobs).toMatchObject([
      { delayMinutes: 35, queueMinutes: 0 },
      { delayMinutes: 0, queueMinutes: 80 },
    ]);
    expect(
      summary.creelJobs.every(
        (j) => j.ready === undefined && j.arrived === undefined,
      ),
    ).toBe(true);
    expect(summary.creelJobs[1].start).toBeUndefined();
    expect(creelLabel(summary.creelJobs[1])).toContain("80 min queued");
    expect(summary.creelWait).toBe(160);
    expect(summary.events.every((e) => e.end <= cal.end)).toBe(true);
    expect(cal.result.remainders ?? []).toHaveLength(0);
  });
  it("keeps a legacy site editable without a delay and rejects invalid station assignments", () => {
    const { site, s } = fixture();
    delete s.creel.delay;
    delete s.creel.delayedStation;
    const read = parseProject(JSON.stringify(site));
    expect(supportSettings(read).creel).toMatchObject({
      delay: 0,
      delayedStation: 0,
    });
    expect(read.support?.creel.delay).toBeUndefined();
    for (const patch of [
      { delay: -1 },
      { delay: 1.5 },
      { delayedStation: 3 },
      { delayedStation: 0.5 },
    ]) {
      expect(validSupport({ ...s, creel: { ...s.creel, ...patch } })).toBe(
        false,
      );
    }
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
    expect(invalid.issues.join(" ")).toMatch(/fit in one shift/);
    expect(invalid.support).toMatchObject({
      reworkCompleted: 0,
      reworkShifts: 0,
    });
  });
});
