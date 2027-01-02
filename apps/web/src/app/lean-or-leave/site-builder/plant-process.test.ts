import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { describe, expect, it } from "vitest";
import { plantSchedule, plantScope, currentScenario } from "./plant-process";
import { refreshRouteDefaults } from "./process-board";
import { isProcessGraph, validateProcess } from "./process-v7";
import { exampleScenario } from "./week-defaults";
import { weekRoutes } from "./week-routes";
import { werkSite } from "./werk-v7";
import { planningEvents } from "./werk-process";
import { readStudy, serializeStudy } from "./week-study";
import { recipeFor } from "./recipes";

describe("The plant view uses the editable plan", () => {
  it("previews the original mixer slots without reading future disruptions or persisting proposals", () => {
    const site = werkSite();
    site.planner = {
      sequence: "due",
      minutes: 30,
      recovery: "review",
      reviewMinutes: 5,
    };
    const scenario = currentScenario(site, exampleScenario(site));
    const plan = structuredClone(scenario.plan);
    const data = plantSchedule(site, scenario);
    const first = data.orders.find((o) => o.id === "A01")!;
    expect(first.mixerSlots).toHaveLength(first.order.batches);
    expect(first.mixerSlots[0]).toMatchObject({
      lotId: "A01-1",
      assetId: "M1",
      manual: false,
    });
    expect(first.mixerSlots[0].at).toBeGreaterThanOrEqual(30);
    expect(first.plannedEnd).toBeGreaterThan(first.mixerSlots[0].at);
    const following = plantSchedule(site, {
      ...scenario,
      options: {
        ...scenario.options,
        outageAsset: "M1",
        outageStart: 20,
        outageMinutes: 180,
        receiptDelayHours: 120,
      },
    });
    expect(following.orders).toEqual(data.orders);
    expect(scenario.plan).toEqual(plan);
    const urgent = plantSchedule(site, {
      ...scenario,
      plan: {
        ...plan,
        orders: [
          {
            ...plan.orders[0],
            release: 0,
            due: 10,
            bookings: [{ assetId: "M1", batch: 1, step: "mix", at: 240 }],
          },
        ],
      },
    });
    expect(urgent.orders[0].mixerSlots[0]).toMatchObject({
      manual: true,
      at: 240,
    });
    expect(urgent.orders[0].plannedEnd).toBeGreaterThan(urgent.orders[0].due);
  });
  it("allocates across products once and filters without freeing reservations", () => {
    const site = werkSite();
    const scenario = currentScenario(site, exampleScenario(site));
    const before = structuredClone(site);
    const data = plantSchedule(site, scenario);
    const all = plantScope(data);
    const selection = plantScope(data, "h1-a-c");
    expect(data.issues).toEqual([]);
    expect(selection.orders.length).toBeGreaterThan(0);
    expect(selection.orders.length).toBeLessThan(all.orders.length);
    expect(selection.allocations).toBeGreaterThan(0);
    expect(selection.orders.every((o) => all.orders.includes(o))).toBe(true);
    expect(selection.lots.every((l) => all.lots.includes(l))).toBe(true);
    expect(site).toEqual(before);
    expect(
      plantSchedule(site, {
        ...scenario,
        options: { ...scenario.options, receiptDelayHours: 120 },
      }),
    ).toEqual(data);
    const order = scenario.plan.orders[0];
    const changed = plantSchedule(site, {
      ...scenario,
      plan: {
        ...scenario.plan,
        orders: [{ ...order, release: 300, due: 8800 }],
      },
    });
    expect(changed.orders).toHaveLength(1);
    expect(changed.orders[0]).toMatchObject({ release: 300, due: 8800 });
    expect(changed.orders[0].reservations.every((r) => r.need >= 300)).toBe(
      true,
    );
  });
  it("handles old route templates without rewriting study snapshots or authored events", () => {
    const site = werkSite();
    useLegacyResinPacks(site);
    const graph = site.workflows![0].graph;
    const blocks = graph.blocks;
    const entry = blocks.find((b) => b.id === "order")!;
    expect(blocks.find((b) => b.id === "planned")?.groupId).toBeUndefined();
    expect(entry.groupId).toBeUndefined();
    // Generated lab services keep their department when a user adds manual labour.
    const lab = blocks.filter((b) => /Schedule$|Test$|Report$/.test(b.id));
    expect(lab.length).toBeGreaterThan(0);
    expect(lab.every((b) => b.owner === "Lab")).toBe(true);
    graph.blocks = blocks.filter((b) => b.id !== "planned");
    Object.assign(entry, { name: "Schedule order", groupId: "prep" });
    delete entry.owner;
    graph.edges = graph.edges.filter((e) => e.from !== "planned");
    const file = JSON.parse(
      serializeStudy({ site, ...currentScenario(site, exampleScenario(site)) }),
    );
    const previous = readStudy(JSON.stringify({ ...file, engine: 7 }));
    expect(previous.engine).toBe(7);
    const upgraded = planningEvents(site);
    const fresh = upgraded.workflows![0].graph;
    expect(isProcessGraph(fresh)).toBe(true);
    expect(validateProcess(upgraded, fresh)).toEqual([]);
    expect(fresh.edges).toContainEqual(
      expect.objectContaining({ from: "planned", to: "order" }),
    );
    expect(fresh.blocks.find((b) => b.id === "order")?.groupId).toBeUndefined();
    expect(planningEvents(upgraded)).toBe(upgraded);
    expect(
      previous.study.site.workflows![0].graph.blocks.some(
        (b) => b.id === "planned",
      ),
    ).toBe(false);
    entry.name = "Start mixing";
    expect(planningEvents(site)).toBe(site);
  });
  it("updates inherited recipe times and staffing, preserving an explicit experiment", () => {
    const site = werkSite();
    const changed = structuredClone(site);
    const model = changed.workflows![0];
    const route = weekRoutes(changed).routes.find(
      (r) => r.id === model.routeId,
    )!;
    const mixer = changed.assets.find((a) => a.id === route.upper.mixer.id)!;
    const recipe = recipeFor(
      mixer,
      route.upper.product.id,
      route.upper.mixStep.id,
    )!;
    const block = model.graph.blocks.find((b) => b.id === "mix")!;
    const original = block.states![0].minutes;
    recipe.phases[0].minutes += 45;
    mixer.crew++;
    const refreshed = refreshRouteDefaults(
      site,
      changed,
    ).workflows![0].graph.blocks.find((b) => b.id === "mix")!;
    expect(refreshed.states![0].minutes).toBe(original + 45);
    expect(refreshed.people).toBe(mixer.crew);
    block.states![0].minutes = original + 105;
    expect(
      refreshRouteDefaults(site, changed).workflows![0].graph.blocks.find(
        (b) => b.id === "mix",
      )!.states![0].minutes,
    ).toBe(original + 105);
    const scenario = currentScenario(site, exampleScenario(site));
    const id = route.id;
    scenario.plan.orders = [{ ...scenario.plan.orders[0], routeId: id }];
    const removed = {
      ...site,
      assets: site.assets.filter((a) => a.id !== mixer.id),
    };
    expect(plantSchedule(removed, scenario).issues.join(" ")).toContain(
      "route",
    );
  });
});
