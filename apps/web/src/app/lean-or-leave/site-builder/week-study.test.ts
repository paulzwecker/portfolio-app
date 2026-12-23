import { describe, expect, it } from "vitest";
import { standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";
import { MAX_STUDY_BYTES, parseStudy, serializeStudy } from "./week-study";

function fixture() {
  const site = weekExample();
  const plan = weekPlan(weekRoutes(site).routes);
  const options = {
    ...standardWeek(),
    bypass: true,
    crewBonus: 1,
    freezerSlots: 21,
    thawSlots: 16,
    vehicles: 2,
    fasterAsset: "F2",
  };
  return { site, plan, options };
}

describe("versioned week studies", () => {
  it("recreates the week using only the snapshot and anonymous crew codes", () => {
    const study = fixture();
    study.site.people[0].assignment = study.site.people[0].skills[0];
    study.site.people[0].name = "Private name";
    study.site.people[0].id = "personal identifier";
    const original = structuredClone(study);
    const json = serializeStudy(study);
    expect(json).not.toContain("Private name");
    expect(json).not.toContain("personal identifier");
    expect(JSON.parse(json)).toMatchObject({ schema: 4, engine: 4 });
    const loaded = parseStudy(json);
    expect(loaded.plan).toEqual(study.plan);
    expect(loaded.options).toEqual(study.options);
    expect(loaded.site.people[0]).toMatchObject({
      id: "P001",
      name: "P001",
      skills: study.site.people[0].skills,
      shift: study.site.people[0].shift,
      assignment: study.site.people[0].assignment,
    });
    expect(serializeStudy(loaded)).toEqual(json);
    const a = simulateWeek(study.site, study.plan, study.options);
    const b = simulateWeek(loaded.site, loaded.plan, loaded.options);
    expect(a.area).toBeGreaterThan(0);
    expect(b.lots).toEqual(a.lots);
    expect(b.area).toBe(a.area);
    loaded.site.assets[0].name = "Independent copy";
    expect(study).toEqual(original);
  });

  it("distinguishes a study from a plant, a stale engine, stored KPIs or an oversized transfer", () => {
    const s = fixture();
    const data = JSON.parse(serializeStudy(s));
    for (const bad of [
      s.site,
      null,
      [],
      { ...data, schema: 5 },
      { ...data, engine: 3 },
      { ...data, result: { area: 1000000 } },
      { ...data, site: { assets: [] } },
    ]) {
      expect(() => parseStudy(JSON.stringify(bad))).toThrow(
        /production week file/,
      );
    }
    expect(() => parseStudy("invalid")).toThrow(/JSON/);
    expect(() => parseStudy("ä".repeat(MAX_STUDY_BYTES / 2 + 1))).toThrow(
      /2 MB/,
    );
  });

  it("rejects orders with unknown routes, duplicates, impossible dates, excess quantities or injected fields", () => {
    const data = JSON.parse(serializeStudy(fixture()));
    const first = data.plan.orders[0];
    const over = Array.from({ length: 7 }, (_, i) => ({
      ...first,
      id: "A0" + i,
      batches: 8,
    }));
    const invalid = [
      [],
      [first, first],
      over,
      ...[
        { id: " " },
        { routeId: "missing" },
        { batches: 9 },
        { priority: 0 },
        { due: WEEK + 1 },
        { release: -1 },
        { release: 1, due: 1 },
        { due: 1.5 },
        { extra: 42 },
      ].map((change) => [{ ...first, ...change }]),
    ];
    for (const orders of invalid) {
      expect(() =>
        parseStudy(JSON.stringify({ ...data, plan: { ...data.plan, orders } })),
      ).toThrow(/weekly plan/);
    }
    data.plan.campaign = 0;
    expect(() => parseStudy(JSON.stringify(data))).toThrow(/weekly plan/);
  });

  it("uses the same settings contract on import and export", () => {
    const s = fixture();
    const data = JSON.parse(serializeStudy(s));
    for (const invalid of [
      { vehicles: 0 },
      { logistics24: "true" },
      { bypass: undefined },
      { labSlots: 201 },
      { returnMinutes: 1.5 },
      { coldMinutes: -1 },
      { freezerSlots: null },
      { crewBonus: 31 },
      { thawSlots: 0 },
      { width: 2 },
      { fasterAsset: "unknown" },
      { fasterAsset: "lab" },
      { packaging: "other" },
      { unknown: 1 },
    ]) {
      expect(() =>
        parseStudy(
          JSON.stringify({ ...data, options: { ...s.options, ...invalid } }),
        ),
      ).toThrow(/experiment settings/);
    }
    expect(() =>
      serializeStudy({ ...s, options: { ...s.options, vehicleSlots: 0 } }),
    ).toThrow(/experiment settings/);
  });

  it("cannot reference a route removed from the attached plant", () => {
    const data = JSON.parse(serializeStudy(fixture()));
    data.site.products[0].flows = [];
    expect(() => parseStudy(JSON.stringify(data))).toThrow(/approved routes/);
  });
});
