import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import type { InventoryPolicy } from "./inventory-policy";
import { materialFlow } from "./material-flow";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess, simulateProcess } from "./process-v7-runtime";

function trial(review: number, supplier: number) {
  const { site } = baselineV7Study();
  const base = site.materials!.find((m) => m.id === "base")!;
  base.purchaseReviewHours = review;
  base.supplierLeadHours = supplier;
  const graph = materialFlow(site, site.products[0]);
  Object.assign(
    graph.blocks.find((b) => b.flowRole === "inventory")!,
    {
      materialId: "base",
      to: "stock",
      amount: 125,
    },
  );
  const lab = graph.blocks.find((b) => b.outcomes)!;
  lab.minutes = lab.maxMinutes = 30;
  lab.outcomes!.forEach((r, i) => (r.probability = i ? 0 : 100));
  const policy: InventoryPolicy = {
    materialId: "base",
    locationId: "stock",
    modelId: "goods",
    groupId: "receiving",
    releaseId: "putaway",
    inventoryId: "inventory",
    opening: 0,
  };
  site.inventory = [policy];
  graph.blocks.push({
    id: "approval",
    groupId: "flow",
    kind: "activity",
    name: "Purchase approval",
    minutes: 120,
    people: 1,
  });
  graph.edges.find((e) => e.from === "open" && e.when === "no")!.to =
    "approval";
  graph.edges.push({ from: "approval", to: "purchase", kind: "information" });
  const run = () => {
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(result.complete).toBe(true);
    return (block: string) => result.steps.find((s) => s.blockId === block)!;
  };
  return { site, policy, graph, run };
}

describe("Standalone purchasing trial", () => {
  it.each([
    // review window, supplier time, unexpected delay (hours), expected arrival (minutes)
    [0, 0, 0, 120],
    [0, 0, 3, 180],
    [4, 0, 0, 240],
    [4, 16, 0, 1200],
    [1, 16, 0, 1080],
    [0, 16, 3, 1260],
    [4, 16, 3, 1380],
  ])(
    "runs %i h of review allowance and %i h of supplier lead with %i h delay",
    (review, supplier, delay, arrival) => {
      const { policy, run } = trial(review, supplier);
      policy.delayHours = delay;
      const step = run();
      expect(step("approval").end).toBe(120);
      expect(step("await")).toMatchObject({ start: 120, end: arrival });
      if (review || supplier)
        expect(step("await").reason).toContain(
          "Supplier commitment at " + Math.max(120, review * 60) + " min",
        );
      expect(step("receipt").start).toBe(arrival);
      expect(step("issue").end).toBe(arrival + 65);
    },
  );
  it("uses confirmed dates and released opening stock without purchasing again", () => {
    const { policy, run } = trial(4, 16);
    policy.confirmed = [{ id: "po", arrival: 75, quantity: 125 }];
    policy.delayHours = 1;
    const supplier = run();
    expect(supplier("approval").state).toBe("skipped");
    expect(supplier("receipt").start).toBe(135);
    policy.opening = 125;
    const stored = run();
    expect(stored("await").state).toBe("skipped");
    expect(stored("issue").end).toBe(15);
  });
  it("waits for the later of a partial confirmation and the new purchase", () => {
    const { policy, run } = trial(1, 2);
    policy.confirmed = [{ id: "po", arrival: 60, quantity: 100 }];
    policy.delayHours = 1;
    expect(run()("receipt").start).toBe(300);
    policy.confirmed[0].arrival = 400;
    expect(run()("receipt").start).toBe(460);
  });
  it("leaves calendar-backed purchasing to the weekly receipt path", () => {
    const { site, graph } = trial(4, 16);
    const process = createScheduledProcess(
      site,
      graph,
      {},
      processResources(site, graph, {}),
    );
    let next = 0;
    while (Number.isFinite(next)) next = process.advance(next);
    process.stop();
    expect(process.result.issues).toEqual([]);
    expect(
      process.result.steps.find((s) => s.blockId === "receipt")!.start,
    ).toBe(120);
  });
});
