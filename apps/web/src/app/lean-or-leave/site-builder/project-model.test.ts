import { it, expect } from "vitest";
import { weekExample, weekRoutes } from "./week-routes";
import { standardWeek, weekPlan } from "./week-defaults";
import {
  codedSite,
  compatible,
  normalizeDocument,
  differences,
} from "./project-model";
import { makeDemo, parseDemo } from "./project-demo";
import { withExampleSources } from "./intake-provenance";
function example() {
  const site = withExampleSources(weekExample());
  return {
    site,
    study: { plan: weekPlan(weekRoutes(site).routes), options: standardWeek() },
  };
}
it("keeps codes unique and unchanged when a roster is reordered", () => {
  const { site } = example();
  site.people[0] = { ...site.people[0], name: "Private holder", id: "P002" };
  site.people[1] = { ...site.people[1], name: "Private holder", id: "private" };
  const saved = codedSite(site);
  expect(new Set(saved.people.map((p) => p.id)).size).toBe(site.people.length);
  expect(saved.people[0].name).toBe("P002");
  expect(saved.people[1].id).not.toBe("P002");
  expect(saved.people.every((p) => p.name === p.id)).toBe(true);
  expect(codedSite({ ...saved, people: saved.people.slice(1) }).people).toEqual(
    saved.people.slice(1),
  );
});
it("compares JSONB values without depending on key order and keeps outdated plans editable", () => {
  const doc = normalizeDocument(example());
  const roundtrip = JSON.parse(JSON.stringify(doc), (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).reverse())
      : v,
  );
  expect(differences(doc, roundtrip)).toEqual([]);
  roundtrip.study.plan.orders[0].routeId = "retired";
  const old = normalizeDocument(roundtrip);
  expect(compatible(old.site, old.study!)).toBe(false);
  expect(differences(doc, roundtrip)).toHaveLength(1);
  expect(() => makeDemo(old, false, true)).toThrow();
});
it("requires two separate opt-ins and limits the public model to safe values", () => {
  const doc = example();
  doc.site.name = "CONFIDENTIAL";
  doc.site.assets[0].name = "CONFIDENTIAL";
  const summary = makeDemo(doc, false, false);
  expect(summary.assets).toEqual([]);
  expect(summary.area).toBeUndefined();
  expect(summary.quality).toBe(0);
  const full = makeDemo(doc, true, true);
  expect(full.area).toBeGreaterThan(0);
  expect(full.assets.every((a) => a.x % 5 === 0 && a.width % 5 === 0)).toBe(
    true,
  );
  expect(JSON.stringify(full)).not.toContain("CONFIDENTIAL");
  expect(parseDemo({ ...full, document: doc })).toEqual(full);
  expect(() =>
    parseDemo({ ...full, assets: [{ ...full.assets[0], x: 12 }] }),
  ).toThrow();
  expect(() =>
    parseDemo({
      ...full,
      assets: [{ ...full.assets[0], kind: "hidden name" }],
    }),
  ).toThrow();
});

it("validates the visible week, demand and independent private comparison, including roster codes", () => {
  const { site, study } = example();
  const period = { weeks: 6, week: 4, demand: "repeat" };
  const pinned = {
    ...study,
    site: { ...site, name: "Reference" },
    options: { ...study.options, lab24: !study.options.lab24 },
  };
  const doc = { site, study: { ...study, period, pinned } };
  const restored = normalizeDocument(JSON.parse(JSON.stringify(doc)));
  expect(restored.study?.period).toEqual(period);
  expect(restored.study?.pinned?.options).toEqual(pinned.options);
  expect(
    restored.study?.pinned?.site.people.every((p) => p.name === p.id),
  ).toBe(true);
  expect(restored.site.name).not.toEqual("Reference");
  expect(normalizeDocument(restored)).toEqual(restored);
  for (const patch of [
    { week: 0 },
    { week: 7 },
    { weeks: 2, week: 1 },
    { weeks: 53 },
    { demand: "unavailable" },
  ]) {
    expect(() =>
      normalizeDocument({
        site,
        study: { ...study, period: { ...period, ...patch } },
      }),
    ).toThrow("planning horizon");
  }
  expect(() =>
    normalizeDocument({
      site,
      study: { ...study, pinned: { ...pinned, plan: {} } },
    }),
  ).toThrow("pinned comparison");
});
