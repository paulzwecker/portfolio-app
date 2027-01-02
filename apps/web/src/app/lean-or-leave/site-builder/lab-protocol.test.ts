import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { processJob } from "./week-process-runtime";
import { weekExample, weekRoutes } from "./week-routes";
import { simulateProcess } from "./process-v7";
import { trialTimings } from "./process-week";
import { productionModel } from "./werk-process";
import type { LabWork } from "./model";
import { departmentStaff } from "./department-staff";
import { labExample } from "./lab-example";
import {
  automaticInspection,
  exampleInspectionSteps,
  exampleLabWork,
  validLabWork,
} from "./lab-protocol";
import {
  activeProductionSample,
  staffedSample,
  withLabWork,
} from "./sample-plan";
import { simulateWeek } from "./week-engine";
import { parseStudy, serializeStudy, type WeekStudy } from "./week-study";

function run({ site, plan, options }: WeekStudy) {
  const result = simulateWeek(site, plan, options);
  expect(result.issues).toEqual([]);
  return result;
}

function calendar(slots: number) {
  const site = weekExample();
  site.departmentStaff = {
    ...departmentStaff(site),
    Lab: { Früh: 1, Spät: 0, Nacht: 1 },
  };
  const lab = site.assets.find((a) => a.kind === "lab")!;
  lab.capacity = 2;
  const options = { ...standardWeek(), labSlots: slots };
  const result = simulateWeek(site, { campaign: 1, orders: [] }, options);
  const cal = new WeekCalendar(site, options, result, 1, 1200);
  const releases = new Map<string, number>();
  function add(id: string, at: number, work?: LabWork) {
    cal.at(at, () => {
      cal.inspect(
        processJob(id, "Test"),
        lab,
        30,
        id,
        () => releases.set(id, cal.now),
        work,
        "film",
        id,
      );
    });
  }
  return { cal, events: result.events, releases, add };
}

describe("Lab protocols", () => {
  it("uses the same shift positions even with spare benches and exposes the new bench queue", () => {
    const staffed = { people: 1, preparation: 0, review: 0, attended: true };
    const run = (slots: number, work: LabWork) => {
      const fixture = calendar(slots);
      fixture.add("first", 0, work);
      fixture.add("second", 0, work);
      fixture.cal.run();
      return fixture;
    };
    const manual = run(2, staffed);
    expect(manual.releases.get("second")).toBe(60);
    expect(manual.events.find((e) => e.kind === "staff")).toMatchObject({
      start: 0,
      end: 30,
      itemId: "second",
    });
    const automatic = run(2, exampleLabWork);
    expect(automatic.releases.get("second")).toBe(45);
    expect(automatic.events.find((e) => e.kind === "staff")).toMatchObject({
      start: 0,
      end: 5,
    });
    const constrained = run(1, exampleLabWork);
    expect(constrained.releases.get("second")).toBe(70);
    expect(constrained.events.find((e) => e.kind === "wait")).toMatchObject({
      start: 10,
      end: 35,
      service: "lab",
    });
  });

  it("allows automatic work to cross an unstaffed shift, frees the bench before review and pauses attended tests", () => {
    const automatic = calendar(1);
    automatic.add("first", 470, exampleLabWork);
    automatic.add("other", 480);
    automatic.cal.run();
    expect(automatic.releases.get("first")).toBe(965);
    expect(automatic.releases.get("other")).toBe(535);
    expect(
      automatic.events.find(
        (e) => e.blockId === "lab-review" && e.kind === "staff",
      ),
    ).toMatchObject({ start: 505, end: 960 });
    const manual = calendar(1);
    manual.add("first", 470, { ...exampleLabWork, attended: true });
    manual.add("other", 480);
    manual.cal.run();
    expect(manual.releases.get("first")).toBe(990);
    expect(manual.releases.get("other")).toBe(1015);
    expect(
      manual.events.find((e) => e.blockId === "inspect" && e.kind === "staff"),
    ).toMatchObject({ start: 480, end: 960 });
  });

  it("uses the same 150–210 min range, splitting off prep and review without booking the bench", () => {
    const study = withLabWork(
      labExample(baselineV7Study(), automaticInspection),
      exampleLabWork,
    );
    const { blocks, edges, start, release } = exampleInspectionSteps(
      "lab",
      automaticInspection,
    );
    expect([start, release]).toEqual(["lab-prep", "lab-review"]);
    expect(edges).toHaveLength(2);
    expect(blocks.map((b) => [b.minutes, b.assetId, b.people])).toEqual([
      [15, undefined, 1],
      [150, "lab", 0],
      [15, undefined, 1],
    ]);
    expect(blocks[1].durationDistribution).toEqual({
      kind: "triangular",
      params: [120, 150, 180],
      origin: "assumption",
    });
    const result = run(study);
    expect(result.lots.some((l) => l.process?.released)).toBe(true);
    const busy = new Map<string, number>();
    const lab = result.events
      .filter((e) => e.processOwner === "Lab")
      .sort((a, b) => a.start - b.start);
    expect(lab.some((e) => e.processStage === "receiving")).toBe(true);
    expect(lab.some((e) => e.processStage === "resin")).toBe(true);
    for (const e of lab) {
      for (const key of [
        ...(e.crew ?? []),
        ...(e.resource ? [e.resource] : []),
      ]) {
        expect(e.start).toBeGreaterThanOrEqual(busy.get(key) ?? 0);
        busy.set(key, e.end);
      }
    }
    expect(result.events.find((e) => e.blockId === "inspect")?.crew).toEqual(
      [],
    );
    expect(
      result.events.find((e) => e.blockId === "lab-review" && e.kind === "work")
        ?.crew,
    ).toHaveLength(1);
  });

  it("shares Lab people and benches with production without creating a receiving process", () => {
    const study = withLabWork(baselineV7Study(), exampleLabWork);
    const result = run(study);
    expect(result.lots.some((l) => l.process)).toBe(false);
    const lab = result.events.filter((e) => e.processOwner === "Lab");
    expect(new Set(lab.map((e) => e.processStage))).toEqual(
      new Set(["resin", "film", "tape", "slit"]),
    );
    expect(
      lab
        .filter((e) => e.kind === "work")
        .every((e) => e.crew?.length === 1 && !e.resource),
    ).toBe(true);
    expect(
      lab
        .filter((e) => e.kind === "lab")
        .every((e) => e.resource && !e.crew?.length),
    ).toBe(true);
  });

  it("does not use production operators when the Lab is unstaffed", () => {
    const study = withLabWork(baselineV7Study(), exampleLabWork);
    study.site.departmentStaff = {
      ...departmentStaff(study.site),
      Lab: { Früh: 0, Spät: 0, Nacht: 0 },
    };
    const result = run(study);
    expect(
      result.events.some((e) => e.processOwner === "Lab" && e.kind === "staff"),
    ).toBe(true);
    expect(
      result.events.some(
        (e) =>
          e.processOwner === "Lab" && e.kind !== "staff" && e.kind !== "closed",
      ),
    ).toBe(false);
  });

  it("uses the same steps in a generated product graph and its timing trial", () => {
    const { site, plan } = withLabWork(baselineV7Study(), exampleLabWork);
    const route = weekRoutes(site).routes.find(
      (r) => r.id === plan.orders[0].routeId,
    )!;
    const graph = productionModel(site, route);
    const result = simulateProcess(site, graph, {
      productId: route.upper.product.id,
      crewLimit: 4,
    });
    expect(result.issues).toEqual([]);
    expect(result.complete).toBe(true);
    const review = graph.blocks.find((b) => b.id === "resinQcReview")!;
    expect(review.people).toBe(1);
    review.minutes = 12;
    const trial = trialTimings(
      site,
      { id: "test", name: "Test", routeId: route.id, graph },
      plan,
    )!;
    expect(
      trial.trial.samples.get(route.upper.mixStep.id)?.labWork?.review,
    ).toBe(12);
    expect(route.upper.mixStep.sample?.labWork?.review).toBe(5);
  });

  it("preserves material defaults, station-only sites and explicit staff settings on save", () => {
    const original = baselineV7Study();
    useLegacyResinPacks(original.site);
    const study = withLabWork(original, exampleLabWork);
    const locate = (s: WeekStudy) =>
      s.site.products
        .flatMap((p) => p.steps)
        .find((step) => activeProductionSample(s.site, step))!;
    const originalStep = locate(original);
    expect(staffedSample(original.site, originalStep)).toBe(false);
    const next = withLabWork(study, automaticInspection);
    expect(locate(next).sample).toEqual({
      ...originalStep.sample,
      labWork: exampleLabWork,
    });
    const text = serializeStudy(next);
    expect(locate(parseStudy(text)).sample?.labWork).toEqual(exampleLabWork);
    expect(() =>
      parseStudy(JSON.stringify({ ...JSON.parse(text), engine: 11 })),
    ).toThrow(/newer/);
    expect(validLabWork({ ...automaticInspection, people: -2 })).toBe(false);
    expect(
      validLabWork({ ...automaticInspection, review: 0, preparation: 0 }),
    ).toBe(false);
    expect(() =>
      exampleInspectionSteps("lab", { ...automaticInspection, review: 145 }),
    ).toThrow();
  });
});
