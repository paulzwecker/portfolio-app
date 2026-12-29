import { describe, expect, it } from "vitest";
import { defaultSupport } from "./support";
import {
  editPlantWorkflows,
  workflowGraph,
  workflowIds,
} from "./support-workflows";
import { werkSite } from "./werk-v7";
import { isProcessGraph } from "./process-v7";
import { standardWeek } from "./week-defaults";
import { weekRoutes } from "./week-routes";
import { projectedProcess } from "./process-board";

describe("plant workflows in the editor", () => {
  it("projects all weekly workflows as connected steps, including parallel inspection and notification", () => {
    const rules = defaultSupport();
    const before = structuredClone(rules);
    for (const id of workflowIds) {
      const { graph, labels } = workflowGraph(id, rules);
      expect(isProcessGraph(graph)).toBe(true);
      expect(
        graph.blocks.filter((b) => !graph.edges.some((e) => e.to === b.id)),
      ).toHaveLength(1);
      expect(labels.size).toEqual(graph.blocks.length);
    }
    const { graph } = workflowGraph("intake", rules);
    expect(graph.edges.filter((e) => e.to === "schedule")).toEqual([
      { from: "transport", to: "schedule", kind: "material" },
      { from: "notice", to: "schedule", kind: "information" },
    ]);
    expect(rules).toEqual(before);
  });
  it("shows delivery changes in product defaults and leaves customized times intact", () => {
    const site = werkSite();
    const before = structuredClone(site);
    const workflow = site.workflows![0];
    const unload = workflow.graph.blocks.find((b) => b.id === "unload")!;
    unload.minutes = 29;
    const settings = site.support!;
    const next = editPlantWorkflows(site, {
      ...settings,
      supply: { ...settings.supply, travel: 13 },
    });
    expect(
      next.workflows![0].graph.blocks.find((b) => b.id === "unload")?.minutes,
    ).toBe(29);
    expect(
      next.workflows![0].graph.blocks.find((b) => b.id === "direct")?.minutes,
    ).toBe(13);
    expect(
      next.workflows![1].graph.blocks.find((b) => b.id === "unload")?.minutes,
    ).toBe(settings.oven.unload + 13);
    expect(next.workflows![2]).toEqual(before.workflows![2]);
    const projection = projectedProcess(
      next,
      site.products[0],
      weekRoutes(next).routes,
    );
    expect(
      projection.graph.blocks.find((b) => b.id === "direct")?.minutes,
    ).toBe(13);
    expect(site.support).toEqual(before.support);
    expect(site.workflows![1]).toEqual(before.workflows![1]);
  });
  it("shows fleet approach only for shared vehicle dispatch", () => {
    const site = werkSite();
    const config = site.support!;
    expect(workflowGraph("supply", config).labels.has("return")).toBe(true);
    const plan = workflowGraph("supply", config, {
      ...standardWeek(),
      dynamicLogistics: true,
      returnMinutes: 7,
    });
    expect(plan.labels.get("approach")).toBe("7 min if needed");
    expect(plan.labels.has("return")).toBe(false);
    const blocked = workflowGraph(
      "supply",
      config,
      { ...standardWeek(), dynamicLogistics: true, plantFleet: true },
      true,
    );
    expect(blocked.labels.get("fleet")).toBe("Shared fleet unavailable");
  });
});
