import { materialFlow } from "./material-flow";
import { materialTrial, type ReceiptChoices } from "./material-trial";
import { addInspectionGate } from "./receipt-rule";
import { trialFacts, trialFields } from "./trial-reads";
import { describe, expect, it } from "vitest";
import { departmentStaff } from "./department-staff";
import { groupTrial } from "./group-trial";
import { dataKeys, type DataKey, type ProcessFacts } from "./process-data";
import { linkBlocks, outputs, canConnect, missingInput } from "./process-ports";
import {
  isProcessGraph,
  simulateProcess,
  validateProcess,
  type ProcessGraph,
  type ProcessResult,
} from "./process-v7";
import { createScheduledProcess } from "./process-v7-runtime";
import { processResources } from "./process-v7-resources";
import {
  definitionOf,
  linkSource,
  projectInstance,
  validLinks,
} from "./shared-process";
import { werkSite } from "./werk-v7";

const site = werkSite();
function gate(
  left: DataKey = "inventory",
  right: DataKey | number = "demand",
): ProcessGraph {
  const graph: ProcessGraph = {
    groups: [],
    blocks: [
      { id: "a", name: "First", kind: "activity", read: left },
      {
        id: "gate",
        name: "Enough?",
        kind: "decision",
        predicate: {
          operator: "gte",
          value: typeof right === "number" ? right : undefined,
        },
      },
      { id: "yes", name: "Release", kind: "activity", minutes: 5 },
      { id: "no", name: "Hold", kind: "message", hold: true },
    ],
    edges: [
      { from: "a", to: "gate", kind: "information" },
      { from: "gate", to: "yes", when: "yes" },
      { from: "gate", to: "no", when: "no" },
    ],
  };
  if (typeof right !== "number") {
    graph.blocks.push({
      id: "b",
      name: "Second",
      kind: "activity",
      read: right,
    });
    graph.edges.push({ from: "b", to: "gate", kind: "information" });
  }
  return graph;
}
const step = (run: ProcessResult, id: string) =>
  run.steps.find((s) => s.blockId === id)!;
const amount: ProcessFacts = { inventory: 15, demand: 10, unit: "kg" };
const ok = <T>(x: T | string) => {
  if (typeof x === "string") throw new Error(x);
  return x;
};

describe("Executable process values", () => {
  it("uses the ledger's decimal tolerance without rounding tiny orders down to zero", () => {
    const coverage = (inventory: number, demand: number) =>
      step(
        simulateProcess(site, gate(), {
          facts: { inventory, demand, unit: "kg" },
        }),
        "gate",
      ).outcome;
    expect(coverage(0.3, 0.1 + 0.2)).toBe("yes");
    expect(coverage(0, 1e-20)).toBe("no");
  });

  it("uses the current material, stock and BOM unless the instance supplies live values", () => {
    const current = werkSite();
    const product = current.products.find((p) => p.id === "h1-a-c")!;
    const graph = gate();
    for (const block of graph.blocks) if (block.read) block.materialId = "base";
    current.inventory = [
      {
        materialId: "base",
        locationId: "stock",
        modelId: "goods",
        groupId: "receipt",
        releaseId: "go",
        opening: 100,
      },
    ];
    const row = product.steps
      .flatMap((s) => s.inputs)
      .find((r) => r.materialId === "base")!;
    row.amount = 105;
    const run = (facts?: ProcessFacts) =>
      simulateProcess(current, graph, { productId: product.id, facts });
    expect(run().issues).toEqual([]);
    expect(step(run(), "gate")).toMatchObject({
      outcome: "no",
      reason: "100 kg ≥ 105 kg · No",
    });
    current.inventory[0].opening = 105;
    expect(step(run(), "gate").outcome).toBe("yes");
    row.amount = 120;
    expect(step(run(), "gate").outcome).toBe("no");
    expect(step(run(amount), "gate").outcome).toBe("yes");
    row.unit = "pcs";
    expect(run().issues.join()).toContain("bill of materials unit");
  });

  it("follows operand order independently of completion time, block names and storage roundtrips", () => {
    const graph = gate();
    graph.edges[0].minutes = 23;
    graph.blocks[0].name = "Any user label";
    graph.blocks.reverse();
    const model = JSON.parse(JSON.stringify(graph));
    const yes = simulateProcess(site, model, { facts: amount });
    expect(yes.complete).toBe(true);
    expect(step(yes, "gate")).toMatchObject({ outcome: "yes", start: 23 });
    expect(step(yes, "yes").end).toBe(28);
    expect(step(yes, "no").state).toBe("skipped");
    graph.edges.reverse();
    const no = simulateProcess(site, graph, { facts: amount });
    expect(no.complete).toBe(true);
    expect(step(no, "gate").outcome).toBe("no");
    expect(step(no, "no").state).toBe("done");
    expect(step(no, "yes").state).toBe("skipped");
  });

  it("reads only when reached, preserving prior snapshots during actual waits", () => {
    const graph = gate("inventory", "inventory");
    graph.blocks.push({
      id: "wait",
      kind: "wait",
      name: "Await release",
      minutes: 30,
    });
    graph.edges.push({ from: "wait", to: "b" });
    let stock = 5;
    let reads = 0;
    const engine = createScheduledProcess(
      site,
      graph,
      {
        facts: () => {
          reads++;
          return { ...amount, inventory: stock };
        },
      },
      processResources(site, graph, {}),
    );
    expect(engine.advance(0)).toBe(30);
    expect(reads).toBe(1);
    stock = 80;
    expect(engine.advance(30)).toBe(Infinity);
    expect(reads).toBe(2);
    expect(step(engine.result, "gate")).toMatchObject({
      outcome: "no",
      reason: "5 kg ≥ 80 kg · No",
    });
    expect(engine.result.complete).toBe(true);
  });

  it("fails closed instead of consuming opening stock when a live fact is absent", () => {
    const graph = gate("inventory", 0);
    graph.blocks[0].materialId = "base";
    expect(validateProcess(site, graph)).toEqual([]);
    const run = createScheduledProcess(
      site,
      graph,
      {},
      processResources(site, graph, {}),
    );
    run.advance(0);
    expect(run.result.complete).toBe(false);
    expect(step(run.result, "a").reason).toContain("unavailable");
    expect(step(run.result, "yes").state).toBe("blocked");
    const zero = simulateProcess(site, graph, { facts: { inventory: 0 } });
    expect(step(zero, "yes").state).toBe("done");
  });

  it("cannot invent a second input when its branch is skipped", () => {
    const graph = gate();
    graph.blocks.push(
      { id: "choice", kind: "decision", name: "Inspect", condition: "suspect" },
      { id: "other", kind: "event", name: "Unrelated" },
    );
    graph.edges.push(
      { from: "choice", to: "a", when: "yes" },
      { from: "choice", to: "other", when: "no" },
    );
    const run = simulateProcess(site, graph, { facts: amount });
    expect(run.complete).toBe(false);
    expect(run.issues.join()).toContain("input was skipped");
    expect(step(run, "yes").state).toBe("blocked");
  });

  it("reports the free department team at the read and ignores production relief", () => {
    const current = werkSite();
    current.departmentStaff = departmentStaff(current);
    current.departmentStaff.Warehouse.Früh = 1;
    const graph = gate("crew", 1);
    graph.blocks[0].owner = "Warehouse";
    graph.blocks.push(
      {
        id: "take",
        name: "Busy",
        kind: "activity",
        owner: "Warehouse",
        people: 1,
        minutes: 15,
      },
      { id: "tick", name: "Check after", kind: "wait", minutes: 5 },
    );
    graph.edges.push({ from: "tick", to: "a" });
    const run = simulateProcess(current, graph, { extraPeople: 12 });
    expect(run.complete).toBe(true);
    expect(step(run, "gate")).toMatchObject({ start: 5, outcome: "no" });
    expect(step(run, "a").reason).toContain("0 people");
  });

  it.each(dataKeys)(
    "reads %s in the same engine for one lot and the plant calendar",
    (key) => {
      const facts: ProcessFacts = {
        ...amount,
        reserved: 2,
        lotQuantity: 40,
        deliveryNumber: 5,
        supplierQualified: 1,
        orderRelease: 0,
        orderDue: 180,
        inspectionDue: 0,
      };
      const graph = gate(key, 0);
      const single = simulateProcess(site, graph, { facts });
      const shared = createScheduledProcess(
        site,
        graph,
        { facts },
        processResources(site, graph, {}),
      );
      shared.advance(10);
      expect(single.complete).toBe(true);
      expect(shared.result).toEqual(single);
      expect(step(single, "gate").outcome).toBe("yes");
    },
  );

  it("keeps unavailable, invalid and incompatible facts out of both branches", () => {
    const graph = gate("inspectionDue", 1);
    for (const inspectionDue of [undefined, 2, Number.NaN]) {
      const run = simulateProcess(site, graph, { facts: { inspectionDue } });
      expect(run.complete).toBe(false);
      expect(step(run, "yes").state).toBe("blocked");
      expect(step(run, "no").state).toBe("blocked");
    }
    const model = gate();
    model.blocks[0].materialId = "base";
    expect(
      simulateProcess(site, model, {
        facts: { ...amount, unit: "m" },
      }).issues.join(),
    ).toContain("unit");
    expect(validateProcess(site, gate("inventory", "crew")).join()).toContain(
      "units",
    );
    model.blocks.at(-1)!.materialId = site.materials!.find(
      (m) => m.id !== "base",
    )!.id;
    expect(validateProcess(site, model).join()).toContain("same material");
  });

  it("validates the draft shape, work, ports and missing connections", () => {
    const graph = gate();
    const [read, compare] = graph.blocks;
    expect(outputs(graph, read)[0].kind).toBe("information");
    expect(outputs(graph, compare).map((p) => p.id)).toEqual(["yes", "no"]);
    expect(missingInput(graph, compare)).toBeUndefined();
    const third = { ...read, id: "third" };
    expect(canConnect(graph, third, compare)).toBe(false);
    graph.edges.pop();
    expect(missingInput(graph, compare)).toContain("two data");
    expect(validateProcess(site, graph).join()).toContain("Connect two data");
    expect(validateProcess(site, graph).join()).toContain("Connect this read");
    read.minutes = 1;
    expect(validateProcess(site, graph).join()).toContain("instantaneous");
    for (const invalid of [
      { read: "internal" },
      { kind: "message" },
      { predicate: { operator: "gt" } },
    ])
      expect(
        isProcessGraph({ ...graph, blocks: [{ ...read, ...invalid }] }),
      ).toBe(false);
    expect(
      isProcessGraph({
        ...graph,
        blocks: [
          { ...compare, predicate: { operator: "gte", value: Infinity } },
        ],
      }),
    ).toBe(false);
  });

  it("turns an empty Decision into a two-input comparison when wiring a read", () => {
    const graph = gate();
    const [read, compare] = graph.blocks;
    delete compare.predicate;
    graph.edges = graph.edges.filter((e) => e.to !== compare.id);
    const first = ok(linkBlocks(graph, read, compare.id));
    expect(first.blocks[1].predicate).toEqual({ operator: "gte" });
    const connected = ok(linkBlocks(first, graph.blocks.at(-1)!, compare.id));
    expect(simulateProcess(site, connected, { facts: amount }).complete).toBe(
      true,
    );
  });
});

describe("Operand order in reusable groups", () => {
  it.each(["a", "b"])(
    "keeps the original position of an external operand %s",
    (external) => {
      const graph = gate();
      const root = { id: "group", name: "Review" };
      graph.groups.push(root);
      for (const block of graph.blocks)
        if (block.id !== external) block.groupId = root.id;
      const def = ok(definitionOf(graph, root));
      const linked = linkSource(graph, root, def);
      const fresh = ok(projectInstance(linked, linked.groups[0], def));
      for (const model of [fresh, groupTrial(fresh, root).graph]) {
        const run = simulateProcess(site, model, { facts: amount });
        expect(run.issues).toEqual([]);
        expect(step(run, "gate").outcome).toBe("yes");
      }
    },
  );

  it("detects swapped operand order even if the set of linked edges is unchanged", () => {
    const graph = gate();
    const root = { id: "group", name: "Review" };
    graph.groups.push(root);
    for (const block of graph.blocks) block.groupId = root.id;
    const def = ok(definitionOf(graph, root));
    const linked = linkSource(graph, root, def);
    expect(validLinks(linked, [def])).toBe(true);
    expect(
      validLinks({ ...linked, edges: [...linked.edges].reverse() }, [def]),
    ).toBe(false);
  });
});

describe("Temporary inputs on process and group trials", () => {
  it("binds overrides to the data key, material and one specific read only", () => {
    const graph = gate("inventory", "inventory");
    const fields = trialFields(graph);
    const overrides = { [fields[0].token]: { value: 12, materialId: "base" } };
    const facts = trialFacts(fields, overrides)!;
    expect(facts(graph.blocks[0])).toEqual({
      materialId: "base",
      inventory: 12,
    });
    expect(facts(graph.blocks.at(-1)!)).toEqual({});
    graph.blocks[0].read = "demand";
    expect(trialFacts(trialFields(graph), overrides)!(graph.blocks[0])).toEqual(
      {},
    );
    graph.blocks[0].read = "inventory";
    graph.blocks[0].materialId = "base";
    expect(trialFacts(trialFields(graph), overrides)!(graph.blocks[0])).toEqual(
      {},
    );
    expect(trialFields(gate("crew", 1))).toEqual([]);
    expect(trialFields(gate("elapsed", 1))).toEqual([]);
  });

  it("resolves one physical delivery and its inspection frequency before an isolated test", () => {
    const current = werkSite();
    const flow = materialFlow(current, current.products[0]);
    Object.assign(
      flow.blocks.find((b) => b.flowRole === "inventory")!,
      {
        materialId: "base",
        to: "stock",
        amount: 125,
      },
    );
    const graph = addInspectionGate(flow, "receiving")!;
    graph.blocks
      .find((b) => b.outcomes)!
      .outcomes!.forEach((o, i) => (o.probability = i ? 0 : 100));
    current.inventory = [
      {
        materialId: "base",
        locationId: "stock",
        modelId: "goods",
        groupId: "receiving",
        releaseId: "putaway",
        inventoryId: "inventory",
        opening: 0,
        suppliers: [{ id: "A", qualified: true, previous: 3 }],
        inspectEvery: 5,
        confirmed: [
          { id: "later", quantity: 90, arrival: 120 },
          { id: "first", quantity: 80, arrival: 60 },
          { id: "extra", quantity: 120, arrival: 180 },
        ],
      },
    ];
    const trial = groupTrial(graph, "receiving");
    const choices = new Map<string, ReceiptChoices>();
    const inherited = materialTrial(
      current,
      graph,
      current.products[0],
      choices,
    );
    const fields = trialFields(trial.graph, graph);
    const scope = choices.get(fields[0].id)!;
    expect(scope.lots.map((l) => l.facts)).toMatchObject([
      {
        materialId: "base",
        deliveryNumber: 4,
        inspectionDue: 0,
        inventory: 0,
        lotQuantity: 80,
        reserved: 80,
        demand: 80,
      },
      {
        materialId: "base",
        deliveryNumber: 5,
        inspectionDue: 1,
        inventory: 0,
        lotQuantity: 90,
        reserved: 45,
        demand: 45,
      },
      {
        materialId: "base",
        deliveryNumber: 6,
        inspectionDue: 0,
        inventory: 0,
        lotQuantity: 120,
        reserved: 0,
        demand: 0,
      },
    ]);
    const run = (index?: number) =>
      simulateProcess(current, trial.graph, {
        facts: trialFacts(
          fields,
          undefined,
          inherited,
          choices,
          index === undefined
            ? undefined
            : new Map([[scope.inventoryId, scope.lots[index].id]]),
        ),
      });
    expect(run().issues.join()).toContain("select one delivery");
    expect(simulateProcess(current, graph).issues.join()).toContain(
      "select one delivery",
    );
    expect(run(0).issues).toEqual([]);
    expect(step(run(0), "inspection").state).toBe("skipped");
    expect(step(run(1), "inspection").state).toBe("done");
    expect(step(run(2), "inspection").state).toBe("skipped");
  });
});
