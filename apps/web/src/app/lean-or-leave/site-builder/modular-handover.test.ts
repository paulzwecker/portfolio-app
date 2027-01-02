import { processCoverage } from "./process-coverage";
import { insertShared, updateShared, usesOf } from "./shared-process";
import { inspectProcess } from "./week-process";
import { groupTrial } from "./group-trial";
import { editProcess } from "./assistant-graph";
import { describe, expect, it } from "vitest";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekOrder } from "./week-model";
import { weekExample } from "./week-routes";

// The same handover can gate an internal transfer or a delivery. There is
// no inventory role, built-in inspection or name-based release rule here.
function handover(
  physical: number,
  review: number,
  pass: boolean,
): ProcessGraph {
  return {
    groups: [],
    blocks: [
      { id: "start", kind: "split", name: "Start work" },
      {
        id: "stage",
        kind: "activity",
        name: "Stage goods",
        owner: "Warehouse",
        people: 1,
        minutes: physical,
      },
      {
        id: "review",
        kind: "activity",
        name: "Check documents",
        owner: "Quality",
        people: 1,
        minutes: review,
        outcomes: [
          { id: "yes", name: "Valid", probability: pass ? 100 : 0 },
          { id: "no", name: "Invalid", probability: pass ? 0 : 100 },
        ],
      },
      { id: "result", kind: "decision", name: "Documents valid?" },
      { id: "approval", kind: "message", name: "Confirm", signal: "Approved" },
      { id: "hold", kind: "event", name: "Withhold goods", hold: true },
      {
        id: "gate",
        kind: "event",
        name: "Goods and approval",
        inputRequired: true,
      },
      {
        id: "send",
        kind: "activity",
        name: "Hand over",
        owner: "Warehouse",
        people: 1,
        minutes: 3,
      },
    ],
    edges: [
      { from: "start", to: "stage", kind: "control" },
      { from: "start", to: "review", kind: "control" },
      { from: "review", to: "result", kind: "information" },
      { from: "result", to: "approval", kind: "control", when: "yes" },
      { from: "result", to: "hold", kind: "control", when: "no" },
      { from: "stage", to: "gate", kind: "material" },
      { from: "approval", to: "gate", kind: "information" },
      { from: "gate", to: "send", kind: "material" },
    ],
  };
}

describe("Parallel handovers", () => {
  it.each([
    [10, 25],
    [25, 10],
  ])(
    "starts both branches together and waits for the later input (%i, %i min)",
    (physical, review) => {
      const run = simulateProcess(
        weekExample(),
        handover(physical, review, true),
      );
      expect(run.issues).toEqual([]);
      const step = (id: string) => run.steps.find((s) => s.blockId === id);
      expect(step("stage")).toMatchObject({ start: 0, end: physical });
      expect(step("review")).toMatchObject({ start: 0, end: review });
      expect(step("send")).toMatchObject({ start: 25, end: 28 });
      expect(run.ownerMinutes).toMatchObject({
        Warehouse: physical + 3,
        Quality: review,
      });
    },
  );

  it("skips a required material handover without approval, while ordinary joins still merge active paths", () => {
    const site = weekExample();
    const graph = handover(5, 15, false);
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(run.steps.find((s) => s.blockId === "stage")?.state).toBe("done");
    for (const id of ["approval", "gate", "send"])
      expect(run.steps.find((s) => s.blockId === id)?.state).toBe("skipped");
    graph.blocks = graph.blocks.map((b) =>
      b.id === "gate" ? { id: b.id, name: "Merge", kind: "join" } : b,
    );
    const merged = simulateProcess(site, graph);
    expect(merged.issues).toEqual([]);
    expect(merged.steps.find((s) => s.blockId === "send")?.state).toBe("done");
  });

  it("reuses a definition in two workflows without sharing execution results", () => {
    const site = weekExample();
    const def = {
      id: "module",
      name: "Verify and transfer",
      graph: handover(8, 10, true),
    };
    site.processComponents = [def];
    site.workflows = site.products.slice(0, 2).map((product) => {
      const use = insertShared({ blocks: [], edges: [], groups: [] }, def);
      if (typeof use === "string") throw Error(use);
      return {
        id: product.id,
        name: product.name,
        productId: product.id,
        graph: use.graph,
      };
    });
    const updated = updateShared(site, {
      ...def,
      graph: handover(8, 20, true),
    });
    if (typeof updated === "string") throw Error(updated);
    const uses = usesOf(updated, def.id);
    expect(uses).toHaveLength(2);
    const reviewIds = new Set<string>();
    for (const [index, { workflow, group }] of uses.entries()) {
      const member = (key: string) =>
        group.shared!.members.find((m) => m.key === key)!.id;
      reviewIds.add(member("review"));
      const run = simulateProcess(updated, workflow.graph, {
        forcedOutcomes: { [member("review")]: index ? "no" : "yes" },
      });
      expect(run.issues).toEqual([]);
      expect(run.steps.find((s) => s.blockId === member("review"))?.end).toBe(
        20,
      );
      expect(run.steps.find((s) => s.blockId === member("send"))?.state).toBe(
        index ? "skipped" : "done",
      );
    }
    expect(reviewIds.size).toBe(2);
  });
  it.each([true, false])(
    "keeps an external approval out of an order even when relayed inside the group (direct %s)",
    (direct) => {
      const site = weekExample();
      const graph = handover(15, 5, false);
      // Only the approval crosses this boundary. Staging starts locally.
      graph.edges = graph.edges.filter((edge) => edge.to !== "stage");
      graph.groups.push({ id: "dispatch", name: "Dispatch" });
      for (const b of graph.blocks)
        if (
          ["stage", "gate", "send", ...(direct ? [] : ["approval"])].includes(
            b.id,
          )
        )
          b.groupId = "dispatch";
      site.workflows = [{ id: "shipping", name: "Shipping", graph }];
      const part = groupTrial(graph, "dispatch");
      expect(
        simulateProcess(site, part.graph).steps.find(
          (s) => s.blockId === "send",
        )?.state,
      ).toBe("done");
      const binding = {
        stage: "delivery" as const,
        modelId: "shipping",
        releaseId: "send",
      };
      expect(
        inspectProcess(site, { ...binding, groupId: "dispatch" }).issues.join(
          " ",
        ),
      ).toContain("outside this group");
      expect(inspectProcess(site, binding).issues).toEqual([]);
      const gate = graph.blocks.find((b) => b.id === "gate")!;
      const order: WeekOrder = {
        id: "Check",
        routeId: "",
        batches: 1,
        priority: 1,
        release: 0,
        due: WEEK,
        process: { ...binding, groupId: "dispatch" },
      };
      expect(
        processCoverage(site, graph, "shipping", gate, {
          campaign: 1,
          orders: [order],
          commitments: [],
        }),
      ).toMatchObject({
        label: "Check weekly link",
        hint: expect.stringContaining("outside this group"),
      });
    },
  );

  it("does not allow a guessed rewire to bypass the gate", () => {
    const site = weekExample();
    const graph = handover(5, 15, false);
    const model = { id: "dispatch", name: "Dispatch", graph };
    const edge = graph.edges.findIndex((e) => e.from === "approval");
    const target = graph.blocks.findIndex((b) => b.id === "send");
    expect(() =>
      editProcess(
        site,
        model,
        [
          {
            op: "edge",
            ref: "e" + (edge + 1),
            fields: [{ key: "to", value: "b" + (target + 1) }],
          },
        ],
        true,
      ),
    ).toThrow(/required input path/);
  });

  it.each([true, false])(
    "schedules the linked dispatch group on the plant clock (approval %s)",
    (pass) => {
      const site = weekExample();
      const graph = handover(15, 5, pass);
      graph.groups.push({ id: "dispatch", name: "Dispatch" });
      for (const b of graph.blocks) b.groupId = "dispatch";
      site.workflows = [{ id: "shipping", name: "Shipping", graph }];
      const order: WeekOrder = {
        id: "A",
        routeId: "",
        batches: 1,
        priority: 2,
        release: 40,
        due: WEEK,
        process: {
          stage: "delivery",
          modelId: "shipping",
          groupId: "dispatch",
          releaseId: "send",
          seed: 1,
        },
      };
      const week = simulateWeek(
        site,
        { campaign: 1, orders: [order], commitments: [] },
        standardWeek(),
      );
      expect(week.issues).toEqual([]);
      const lot = week.lots[0];
      expect(lot.status).toBe(pass ? "complete" : "blocked");
      expect(lot.process?.released).toBe(pass);
      expect(
        lot.process?.result.steps.find((s) => s.blockId === "send")?.state,
      ).toBe(pass ? "done" : "skipped");
      expect(lot.end).toBe(order.release + (pass ? 18 : 15));
    },
  );
});
