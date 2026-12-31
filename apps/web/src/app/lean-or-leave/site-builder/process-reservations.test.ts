import { describe, it, expect } from "vitest";
import { labWork } from "./simulation-readiness";
import { linkedBlocks } from "./werk-process";
import { assertRemovalSafe } from "./assistant-removal";
import { emptySite } from "./example";
import { reservationIssues, downstreamSteps } from "./process-reservations";
import {
  validateProcess,
  isProcessGraph,
  type ProcessGraph,
} from "./process-v7";
import { weekExample } from "./week-routes";

function example(): ProcessGraph {
  return {
    groups: [],
    resources: [
      { id: "A", name: "A", capacity: 1 },
      { id: "B", name: "B", capacity: 1 },
    ],
    blocks: [
      {
        id: "one",
        name: "Request",
        kind: "activity",
        assetId: "A",
        alternatives: ["B"],
        holdUntil: "three",
      },
      { id: "two", name: "Check", kind: "activity", minutes: 1 },
      { id: "three", name: "Transfer", kind: "activity", minutes: 2 },
      {
        id: "four",
        name: "Next job",
        kind: "activity",
        assetId: "A",
        minutes: 1,
      },
    ],
    edges: [
      { from: "one", to: "two" },
      { from: "two", to: "three" },
      { from: "three", to: "four" },
    ],
  };
}
describe("Reservation boundaries", () => {
  it("protects a mapped location used only as an alternative from removal", () => {
    const graph = example();
    graph.resources = graph.resources!.slice(0, 1);
    const site = weekExample();
    const asset = site.assets.find((x) => x.kind === "hall")!;
    graph.blocks[0].alternatives = [asset.id];
    expect(linkedBlocks(graph, asset.id)).toEqual([graph.blocks[0]]);
    expect(() =>
      assertRemovalSafe(
        { ...site, workflows: [{ id: "in", name: "Dispatch", graph }] },
        asset.id,
      ),
    ).toThrow(/linked resource/);
  });

  it("checks implied departments on alternatives, including laboratory staffing", () => {
    const graph = example(),
      site = weekExample();
    const b = graph.blocks[0];
    b.alternatives = [site.assets.find((x) => x.kind === "mixer")!.id];
    b.flowRole = "receipt";
    expect(reservationIssues(site, graph)).toContain(
      "Request · Production equipment requires a production activity.",
    );
    delete b.flowRole;
    b.alternatives = [site.assets.find((x) => x.kind === "lab")!.id];
    b.people = 1;
    b.minutes = 5;
    expect(labWork(site, graph).tasks).toEqual([b]);
    b.owner = "Warehouse";
    expect(labWork(site, graph).tasks).toEqual([]);
  });
  it("requires a real subsequent step and no second claim on the same path", () => {
    const g = example(),
      site = emptySite();
    expect(validateProcess(site, g)).toEqual([]);
    expect(downstreamSteps(g, "one").map((b) => b.id)).toEqual([
      "two",
      "three",
      "four",
    ]);
    g.blocks[1].assetId = "B";
    expect(reservationIssues(site, g)[0]).toContain("again");
    delete g.blocks[1].assetId;
    g.blocks[0].holdUntil = "one";
    expect(reservationIssues(site, g)[0]).toContain("downstream");
    g.blocks[0].holdUntil = "absent";
    expect(validateProcess(site, g)[0]).toContain("downstream");
    g.blocks[0].holdUntil = "three";
    g.edges.shift();
    expect(validateProcess(site, g)[0]).toContain("downstream");
  });
  it("rejects malformed, missing, duplicated or stock-backed choices", () => {
    const g = example(),
      site = weekExample();
    const b = g.blocks[0];
    b.alternatives = ["B", "B"];
    expect(isProcessGraph(g)).toBe(false);
    b.alternatives = ["A"];
    expect(validateProcess(site, g)[0]).toContain("distinct");
    b.alternatives = ["removed"];
    expect(validateProcess(site, g)[0]).toContain("missing");
    b.alternatives = [site.assets.find((a) => a.kind === "freezer")!.id];
    expect(validateProcess(site, g)[0]).toContain("cannot be reserved");
    b.alternatives = [];
    delete b.assetId;
    expect(validateProcess(site, g)[0]).toContain("preferred");
  });
  it("cannot use a release step inside another linked instance", () => {
    const g = example();
    g.groups = [
      {
        id: "shared",
        name: "Other",
        shared: {
          componentId: "external",
          members: [{ key: "key", id: "three" }],
        },
      },
    ];
    expect(reservationIssues(emptySite(), g)[0]).toContain("linked module");
  });
});
