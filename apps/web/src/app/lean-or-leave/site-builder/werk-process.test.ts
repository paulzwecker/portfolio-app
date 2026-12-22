import { describe, it, expect } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { simulateProcess } from "./process-v7";
import { trialTimings } from "./process-week";
import { normalizeDocument } from "./project-model";
import { linkedBlocks, productionModel } from "./werk-process";
import { werkSite } from "./werk-v7";
import { weekRoutes } from "./week-routes";
import { simulateWeek } from "./week-engine";
import { serializeStudy, parseStudy } from "./week-study";

describe("Das Werk V7", () => {
  it("runs each approved route through tempering and through the direct supply path", () => {
    const site = werkSite();
    const routes = weekRoutes(site).routes;
    expect(routes.length).toBeGreaterThan(50);
    for (const route of routes) {
      const graph = productionModel(site, route);
      for (const warm of [false, true]) {
        const result = simulateProcess(site, graph, {
          productId: route.upper.product.id,
          crewLimit: 4,
          warm,
          suspect: warm,
        });
        expect(result.issues).toEqual([]);
        expect(result.complete).toBe(true);
        const done = (id: string) =>
          result.steps.find((s) => s.blockId === id)?.state === "done";
        expect([
          done("heat"),
          done("direct"),
          done("hold"),
          done("send"),
        ]).toEqual([warm, !warm, warm, !warm]);
      }
    }
  });
  it("reuses one training graph across two products and three crew sizes", () => {
    const site = werkSite();
    const model = site.workflows!.find((w) => w.id === "training")!;
    const times = (productId: string) =>
      [1, 2, 3].map(
        (crewLimit) =>
          simulateProcess(site, model.graph, { productId, crewLimit }).duration,
      );
    expect(times("h1-a-g")).toEqual([15, 15, 15]);
    expect(times("h2-a-c")).toEqual([525, 505, 505]);
  });
  it("tracks physical references independently of nested groups and positions", () => {
    const site = werkSite();
    const { graph } = site.workflows![0];
    const opts = { crewLimit: 4, productId: "h2-a-c" };
    const run = simulateProcess(site, graph, opts);
    expect(run.complete).toBe(true);
    expect(linkedBlocks(graph, "M2").map((b) => b.id)).toContain("mix");
    expect(
      simulateProcess(site, graph, { ...opts, crewLimit: 2 }).complete,
    ).toBe(false);
    graph.groups.push({ id: "sub", name: "Rohstoff", parentId: "temper" });
    const heat = graph.blocks.find((b) => b.id === "heat")!;
    heat.groupId = "sub";
    heat.position = { x: 3, y: 7 };
    expect(simulateProcess(site, graph, opts)).toEqual(run);
    heat.minutes! += 15;
    expect(simulateProcess(site, graph, opts).duration).toBe(run.duration + 15);
    expect(
      simulateProcess(site, graph, { ...opts, warm: false }).duration,
    ).toBeLessThan(run.duration);
  });
  it("round trips valid work and study snapshots and rejects recursive grouping", () => {
    const study = baselineV7Study();
    const { site, plan, options } = parseStudy(serializeStudy(study));
    const data = normalizeDocument({
      site,
      study: {
        plan,
        options: {
          ...options,
          freezerSlots: undefined,
          fasterAsset: undefined,
        },
      },
    });
    expect(data.site.workflows).toEqual(site.workflows);
    expect(data.study?.options.sampleStaff).toBe(true);
    expect(() =>
      normalizeDocument({
        site,
        study: { plan, options: { ...options, freezerSlots: null } },
      }),
    ).toThrow();
    site.workflows![0].graph.groups.find((g) => g.id === "prep")!.parentId =
      "temper";
    expect(() => normalizeDocument({ site })).toThrow();
  });
  it("uses only linear timing differences on the chosen route and leaves the plan reproducible", () => {
    const { site, plan, options } = baselineV7Study();
    const model = site.workflows![0];
    const run = simulateWeek(site, plan, options);
    const original = trialTimings(site, model, plan)!;
    expect(original.changes).toEqual([]);
    expect(simulateWeek(site, plan, options, original.trial)).toEqual(run);
    const phase = model.graph.blocks.find((b) => b.id === "mix")!.states![1];
    phase.minutes += 60;
    const trial = trialTimings(site, model, plan)!;
    expect(trial.orders).toBe(2);
    expect(trial.changes).toMatchObject([
      { id: "mix", before: 505, after: 565 },
    ]);
    expect(simulateWeek(site, plan, options, trial.trial)).toMatchObject({
      area: 63000,
      onTime: 19,
    });
    expect(simulateWeek(site, plan, options)).toEqual(run);
    phase.signal = "Freigabe";
    expect(trialTimings(site, model, plan)?.changes).toEqual([]);
    expect(trialTimings(site, model, plan)?.skipped).toContain(
      "Harz herstellen",
    );
    phase.signal = undefined;
    plan.orders.find((o) => o.routeId === model.routeId)!.tapeM = 500;
    expect(trialTimings(site, model, plan)?.blocked).toBe(false);
    model.graph.blocks.find((b) => b.id === "tape")!.states![1].minutes += 10;
    expect(trialTimings(site, model, plan)?.blocked).toBe(true);
  });
  it.each([
    ["topTest", 17],
    ["master", 20],
  ] as const)("replays the changed %s once per occurrence", (id, onTime) => {
    const { site, plan, options } = baselineV7Study();
    const model = site.workflows![0];
    model.graph.blocks.find((b) => b.id === id)!.minutes! += 600;
    const timing = trialTimings(site, model, plan)!;
    expect(timing.changes).toHaveLength(1);
    expect(simulateWeek(site, plan, options, timing.trial).onTime).toBe(onTime);
  });
});
