import { describe, expect, it } from "vitest";
import { duplicateGroup, groupRemoval, linkCopy } from "./group-actions";
import { gateBoundaryIssue, groupTrial } from "./group-trial";
import { parameterFields, interfaceIssue } from "./module-interface";
import { addFragment, fragment } from "./process-library";
import { resourceUses } from "./resource-navigator";
import {
  bindStep,
  definitionOf,
  insertShared,
  matchCopy,
  updateShared,
  validLinks,
} from "./shared-process";
import type { ProcessComponent, ProcessGraph } from "./process-v7";
import { parseProject } from "./storage";
import { emptySite } from "./example";
import { weekExample } from "./week-routes";

function ok<T>(value: T | string) {
  if (typeof value === "string") throw Error(value);
  return value;
}

function example() {
  const initial: ProcessGraph = { blocks: [], groups: [], edges: [] };
  const def: ProcessComponent = {
    id: "visit",
    name: "Visit",
    parameters: [
      { key: "enter", field: "assetId" },
      { key: "enter", field: "alternatives" },
    ],
    graph: {
      resources: ["A", "B", "C"].map((id) => ({
        id,
        name: "Bay " + id,
        capacity: 1,
      })),
      blocks: [
        {
          id: "enter",
          kind: "activity",
          name: "Arrive",
          minutes: 3,
          assetId: "A",
          alternatives: ["B"],
          holdUntil: "unload",
        },
        { id: "unload", kind: "activity", name: "Unload", minutes: 20 },
      ],
      edges: [{ from: "enter", to: "unload" }],
      groups: [],
    },
  };
  const { graph } = ok(insertShared(initial, def));
  const root = graph.groups[0];
  const site = {
    ...emptySite(),
    workflows: [{ id: "gate", name: "Gate", graph }],
    processComponents: [def],
  };
  return { site, def, graph, root };
}

describe("Resource settings on groups and linked processes", () => {
  it("finds implicit operators for every eligible machine and a single explicit qualification", () => {
    const site = weekExample();
    const graph = example().def.graph;
    const step = graph.blocks[0];
    step.assetId = "M1";
    step.alternatives = ["M2"];
    step.people = 1;
    const skills = () =>
      resourceUses(site, graph)
        .filter((r) => r.key.startsWith("crew:"))
        .map((r) => r.key)
        .sort();
    expect(skills()).toEqual(["crew:M1", "crew:M2"]);
    step.skillId = "M1";
    expect(skills()).toEqual(["crew:M1"]);
  });
  it("copies both the downstream release ID and the alternative IDs into a new model with conflicting local resources", () => {
    const { site, graph, root } = example();
    const part = fragment(graph, "g:" + root.id);
    expect(part.resources?.map((r) => r.id)).toEqual(["A", "B"]);
    const copy = addFragment(
      {
        blocks: [],
        edges: [],
        groups: [],
        resources: [
          { id: "A", name: "Tap", capacity: 1 },
          { id: "B", name: "Table", capacity: 1 },
        ],
      },
      part,
    )!.graph;
    const [request, release] = copy.blocks;
    expect(request.holdUntil).toBe(release.id);
    expect(request.holdUntil).not.toBe(graph.blocks[1].id);
    expect(request.assetId).toBe(copy.resources![2].id);
    expect(request.alternatives).toEqual([copy.resources![3].id]);
    expect(
      resourceUses(site, copy).find((row) => row.name === "Bay B")?.blocks,
    ).toEqual([request]);
    const trial = groupTrial(copy, copy.groups[0]);
    expect(trial.graph.resources?.map((r) => r.name)).toEqual([
      "Bay A",
      "Bay B",
    ]);
    expect(gateBoundaryIssue(trial)).toBeUndefined();
  });
  it("keeps local priority and an explicit empty list across shared edits and reload", () => {
    const { def, graph, root, site } = example();
    const local = ok(
      bindStep(graph, root, def, { key: "enter", alternatives: [] }),
    );
    const second = ok(insertShared(local, def));
    const third = ok(insertShared(second.graph, def));
    const edited = ok(
      bindStep(third.graph, third.graph.groups[2], def, {
        key: "enter",
        alternatives: ["C", "B"],
      }),
    );
    const next = structuredClone(def);
    next.graph.blocks[0].alternatives = ["C"];
    const saved = ok(
      updateShared(
        { ...site, workflows: [{ ...site.workflows[0], graph: edited }] },
        next,
      ),
    );
    const reloaded = parseProject(JSON.stringify(saved));
    const model = reloaded.workflows![0].graph;
    expect(validLinks(model, [next])).toBe(true);
    expect(
      model.blocks
        .filter((b) => b.name === "Arrive")
        .map((b) => b.alternatives),
    ).toEqual([[], ["C"], ["C", "B"]]);
    for (const g of model.groups) {
      const [request, release] = model.blocks.filter((b) => b.groupId === g.id);
      expect(request.holdUntil).toBe(release.id);
    }
    const reset = ok(bindStep(model, model.groups[0], next, { key: "enter" }));
    expect(reset.blocks[0].alternatives).toEqual(["C"]);
    expect(reset.groups[0].shared?.bindings).toEqual([]);
    const invalid = structuredClone(model);
    invalid.blocks[0].holdUntil = model.blocks[3].id;
    expect(validLinks(invalid, [next])).toBe(false);
  });
  it("preserves release references when detaching, duplicating, re-linking and making a linked copy", () => {
    const { site, graph, root, def } = example();
    const copy = duplicateGroup(graph, root)!;
    const group = copy.graph.groups.find((g) => g.id === copy.root)!;
    expect(copy.graph.blocks[2].holdUntil).toBe(copy.graph.blocks[3].id);
    expect(copy.graph.blocks[2].alternatives).toEqual(["B"]);
    const matched = matchCopy(copy.graph, group, def)!;
    expect(validLinks(matched, [def])).toBe(true);
    const local = ok(
      bindStep(graph, root, def, { key: "enter", alternatives: ["C", "B"] }),
    );
    const linked = ok(linkCopy(local, local.groups[0], site));
    expect(linked.graph.blocks[2].alternatives).toEqual(["C", "B"]);
    expect(linked.graph.blocks[2].holdUntil).toBe(linked.graph.blocks[3].id);
  });
  it("protects the release step from partial copying, removal, sharing or scheduling", () => {
    const { site, def } = example();
    const graph = structuredClone(def.graph);
    graph.groups = [
      { id: "start", name: "Start" },
      { id: "end", name: "End" },
    ];
    graph.blocks[0].groupId = "start";
    graph.blocks[1].groupId = "end";
    expect(addFragment(graph, fragment(graph, "b:enter"))).toBeUndefined();
    for (const group of graph.groups) {
      expect(definitionOf(graph, group)).toMatch(/reservation and its release/);
      expect(gateBoundaryIssue(groupTrial(graph, group))).toMatch(
        /reservation and its release/,
      );
    }
    expect(groupRemoval(graph, graph.groups[1], site).reasons[0]).toMatch(
      /Arrive/,
    );
    expect(groupRemoval(graph, graph.groups[0], site).reasons).toEqual([]);
    graph.blocks.pop();
    expect(interfaceIssue({ ...def, graph })).toMatch(/release step/);
  });
  it("rejects a hidden invalid default and protects resources used only by local alternatives", () => {
    const { def, graph, root, site } = example();
    const local = ok(
      bindStep(graph, root, def, { key: "enter", alternatives: ["C"] }),
    );
    const saved = {
      ...site,
      workflows: [{ ...site.workflows[0], graph: local }],
    };
    const edited = structuredClone(def);
    edited.graph.resources?.pop();
    expect(updateShared(saved, edited)).toMatch(/Bay C/);
    const invalid = structuredClone(def);
    invalid.graph.blocks[0].alternatives = ["missing"];
    expect(updateShared(saved, invalid)).toMatch(/missing/);
  });
  it("prevents duplicate and conflicting selections and keeps alternatives locked unless explicitly exposed", () => {
    const { def, graph, root } = example();
    expect(parameterFields(def, def.graph.blocks[0])).toContain("alternatives");
    expect(
      bindStep(graph, root, def, { key: "enter", alternatives: ["B", "B"] }),
    ).toMatch(/distinct/);
    expect(
      bindStep(graph, root, def, { key: "enter", alternatives: ["A"] }),
    ).toMatch(/preferred/);
    expect(bindStep(graph, root, def, { key: "enter", assetId: "B" })).toMatch(
      /preferred/,
    );
    expect(
      bindStep(
        graph,
        root,
        { ...def, parameters: [] },
        { key: "enter", alternatives: [] },
      ),
    ).toMatch(/locking/);
    expect(
      interfaceIssue({
        ...def,
        parameters: [{ key: "unload", field: "alternatives" }],
      }),
    ).toMatch(/parameter/);
  });
});
