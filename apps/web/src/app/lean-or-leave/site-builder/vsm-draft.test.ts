import { describe, expect, it } from "vitest";
import { reviewVsm, vsmExample } from "./vsm-draft";
import { baselineV7Study } from "./baseline-v7";
import { simulateProcess } from "./process-v7";
import { simulateWeek } from "./week-engine";
import { reachedHold } from "./process-ports";
import { addFragment } from "./process-library";
import { inspectProcess } from "./week-process";
import { parseProject } from "./storage";

describe("VSM review", () => {
  it("preserves evidence and tests a reviewed draft in isolation and on a real calendar", () => {
    const { site, plan, options } = baselineV7Study();
    const untouched = structuredClone(site);
    const draft = reviewVsm(vsmExample, site);
    expect(draft.questions).toEqual([]);
    const graph = draft.graph!;
    expect(site).toEqual(untouched);
    const part = addFragment({ blocks: [], edges: [], groups: [] }, graph)!;
    expect(part.graph.blocks.every((b) => b.mapSource)).toBe(true);
    const check = graph.blocks.find((b) => b.outcomes)!;
    const pass = simulateProcess(site, graph, {
      forcedOutcomes: { [check.id]: "pass" },
    });
    const fail = simulateProcess(site, graph, {
      forcedOutcomes: { [check.id]: "fail" },
    });
    expect(pass.duration).toBe(35);
    expect(pass.ownerMinutes).toMatchObject({ Warehouse: 5, Lab: 30 });
    expect(reachedHold(graph, pass)).toBeUndefined();
    expect(reachedHold(graph, fail)?.name).toBe("Quarantine lot");
    site.workflows!.push({ id: "review", name: draft.title, graph });
    const binding = {
      stage: "receiving" as const,
      modelId: "review",
      groupId: graph.groups[0].id,
      releaseId: "",
    };
    const checked = inspectProcess(site, binding);
    expect(checked.issues).toEqual([]);
    binding.releaseId = checked.exits.find((e) => !e.hold)!.id;
    plan.orders = [{ ...plan.orders[0], batches: 1, process: binding }];
    const validated = parseProject(JSON.stringify(site));
    const test = validated
      .workflows!.at(-1)!
      .graph.blocks.find((b) => b.outcomes)!;
    expect(test.mapSource).toBe(check.mapSource);
    for (const accepted of [true, false]) {
      test.outcomes!.forEach(
        (o) => (o.probability = (o.id === "pass") === accepted ? 100 : 0),
      );
      const run = simulateWeek(validated, plan, options);
      expect(run.issues).toEqual([]);
      expect(run.lots[0].process?.released).toBe(accepted);
      expect(run.lots[0].process?.result.duration).toBe(35);
      expect(run.lots[0].start !== undefined).toBe(accepted);
    }
  });
  it("withholds import until missing evidence, unsupported actions and ambiguous handovers are resolved", () => {
    const { site } = baselineV7Study();
    const input = JSON.parse(vsmExample);
    input.steps[2].minutes = null;
    input.questions = ["Does the cycle time include waiting?"];
    const review = reviewVsm(JSON.stringify(input), site);
    expect(review.graph).toBeUndefined();
    expect(review.questions.join(" ")).toMatch(/minutes/);
    input.steps[2].minutes = 30;
    input.questions = [];
    input.links.pop();
    expect(reviewVsm(JSON.stringify(input), site).graph).toBeUndefined();
    input.steps[1].script = "send";
    expect(() => reviewVsm(JSON.stringify(input), site)).toThrow(/Unexpected/);
    delete input.steps[1].script;
    input.steps[1].source = "";
    expect(() => reviewVsm(JSON.stringify(input), site)).toThrow(/source/);
  });
  it("requires a single release, exclusive quarantine and physical delivery before inspection", () => {
    const { site } = baselineV7Study();
    const input = JSON.parse(vsmExample);
    input.steps.push({
      id: "deny",
      kind: "hold",
      name: "Always block",
      source: "Map",
    });
    input.links.push({
      from: "arrival",
      to: "deny",
      kind: "control",
      source: "Map",
    });
    const review = () => reviewVsm(JSON.stringify(input), site);
    expect(review().questions.join(" ")).toMatch(/separate release/);
    input.steps.at(-1).kind = "release";
    expect(review().graph).toBeUndefined();
    input.steps.pop();
    input.links.pop();
    input.steps.push(
      { ...input.steps[2], id: "verify", name: "Verify", passPercent: 0 },
      {
        id: "skip",
        kind: "wait",
        minutes: 1,
        source: "Map",
        name: "Skip registration",
      },
    );
    input.links[0].to = "verify";
    input.links.push(
      {
        from: "verify",
        to: "receipt",
        kind: "control",
        when: "pass",
        source: "Map",
      },
      {
        from: "verify",
        to: "skip",
        kind: "control",
        when: "fail",
        source: "Map",
      },
      { from: "skip", to: "test", kind: "information", source: "Map" },
    );
    input.steps[2].passPercent = 100;
    const graph = review().graph;
    if (graph) {
      const run = simulateProcess(site, graph, {});
      expect(run.steps.find((s) => s.blockId === "step-pass")?.state).not.toBe(
        "done",
      );
    }
  });
  it("requires an explicit department on staffing reads", () => {
    const { site } = baselineV7Study();
    const input = JSON.parse(vsmExample);
    input.steps.push(
      {
        id: "staff",
        kind: "read",
        field: "crew",
        name: "Available in warehouse",
        source: "Map",
      },
      {
        id: "enough",
        kind: "compare",
        operator: "gte",
        value: 3,
        name: "Three available?",
        source: "Map",
      },
    );
    input.links[0].to = "staff";
    input.links.push(
      { from: "staff", to: "enough", kind: "information", source: "Map" },
      {
        from: "enough",
        to: "receipt",
        kind: "control",
        when: "yes",
        source: "Map",
      },
      {
        from: "enough",
        to: "hold",
        kind: "control",
        when: "no",
        source: "Map",
      },
    );
    const review = () => reviewVsm(JSON.stringify(input), site);
    expect(review().questions.join(" ")).toMatch(/department/);
    input.steps.at(-2).owner = "Warehouse";
    delete input.steps.at(-1).value;
    expect(review().questions).toContain(
      "Three available? · Confirm the threshold.",
    );
    expect(review().graph).toBeUndefined();
    input.steps.at(-1).value = 3;
    const checked = review();
    expect(checked.questions).toEqual([]);
    const graph = checked.graph!;
    expect(reachedHold(graph, simulateProcess(site, graph, {}))?.name).toBe(
      "Quarantine lot",
    );
  });
  it("books an identified lab station separately from its staff and refuses ambiguous matches", () => {
    const { site } = baselineV7Study();
    const input = JSON.parse(vsmExample);
    const station = site.assets.find((a) => a.kind === "lab")!;
    input.steps[2].labStation = station.name;
    const review = () => reviewVsm(JSON.stringify(input), site);
    expect(review().graph?.blocks.find((b) => b.outcomes)?.assetId).toBe(
      station.id,
    );
    input.steps[2].owner = "Production";
    expect(review().graph).toBeUndefined();
    input.steps[2].owner = "Lab";
    site.assets.push({ ...station, id: "same-name" });
    expect(review().graph).toBeUndefined();
    expect(review().questions.join(" ")).toMatch(/Lab station/);
  });
  it("uses the current order due date at execution without changing the model", () => {
    const { site, plan, options } = baselineV7Study();
    const raw = JSON.parse(vsmExample);
    raw.steps[1] = {
      id: "due",
      name: "Customer due",
      kind: "read",
      field: "orderDue",
      source: "Order confirmation",
    };
    raw.steps[2] = {
      id: "rule",
      name: "Within cutoff?",
      kind: "compare",
      operator: "lte",
      value: 5760,
      source: "Planning rule",
    };
    raw.links = [
      { from: "arrival", to: "due", kind: "control", source: "Map" },
      { from: "due", to: "rule", kind: "information", source: "Map" },
      { from: "rule", to: "pass", kind: "control", when: "yes", source: "Map" },
      { from: "rule", to: "hold", kind: "control", when: "no", source: "Map" },
    ];
    const reviewed = reviewVsm(JSON.stringify(raw), site);
    expect(reviewed.questions).toEqual([]);
    const graph = reviewed.graph!;
    site.workflows!.push({ id: "due", name: "Due gate", graph });
    const process = {
      stage: "receiving" as const,
      modelId: "due",
      groupId: graph.groups[0].id,
      releaseId: "",
    };
    process.releaseId = inspectProcess(site, process).exits.find(
      (e) => !e.hold,
    )!.id;
    const order = {
      ...plan.orders[0],
      release: 0,
      batches: 1,
      process,
      due: 5760,
    };
    plan.orders = [order];
    const current = () => simulateWeek(site, plan, options);
    const first = current();
    expect(first.issues).toEqual([]);
    expect(first.lots[0].process?.released).toBe(true);
    order.due++;
    const second = current();
    expect(second.issues).toEqual([]);
    expect(second.lots[0].process?.released).toBe(false);
    expect(second.lots[0].start).toBeUndefined();
    expect(
      simulateProcess(site, graph, { facts: { orderDue: 5761 } }).steps.find(
        (s) => s.blockId === "step-hold",
      )?.state,
    ).toBe("done");
  });
  it("resolves plant names exactly and refuses to invent missing equipment", () => {
    const { site } = baselineV7Study();
    const input = JSON.parse(vsmExample);
    const places = site.assets.filter(
      (a) => a.kind === "room" || a.kind === "rack",
    );
    input.steps[1] = {
      ...input.steps[1],
      kind: "transport",
      material: site.materials![0].name,
      start: places[0].name,
      end: "Unknown location",
    };
    const r = reviewVsm(JSON.stringify(input), site);
    expect(r.graph).toBeUndefined();
    expect(r.questions.join(" ")).toMatch(/Unknown location/);
  });
});
