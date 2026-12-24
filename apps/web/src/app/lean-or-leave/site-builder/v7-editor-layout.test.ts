import { describe, expect, it } from "vitest";
import {
  changeLevel,
  expandedGraph,
  diagramLayout,
  dissolve,
  groupTiles,
  hierarchy,
  layoutGraph,
  projectGraph,
} from "./v7-editor-layout";
import { linkBlocks } from "./v7-editor-links";
import {
  isProcessGraph,
  simulateProcess,
  type ProcessGraph,
} from "./process-v7";
import { emptySite } from "./example";

const plan: ProcessGraph = {
  groups: [
    { id: "prep", name: "Preparation" },
    { id: "warm", name: "Oven", parentId: "prep" },
  ],
  blocks: [
    {
      id: "decision",
      name: "Erwärmen?",
      kind: "decision",
      groupId: "prep",
      condition: "warm",
    },
    {
      id: "heat",
      name: "Preheating",
      kind: "activity",
      minutes: 30,
      groupId: "warm",
    },
    {
      id: "stage",
      name: "Deliver",
      kind: "activity",
      minutes: 10,
      groupId: "prep",
    },
    { id: "mix", name: "Mischen", kind: "activity", minutes: 20 },
  ],
  edges: [
    { from: "decision", to: "heat", when: "yes" },
    { from: "decision", to: "stage", when: "no" },
    { from: "heat", to: "stage", kind: "material" },
    { from: "stage", to: "mix" },
  ],
};

describe("functional block editor", () => {
  it("can wrap, rename, move and dissolve levels without changing either execution path", () => {
    const inner = { id: "handling", name: "Handling" };
    const nested = groupTiles(plan, inner, new Set(["g:prep", "b:mix"]));
    expect(hierarchy(nested).label("warm")).toBe(
      "Handling › Preparation › Oven",
    );
    expect(projectGraph(nested).tiles[0].members).toHaveLength(4);
    expect(projectGraph(nested, "handling").lines).toEqual([
      { from: "g:prep", to: "b:mix", edges: [plan.edges[3]] },
    ]);
    expect(changeLevel(nested, "g:handling", "warm")).toBe(nested);
    expect(changeLevel(nested, "g:prep", "prep")).toBe(nested);
    const moved = changeLevel(nested, "b:stage", "warm");
    const split = changeLevel(moved, "g:warm", undefined);
    const expanded = dissolve(split, inner);
    expect(hierarchy(expanded).label("warm")).toBe("Oven");
    expect(
      expanded.groups.find((g) => g.id === "prep")?.parentId,
    ).toBeUndefined();
    expect(expanded.blocks.find((b) => b.id === "stage")?.groupId).toBe("warm");
    for (const warm of [true, false]) {
      const site = emptySite();
      const original = simulateProcess(site, plan, { warm });
      expect(original.duration).toBe(warm ? 60 : 30);
      for (const graph of [nested, moved, split, expanded]) {
        expect(isProcessGraph(graph)).toBe(true);
        expect(graph.edges).toBe(plan.edges);
        expect(simulateProcess(site, graph, { warm })).toEqual(original);
      }
    }
  });

  it("combines inter-group links visually while keeping their individual targets and labels", () => {
    const graph = groupTiles(
      plan,
      { id: "pair", name: "Beide routes", parentId: "prep" },
      new Set(["g:warm", "b:stage"]),
    );
    const view = projectGraph(graph, "prep");
    expect(view.lines).toEqual([
      { from: "b:decision", to: "g:pair", edges: plan.edges.slice(0, 2) },
    ]);
    expect(view.visible.get("heat")).toBe("g:pair");
    expect(view.visible.get("mix")).toBeUndefined();
  });

  it("keeps every node accessible in a narrow layout, in collapsed cycles and incomplete drafts", () => {
    // A group can both feed and receive a step in the same graph.
    const graph = changeLevel(plan, "b:decision", "warm");
    const view = projectGraph(changeLevel(graph, "b:stage", undefined));
    const cyclic = projectGraph({
      ...plan,
      edges: [...plan.edges, { from: "mix", to: "decision" }],
    });
    for (const width of [280, 1000])
      for (const layout of [view, cyclic]) {
        const { points, w } = layoutGraph(layout, width);
        expect(points.size).toBe(layout.tiles.length);
        expect(
          [...points.values()].every((p) => p.x >= 0 && p.x + w <= width),
        ).toBe(true);
      }
  });

  it("wires unique decision destinations and fills the remaining branch on reconnect", () => {
    const [branch] = plan.blocks;
    const draft = { ...plan, edges: plan.edges.slice(1) };
    const connected = linkBlocks(draft, branch, "heat");
    if (typeof connected === "string") throw new Error(connected);
    expect(connected.edges.at(-1)).toMatchObject({
      from: "decision",
      to: "heat",
      when: "yes",
    });
    expect(typeof linkBlocks(connected, branch, "heat")).toBe("string");
    expect(typeof linkBlocks(connected, branch, "mix")).toBe("string");
    expect(typeof linkBlocks(connected, branch, "decision")).toBe("string");
  });
});

describe("Process canvas geometry", () => {
  it("shows cross-group transitions without mixing local and overview positions", () => {
    const draft = structuredClone(plan);
    draft.blocks[0].position = { x: 1700, y: -800 };
    const overview = expandedGraph(draft);
    expect(overview.tiles).toHaveLength(plan.blocks.length);
    expect(overview.lines.flatMap((l) => l.edges)).toEqual(plan.edges);
    expect(overview.tiles.every((t) => !t.item.position)).toBe(true);
    expect(expandedGraph(draft, "warm").tiles.map((t) => t.item.name)).toEqual([
      "Preheating",
    ]);
    const member = diagramLayout(projectGraph(draft, "prep"), true);
    expect(member.y).toBeLessThan(-800);
    expect(member.x + member.width).toBeGreaterThan(1700 + member.w);
  });
  it("keeps all seven parallel tests in a single rank", () => {
    const blocks = Array.from({ length: 7 }, (_, i) => ({
      id: String(i),
      name: "Test " + i,
      kind: "activity" as const,
    }));
    const view = projectGraph({ blocks, edges: [], groups: [] });
    const layout = diagramLayout(view, true);
    const points = [...layout.points.values()];
    expect(new Set(points.map((p) => p.x)).size).toBe(1);
    expect(new Set(points.map((p) => p.y)).size).toBe(7);
  });
});
