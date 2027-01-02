import { describe, expect, it } from "vitest";
import { inspectionAgeDays, testsAt } from "./inspection-triggers";
import { campusSite } from "./campus";
import {
  containersPerSlot,
  deliveryLeadDays,
  inspectionTrigger,
  materialType,
} from "./material-policy";
import {
  materialUses,
  removeMaterial,
  saveMaterial,
  validMaterials,
} from "./materials";
import { withoutAsset } from "./model";
import { streamItems } from "./flows";
import { simulateBatch } from "./batch-engine";
import { defaultSupport } from "./support";
import { productionModel } from "./werk-process";
import { simulateProcess } from "./process-v7";
import { trialTimings } from "./process-week";
import {
  activeProductionSample,
  resolvedSample,
  validInspection,
} from "./sample-plan";
import { parseProject } from "./storage";
import { SupportRuntime } from "./support-runtime";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { weekRoutes } from "./week-routes";

describe("Material policies", () => {
  it("classifies legacy outputs and supplies, keeping explicit overrides", () => {
    const site = campusSite();
    const get = (id: string) => site.materials!.find((m) => m.id === id)!;
    expect(materialType(site, get("base"))).toBe("raw");
    expect(materialType(site, get("paper-lower"))).toBe("consumable");
    expect(materialType(site, get("wrap"))).toBe("consumable");
    expect(materialType(site, get("h1"))).toBe("wip");
    expect(materialType(site, get("h1-a-c-slit"))).toBe("finished");
    expect(materialType(site, get("h4"))).toBe("finished");
    expect(
      materialType(site, { ...get("base"), materialType: "consumable" }),
    ).toBe("consumable");
    expect(inspectionTrigger(site, get("base"))).toBe("receipt");
    expect(inspectionTrigger(site, get("h1"))).toBe("production");
    expect(deliveryLeadDays(site, get("h1"))).toBeUndefined();
    expect(deliveryLeadDays(site, get("base"))).toBe(10);
    expect(
      deliveryLeadDays(site, { ...get("paper"), deliveryLeadDays: 0 }),
    ).toBe(0);
    expect(containersPerSlot(get("h4"))).toBe(2);
    expect(containersPerSlot(get("base")) * get("base").quantity).toBe(400);
    expect(containersPerSlot(get("add")) * get("add").quantity).toBe(250);
  });
  it("round-trips an order-level requirement, packing and delivery policy", () => {
    const site = campusSite();
    const base = site.materials!.find((m) => m.id === "base")!;
    const edited = {
      ...base,
      materialType: "consumable" as const,
      containersPerSlot: 4,
      deliveryLeadDays: 3,
      supplierLeadHours: 16,
      purchaseReviewHours: 4,
      inspection: {
        ...base.inspection!,
        trigger: "receipt" as const,
        frequency: "order" as const,
      },
    };
    const updated = saveMaterial(site, edited);
    expect(
      parseProject(JSON.stringify(updated)).materials?.find(
        (m) => m.id === "base",
      ),
    ).toMatchObject(edited);
    for (const patch of [
      { containersPerSlot: 0 },
      { containersPerSlot: 1.5 },
      { deliveryLeadDays: -1 },
      { deliveryLeadDays: 366 },
      { supplierLeadHours: -1 },
      { supplierLeadHours: 1.5 },
      { purchaseReviewHours: 8761 },
      { materialType: "wip" as const },
      { materialType: "finished" as const },
    ]) {
      expect(validMaterials(saveMaterial(site, { ...edited, ...patch }))).toBe(
        false,
      );
    }
    expect(validInspection({ ...edited.inspection, frequency: "roll" })).toBe(
      false,
    );
  });
  it("reuses a receiving test across batches in one order only", () => {
    const site = campusSite();
    const base = site.materials!.find((m) => m.id === "base")!;
    const mixer = site.assets.find((a) => a.id === "M1")!.recipes![0];
    const recipe = {
      ...mixer,
      inputs: mixer.inputs.filter((i) => i.materialId === base.id),
    };
    base.inspection!.frequency = "order";
    base.inspection!.trigger = "receipt";
    const support = new SupportRuntime(site);
    support.prepareMixer(recipe, 0, "A-1", "A");
    support.prepareMixer(recipe, 0, "A-2", "A");
    support.prepareMixer(recipe, 0, "B-1", "B");
    expect(support.summary().intakeTests).toBe(2);
    base.inspection!.trigger = "production";
    support.prepareMixer(recipe, 0, "C-1", "C");
    expect(support.summary().intakeTests).toBe(2);
  });
  it("schedules a production test for each order or each lot and honours the receipt trigger", () => {
    const site = campusSite();
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.product.id === "h1-a-c" && r.upper.mixer.id === "M1",
    )!;
    const test = route.upper.material.inspection!;
    const order = {
      id: "A",
      routeId: route.id,
      batches: 2,
      priority: 1,
      release: 0,
      due: WEEK,
    };
    const run = () =>
      simulateWeek(
        site,
        { orders: [order, { ...order, id: "B", batches: 1 }], campaign: 1 },
        standardWeek(),
      ).events.filter((e) => e.kind === "lab" && e.label === "Test · M1");
    test.trigger = "production";
    expect(run()).toHaveLength(3);
    test.frequency = "order";
    expect(run()).toHaveLength(2);
    test.trigger = "receipt";
    expect(run()).toHaveLength(0);
    delete test.trigger;
    test.triggers = ["receipt", "production", "dispatch", "age"];
    test.agePercent = 75;
    test.shelfLifeDays = 60;
    expect(run()).toHaveLength(2);
    expect(testsAt(test, "receipt")).toBe(true);
    expect(inspectionAgeDays(test)).toBe(45);
    expect(validInspection(test)).toBe(true);
    expect(
      parseProject(JSON.stringify(site)).materials?.some(
        (m) => m.inspection?.triggers?.length === 4,
      ),
    ).toBe(true);
    for (const invalid of [
      { agePercent: 0 },
      { agePercent: 101 },
      { shelfLifeDays: -1 },
      { triggers: ["age", "age"] },
      { trigger: "receipt" },
      { triggers: [] },
      { triggers: ["unknown"] },
      { triggers: ["production"] },
    ]) {
      expect(validInspection({ ...test, ...invalid } as typeof test)).toBe(
        false,
      );
    }
    test.triggers = ["age", "dispatch"];
    expect(testsAt(test, "receipt")).toBe(false);
    expect(run()).toHaveLength(0);
  });

  it("keeps a receipt-only route usable without a production lab, including rework and generated flows", () => {
    const site = withoutAsset(campusSite(), "lab");
    for (const m of site.materials!)
      if (m.inspection) m.inspection.trigger = "receipt";
    site.support = defaultSupport();
    site.support.rework.daily = 1;
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.product.id === "h1-a-c" && r.upper.mixer.id === "M1",
    )!;
    expect(route).toBeDefined();
    const { upper } = route;
    expect(resolvedSample(site, upper.mixStep)).toBeDefined();
    expect(activeProductionSample(site, upper.mixStep)).toBeUndefined();
    expect(upper.sample).toBeUndefined();
    const batch = simulateBatch(upper, { verdict: "reject", slots: 10 });
    expect(batch.status).toBe("complete");
    expect(batch.labEnd).toBeUndefined();
    const graph = productionModel(site, route);
    expect(graph.blocks.some((b) => b.id.endsWith("Test"))).toBe(false);
    expect(
      simulateProcess(site, graph, {
        productId: upper.product.id,
        crewLimit: 4,
      }).complete,
    ).toBe(true);
    const plan = {
      campaign: 1,
      orders: [
        {
          id: "A",
          routeId: route.id,
          batches: 1,
          priority: 1,
          release: 0,
          due: WEEK,
        },
      ],
    };
    const timings = trialTimings(
      site,
      { id: "w1", name: "Flow", routeId: route.id, graph },
      plan,
    );
    expect(timings?.trial.samples.size).toBe(0);
    const result = simulateWeek(site, plan, {
      ...standardWeek(),
      production24: true,
    });
    expect(result.issues).toEqual([]);
    expect(result.lots[0].status).toBe("complete");
    expect(result.support!.reworkCompleted).toBeGreaterThan(0);
    expect(
      result.events.some((e) => e.kind === "lab" || e.kind === "sample"),
    ).toBe(false);
  });

  it("suppresses inactive sample handoffs and restores the original plan on reactivation", () => {
    const site = campusSite();
    const { upper } = weekRoutes(site).routes[0];
    const handoffs = () =>
      streamItems(upper.product, site).filter(
        (item) => item.sampleStepId === upper.mixStep.id,
      );
    const before = handoffs();
    expect(before.length).toBeGreaterThan(0);
    upper.material.inspection!.trigger = "receipt";
    expect(handoffs()).toEqual([]);
    upper.material.inspection!.trigger = "production";
    expect(handoffs()).toEqual(before);
  });

  it("protects catalogue materials referenced only in a reused process block", () => {
    const site = campusSite();
    const m = {
      ...site.materials![0],
      id: "only-in-block",
      name: "Interlayer",
    };
    site.materials!.push(m);
    site.workflows = [
      {
        id: "w1",
        name: "Deliver",
        graph: {
          blocks: [
            {
              kind: "transport",
              id: "move",
              name: "Move roll",
              materialId: m.id,
              from: "F1",
              to: "T1",
              minutes: 3,
            },
          ],
          groups: [],
          edges: [],
        },
      },
    ];
    expect(materialUses(site, m.id)).toEqual([
      "Deliver · Process block · Move roll",
    ]);
    expect(removeMaterial(site, m.id)).toBe(site);
    site.workflows = [];
    expect(removeMaterial(site, m.id).materials).not.toContain(m);
  });
});
