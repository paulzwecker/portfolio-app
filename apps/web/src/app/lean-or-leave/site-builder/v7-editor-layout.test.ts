import { describe, expect, it } from "vitest";
import {
  changeLevel,
  expandedGraph,
  diagramLayout,
  portHeight,
  dissolve,
  groupTiles,
  hierarchy,
  inlineGraph,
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
  it("opens only the requested branches and projects leaf connections across their boundaries", () => {
    const graph = groupTiles(
      plan,
      { id: "batch", name: "Batch" },
      new Set(["b:mix"]),
    );
    graph.edges = [
      ...graph.edges,
      { from: "heat", to: "mix", kind: "information" },
    ];
    const before = structuredClone(graph);
    const root = projectGraph(graph);
    const open = (...ids: string[]) => inlineGraph(graph, root, new Set(ids));
    expect(open("warm")).toBe(root);
    const partial = open("prep");
    expect(partial.visible.get("heat")).toBe("g:warm");
    expect(partial.visible.get("mix")).toBe("g:batch");
    expect(partial.lines.at(-1)).toEqual({
      from: "g:warm",
      to: "g:batch",
      edges: [graph.edges.at(-1)],
    });
    const nested = open("prep", "warm");
    expect(nested.visible.get("heat")).toBe("b:heat");
    expect(nested.visible.get("mix")).toBe("g:batch");
    expect(nested.lines.flatMap((line) => line.edges)).toEqual(graph.edges);
    const both = open("prep", "warm", "batch");
    expect(both.visible.get("mix")).toBe("b:mix");
    expect(both.tiles.map((t) => t.item.id).sort()).toEqual(
      graph.blocks.map((b) => b.id).sort(),
    );
    const inside = inlineGraph(
      graph,
      projectGraph(graph, "prep"),
      new Set(["warm"]),
    );
    expect(inside.visible.has("mix")).toBe(false);
    expect(inside.lines.flatMap((line) => line.edges)).toEqual(
      graph.edges.slice(0, 3),
    );
    expect(open()).toBe(root);
    expect(graph).toEqual(before);
  });

  it.each([true, false])(
    "keeps open groups, parallel siblings and all cards inside the fit bounds (wide=%s)",
    (wide) => {
      const graph = structuredClone(plan);
      graph.blocks[0].position = { x: -77, y: 540 };
      graph.groups.push({ id: "parallel", name: "Release" });
      graph.blocks.push({
        id: "release",
        groupId: "parallel",
        name: "Release",
        kind: "message",
      });
      graph.edges.push({ from: "release", to: "mix", kind: "information" });
      const before = structuredClone(graph);
      const view = inlineGraph(
        graph,
        projectGraph(graph),
        new Set(["prep", "warm", "parallel"]),
      );
      const { points, w, h, frames, width, height } = diagramLayout(view, wide);
      expect(points.size).toBe(graph.blocks.length);
      expect(frames).toHaveLength(3);
      for (const f of frames) {
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.y).toBeGreaterThanOrEqual(0);
        expect(f.x + f.width).toBeLessThanOrEqual(width);
        expect(f.y + f.height).toBeLessThanOrEqual(height);
        for (const block of graph.blocks) {
          const p = points.get("b:" + block.id)!;
          if (f.tile.members.includes(block)) {
            expect(p.x >= f.x && p.x + w <= f.x + f.width).toBe(true);
            expect(p.y >= f.y + 44 && p.y + h <= f.y + f.height).toBe(true);
          } else {
            expect(
              p.x + w <= f.x ||
                p.x >= f.x + f.width ||
                p.y + h <= f.y ||
                p.y >= f.y + f.height,
            ).toBe(true);
          }
        }
      }
      const cards = [...points.values()];
      for (const [i, a] of cards.entries())
        for (const b of cards.slice(i + 1))
          expect(Math.abs(a.x - b.x) >= w || Math.abs(a.y - b.y) >= h).toBe(
            true,
          );
      expect(graph).toEqual(before);
    },
  );

  it.each([true, false])(
    "keeps six outcome connectors clear of neighbours and inside nested frames (wide=%s)",
    (wide) => {
      const heights = new Map([["b:decision", portHeight(6)]]);
      const root = projectGraph(plan);
      for (const view of [
        projectGraph(plan, "prep"),
        inlineGraph(plan, root, new Set(["prep", "warm"])),
      ]) {
        const { points, w, h, x, y, width, height, frames } = diagramLayout(
          view,
          wide,
          heights,
        );
        const decision = points.get("b:decision")!;
        expect(portHeight(6)).toBeGreaterThan(h);
        expect(decision.x).toBeGreaterThanOrEqual(x);
        expect(decision.x + w).toBeLessThanOrEqual(x + width);
        expect(decision.y + portHeight(6)).toBeLessThanOrEqual(y + height);
        for (const [key, p] of points) {
          if (key === "b:decision") continue;
          expect(
            Math.abs(decision.x - p.x) >= w ||
              decision.y + portHeight(6) <= p.y ||
              p.y + h <= decision.y,
          ).toBe(true);
        }
        const prep = frames.find((f) => f.tile.item.id === "prep");
        if (prep)
          expect(decision.y + portHeight(6)).toBeLessThan(prep.y + prep.height);
      }
    },
  );

  it("lays out the test before the decision even when a later step requests another sample", () => {
    const graph: ProcessGraph = {
      groups: [],
      blocks: [
        { id: "gate", name: "Disposition", kind: "decision" },
        { id: "request", name: "Request retest", kind: "message" },
        {
          id: "test",
          name: "Test",
          kind: "activity",
          outcomes: [
            { id: "pass", name: "Passed", probability: 80 },
            { id: "repeat", name: "Retest", probability: 20 },
          ],
        },
      ],
      edges: [
        { from: "test", to: "gate", kind: "information" },
        { from: "gate", to: "request", when: "repeat", retryLimit: 1 },
        { from: "request", to: "test", kind: "control" },
      ],
    };
    const view = projectGraph(graph);
    const { points } = diagramLayout(view, true);
    expect(points.get("b:test")!.x).toBeLessThan(points.get("b:gate")!.x);
    expect(points.get("b:gate")!.x).toBeLessThan(points.get("b:request")!.x);
    expect(view.lines).toHaveLength(3);
  });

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
