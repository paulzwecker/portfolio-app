import { describe, expect, it } from "vitest";
import { componentCatalog } from "./component-catalog";
import { groupTrial } from "./group-trial";
import type { InventoryPolicy } from "./inventory-policy";
import { layoutGraph, projectGraph } from "./v7-editor-layout";
import {
  materialConnectionProposal,
  materialBlock,
  materialChain,
  materialFlow,
} from "./material-flow";
import { addFragment } from "./process-library";
import { reachedHold } from "./process-ports";
import {
  isProcessGraph,
  simulateProcess,
  validateProcess,
  type ProcessGraph,
} from "./process-v7";
import { inspectProcess } from "./week-process";
import { weekRoutes } from "./week-routes";
import { productionModel } from "./werk-process";
import { werkSite } from "./werk-v7";

function fixture(patch: Partial<InventoryPolicy> = {}) {
  const site = werkSite();
  const product = site.products.find((p) => p.id === "h1-a-c")!;
  const graph = materialFlow(site, product);
  const model = {
    id: "flow",
    name: "Material flow",
    productId: product.id,
    graph,
  };
  site.workflows = [model];
  const inventory = graph.blocks.find((b) => b.flowRole === "inventory")!;
  inventory.amount = 250;
  const policy = {
    materialId: inventory.materialId!,
    locationId: inventory.to!,
    modelId: model.id,
    groupId: "receiving",
    releaseId: "",
    inventoryId: inventory.id,
    ...patch,
  };
  site.inventory = [policy];
  function run(outcome = 0) {
    const test = graph.blocks.find((b) => b.outcomes)!;
    const trial = simulateProcess(site, graph, {
      productId: product.id,
      forcedOutcomes: { [test.id]: test.outcomes![outcome].id },
    });
    expect(trial.issues).toEqual([]);
    expect(trial.complete).toBe(true);
    return {
      trial,
      step: (id: string) => trial.steps.find((s) => s.blockId === id)!,
    };
  }
  return { site, product, graph, inventory, run };
}

describe("Material flow in the process editor", () => {
  it("uses the material store, its stock and the selected recipe in a copied starter", () => {
    const { site, product, graph, inventory, run } = fixture({ opening: 300 });
    expect(inventory.materialId).toBe("base");
    expect(inventory.to).toBe("stock");
    delete inventory.amount;
    const { step } = run();
    const demand = product.steps
      .flatMap((s) => s.inputs)
      .find((i) => i.materialId === "base")!.amount;
    expect(step("demand").reason).toContain(demand + " kg");
    expect(step("available").outcome).toBe("yes");
    expect(step("receipt").state).toBe("skipped");
    expect(step("purchase").state).toBe("skipped");
    expect(step("issue").state).toBe("done");
    const items = componentCatalog(site, product, graph).flatMap(
      (s) => s.items,
    );
    const part = items.find((i) => i.name === "Material flow")!.part();
    const copy = addFragment(graph, part)!.graph;
    const second = copy.blocks.find(
      (b) => b.flowRole === "inventory" && b !== inventory,
    )!;
    expect(materialChain(copy, second.id).receiving?.id).not.toEqual(
      "receiving",
    );
    expect(materialChain(copy, "inventory").receiving?.id).toBe("receiving");
    expect(validateProcess(site, copy)).toEqual([]);
    expect(
      simulateProcess(site, copy).steps.find(
        (s) => s.blockId === materialChain(copy, second.id).pick?.id,
      ),
    ).toBeDefined();
  });

  it("waits for delayed confirmations and buys only the uncovered remainder in whole drums", () => {
    const confirmed = [
      { id: "PO-1", quantity: 75, arrival: 30 },
      { id: "PO-2", quantity: 100, arrival: 80 },
    ];
    const { run } = fixture({ opening: 100, confirmed, delayHours: 2 });
    const { step } = run();
    expect(step("available").outcome).toBe("no");
    expect(step("open").outcome).toBe("yes");
    expect(step("purchase").state).toBe("skipped");
    expect(step("receipt").start).toBe(200);
    expect(step("pick").start).toBe(step("putaway").end);
    const short = fixture({ opening: 20, confirmed, delayHours: 1 }).run();
    expect(short.step("open").outcome).toBe("no");
    expect(short.step("purchase").reason).toBe("1 × 200 kg");
    expect(short.step("receipt").start).toBe(140);
    expect(short.step("issue").reason).toContain("250 kg");
  });

  it("has exactly one releasable port after putaway and prevents a failed delivery from reaching production", () => {
    const { site, graph, run } = fixture();
    const result = inspectProcess(site, {
      stage: "receiving",
      modelId: "flow",
      groupId: "receiving",
      releaseId: "",
    });
    expect(result.issues).toEqual([]);
    expect(result.exits.filter((e) => !e.hold)).toHaveLength(1);
    expect(result.exits.find((e) => e.hold)?.name).toBe("Quarantine lot");
    const check = groupTrial(graph, "receiving");
    expect(
      check.graph.edges.some(
        (e) => e.from === "putaway" && e.to === check.outputs[0].id,
      ),
    ).toBe(true);
    const { step, trial } = run(1);
    expect(reachedHold(graph, trial)?.id).toBe("quarantine");
    expect(step("putaway").state).toBe("skipped");
    expect(step("ready").state).toBe("skipped");
  });

  it("links all material branches at the mixer and cannot bypass a hold via cleaning", () => {
    const { site, graph, product } = fixture();
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.product.id === product.id && r.upper.mixer.id === "M1",
    )!;
    const original = productionModel(site, route);
    function connect(model: ProcessGraph) {
      const isolated = addFragment(model, graph)!.graph;
      const inventory = isolated.blocks
        .slice(model.blocks.length)
        .find((b) => b.flowRole === "inventory")!;
      const chain = materialChain(isolated, inventory.id);
      const review = materialConnectionProposal(
        isolated,
        site,
        inventory.id,
        inventory.materialId!,
      )!;
      expect(review.add).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ from: "planned", to: chain.order!.id }),
          expect.objectContaining({ from: "order", to: chain.released!.id }),
        ]),
      );
      expect(isolated.edges).toHaveLength(
        model.edges.length + graph.edges.length,
      );
      expect(
        isolated.edges.some(
          (e) => e.to === chain.order!.id || e.from === chain.ready!.id,
        ),
      ).toBe(false);
      return { ...isolated, edges: review.edges };
    }
    const once = connect(original);
    const twice = connect(once);
    const tests = twice.blocks.filter((b) => b.outcomes);
    expect(tests).toHaveLength(2);
    const check = (held: boolean) =>
      simulateProcess(site, twice, {
        productId: product.id,
        forcedOutcomes: Object.fromEntries(
          tests.map((b, i) => [b.id, b.outcomes![held ? i : 0].id]),
        ),
      });
    const failed = check(true);
    expect(failed.issues).toEqual([]);
    const task = (id: string) => failed.steps.find((s) => s.blockId === id)!;
    expect(task("clean").state).toBe("done");
    expect(task("request").state).toBe("skipped");
    expect(task("mix").state).toBe("skipped");
    const success = check(false);
    expect(success.issues).toEqual([]);
    expect(success.steps.find((s) => s.blockId === "mix")?.state).toBe("done");
    const end = twice.blocks
      .filter((b) => b.flowRole === "ready")
      .map((b) => success.steps.find((s) => s.blockId === b.id)!.end!);
    expect(success.steps.find((s) => s.blockId === "request")?.start).toBe(
      Math.max(...end),
    );
    expect(original.edges).not.toEqual(once.edges);
  });

  it("schedules demand before a delayed release but keeps picking behind both prerequisites", () => {
    const { site, graph, product } = fixture({ opening: 10000 });
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.product.id === product.id,
    )!;
    const isolated = addFragment(productionModel(site, route), graph)!.graph;
    const inventory = isolated.blocks.find((b) => b.flowRole === "inventory")!;
    const chain = materialChain(isolated, inventory.id);
    const proposal = materialConnectionProposal(
      isolated,
      site,
      inventory.id,
      "base",
    )!;
    expect(proposal.separateRelease).toBe(true);
    const approved = { ...isolated, edges: proposal.edges };
    approved.edges.find(
      (e) => e.from === "planned" && e.to === "order",
    )!.minutes = 5000;
    const test = approved.blocks.find((b) => b.outcomes)!;
    const result = simulateProcess(site, approved, {
      productId: product.id,
      forcedOutcomes: { [test.id]: test.outcomes![0].id },
    });
    expect(result.issues).toEqual([]);
    const task = (id: string) => result.steps.find((s) => s.blockId === id)!;
    expect(task(chain.order!.id).end!).toBeLessThan(task("order").start!);
    expect(task(chain.pick!.id).start!).toBeGreaterThanOrEqual(
      task("order").end!,
    );
    expect(task(chain.pick!.id).start!).toBeGreaterThanOrEqual(
      task(approved.blocks.find((b) => b.flowRole === "reserve")!.id).end!,
    );
    const legacy = {
      ...isolated,
      blocks: isolated.blocks.filter((b) => b.id !== "planned"),
      edges: isolated.edges.filter((e) => e.from !== "planned"),
    };
    const previous = materialConnectionProposal(
      legacy,
      site,
      inventory.id,
      "base",
    )!;
    expect(previous.separateRelease).toBe(false);
    expect(
      previous.add.some((e) => e.from === "order" && e.to === chain.order!.id),
    ).toBe(true);
    expect(previous.add.some((e) => e.to === chain.released!.id)).toBe(false);
  });

  it("displays material prerequisites upstream and follows the actual consuming recipe on a material change", () => {
    const { site, product, graph } = fixture();
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.product.id === product.id && r.upper.mixer.id === "M2",
    )!;
    const original = productionModel(site, route);
    const stock = graph.blocks.find((b) => b.flowRole === "inventory")!;
    stock.materialId = "paper";
    delete stock.amount;
    const isolated = addFragment(original, graph)!.graph;
    const inventory = isolated.blocks.find((b) => b.flowRole === "inventory")!;
    const added = {
      ...isolated,
      edges: materialConnectionProposal(isolated, site, inventory.id, "paper")!
        .edges,
    };
    const ready = added.blocks.find((b) => b.flowRole === "ready")!;
    const targets = (g: ProcessGraph) =>
      g.edges.filter((e) => e.from === ready.id).map((e) => e.to);
    expect(targets(added)).toEqual(["upper"]);
    site.workflows = [
      { id: "comet", name: product.name, routeId: route.id, graph: added },
    ];
    inventory.materialId = "base";
    const review = materialConnectionProposal(
      added,
      site,
      inventory.id,
      "base",
      "comet",
    )!;
    expect(review.remove.map((e) => e.to)).toEqual(["upper"]);
    expect(targets(added)).toEqual(["upper"]);
    const mixed = { ...added, edges: review.edges };
    expect(targets(mixed)).toEqual(["request", "ready"]);
    const layout = layoutGraph(projectGraph(mixed), 1200);
    expect(layout.points.get("g:" + inventory.groupId)!.y).toBeLessThan(
      layout.points.get("g:resin")!.y,
    );
    const trial = simulateProcess(site, mixed, { productId: product.id });
    const demand = mixed.blocks.find((b) => b.flowRole === "demand")!;
    expect(trial.steps.find((t) => t.blockId === demand.id)?.reason).toContain(
      route.upper.mixRecipe.inputs.find((i) => i.materialId === "base")!
        .amount + " kg",
    );
    inventory.materialId = "c";
    const tape = {
      ...mixed,
      edges: materialConnectionProposal(
        mixed,
        site,
        inventory.id,
        "c",
        "comet",
      )!.edges,
    };
    expect(targets(tape)).toEqual(["tape"]);
    tape.edges.find((e) => e.from === ready.id)!.minutes = 8;
    inventory.materialId = "base";
    expect(
      materialConnectionProposal(tape, site, inventory.id, "base", "comet"),
    ).toBeUndefined();
  });

  it("compares reorder point to free quantities", () => {
    const { site, graph } = fixture({ opening: 280 });
    const gate = materialBlock("reorder", site);
    graph.blocks.push(
      { ...gate, groupId: "flow", value: "275" },
      { id: "short", name: "Order", kind: "event" },
      { id: "ok", name: "Enough", kind: "event" },
    );
    graph.edges.push(
      { from: gate.id, to: "short", when: "yes" },
      { from: gate.id, to: "ok", when: "no" },
    );
    const trial = simulateProcess(site, graph);
    expect(trial.issues).toEqual([]);
    expect(trial.steps.find((s) => s.blockId === "ok")!.state).toBe("done");
  });

  it("rejects malformed or ambiguous material rules before a trial", () => {
    const { site, graph, inventory } = fixture();
    for (const change of [
      { flowRole: "wrong" },
      { flowRole: "ready" },
      { amount: -1 },
      { amount: Infinity },
    ])
      expect(
        isProcessGraph({ ...graph, blocks: [{ ...inventory, ...change }] }),
      ).toBe(false);
    const rule = materialBlock("reorder", site);
    const test: ProcessGraph = { groups: [], edges: [], blocks: [rule] };
    expect(validateProcess(site, test).join(" ")).toContain("single Inventory");
    inventory.to = "M1";
    expect(validateProcess(site, graph).join(" ")).toContain(
      "storage location",
    );
  });
});
