import { describe, expect, it } from "vitest";
import {
  compatible,
  normalizeDocument,
  routesAvailable,
} from "./project-model";
import { standardWeek } from "./week-defaults";
import { WEEK, type WeekOrder } from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";
import {
  parseStudy,
  serializeStudy,
  validPlan,
  type WeekStudy,
} from "./week-study";

function fixture(stage: "delivery" | "receiving" | "resin"): WeekStudy {
  const site = weekExample();
  const route = weekRoutes(site).routes[0];
  site.workflows = [
    {
      id: "receipt",
      name: "Receiving",
      productId: route.upper.product.id,
      graph: {
        groups: [{ id: "checks", name: "Checks" }],
        blocks: [
          {
            id: "test",
            groupId: "checks",
            name: "Test",
            kind: "activity",
            minutes: 5,
          },
          { id: "release", groupId: "checks", name: "Release", kind: "event" },
        ],
        edges: [{ from: "test", to: "release" }],
      },
    },
  ];
  const order: WeekOrder = {
    id: "A1",
    routeId: stage === "delivery" ? "" : route.id,
    batches: 1,
    release: 0,
    due: WEEK,
    priority: 1,
    process: {
      stage,
      modelId: "receipt",
      releaseId: "release",
      seed: 7,
      ...(stage === "receiving"
        ? { groupId: "checks", deliveryId: "M-001" }
        : {}),
    },
  };
  return {
    site,
    plan: { orders: [order], campaign: 1 },
    options: standardWeek(),
  };
}

describe("Weekly model bindings", () => {
  it.each(["delivery", "receiving", "resin"] as const)(
    "keeps %s settings on cloud normalization and study round trips",
    (stage) => {
      const { site, plan, options } = fixture(stage);
      const saved = normalizeDocument({ site, study: { plan, options } });
      expect(saved.study?.plan).toEqual(plan);
      expect(compatible(saved.site, saved.study!)).toBe(true);
      const file = serializeStudy({ site, plan, options });
      expect(parseStudy(file).plan).toEqual(plan);
      expect(serializeStudy(parseStudy(file))).toEqual(file);
    },
  );

  it("keeps stale drafts repairable but blocks stale study exports and publication", () => {
    const { site, plan, options } = fixture("receiving");
    for (const change of [
      { modelId: "gone" },
      { groupId: "gone" },
      { releaseId: "gone" },
    ]) {
      const stale = structuredClone(plan);
      Object.assign(stale.orders[0].process!, change);
      const saved = normalizeDocument({
        site,
        study: { plan: stale, options },
      });
      expect(saved.study?.plan).toEqual(stale);
      expect(routesAvailable(site, saved.study!)).toBe(true);
      expect(compatible(site, saved.study!)).toBe(false);
      expect(() => serializeStudy({ site, plan: stale, options })).toThrow(
        /weekly process/,
      );
    }
  });

  it("preserves a group output through reordered connections and rejects a rewired exit", () => {
    const study = fixture("receiving");
    const graph = study.site.workflows![0].graph;
    graph.blocks.push(
      { id: "stock", name: "Stock", kind: "event" },
      { id: "log", name: "Journal", kind: "event" },
    );
    graph.edges.push({ from: "release", to: "stock" });
    const releaseId = 'out:["release","stock",null]';
    study.plan.orders[0].process!.releaseId = releaseId;
    graph.edges.unshift({ from: "test", to: "log" });
    const loaded = parseStudy(serializeStudy(study));
    expect(loaded.plan.orders[0].process!.releaseId).toBe(releaseId);
    graph.edges.pop();
    expect(() => serializeStudy(study)).toThrow(/weekly process/);
  });

  it("rejects ambiguous order types, unsafe identifiers and stored results", () => {
    const { plan } = fixture("delivery");
    const first = plan.orders[0];
    for (const invalid of [
      { routeId: "mix" },
      { target: 42 },
      { filmM: 1 },
      { tapeM: 1 },
      { process: undefined },
      { process: null },
      { process: [] },
      ...[
        { stage: "unknown" },
        { stage: "resin" },
        { stage: "receiving" },
        { groupId: " " },
        { modelId: "" },
        { releaseId: 42 },
        { seed: 0 },
        { seed: 1.2 },
        { seed: 2147483648 },
        { deliveryId: "M1" },
        { result: { released: true } },
      ].map((change) => ({ process: { ...first.process, ...change } })),
    ]) {
      expect(validPlan({ ...plan, orders: [{ ...first, ...invalid }] })).toBe(
        false,
      );
    }
    const receipt = fixture("receiving").plan;
    for (const id of ["", "invalid code", "@", "a".repeat(65)]) {
      receipt.orders[0].process!.deliveryId = id;
      expect(validPlan(receipt)).toBe(false);
    }
  });
});
