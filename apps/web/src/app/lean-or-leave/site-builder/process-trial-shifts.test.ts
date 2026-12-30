import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Shift } from "./model";
import { ProcessAnalysis } from "./process-analysis";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { assignTeam, shiftTemplate } from "./shift-model";
import { BlockFields } from "./v7-editor-fields";
import { weekExample } from "./week-routes";

function fixture() {
  const site = weekExample();
  const day = shiftTemplate("8/5", "day");
  const person = assignTeam(
    { id: "P001", name: "P001", shift: "Früh", skills: [] },
    day,
    0,
  );
  site.shiftModels = [day];
  site.people = [person];
  site.teams = {
    Lab: [{ ...person, id: "L001" }],
    Warehouse: [{ ...person, id: "W001" }],
  };
  const graph: ProcessGraph = {
    groups: [],
    blocks: [
      {
        id: "load",
        name: "Load",
        owner: "Production",
        kind: "activity",
        minutes: 5,
        people: 1,
      },
    ],
    edges: [],
  };
  site.workflows = [{ id: "load", name: "Trial", graph }];
  return { site, graph };
}

describe("Standalone process trials and shift models", () => {
  it("uses the first Monday roster in the analysis limits and the simulation", () => {
    const { site, graph } = fixture();
    const html = (shift: Shift) =>
      renderToStaticMarkup(
        createElement(ProcessAnalysis, {
          site,
          trial: { modelId: "load", options: { shift } },
          onTrial: () => {},
          tryWeek: () => {},
          back: () => {},
          edit: () => {},
        }),
      );
    expect(html("Früh")).toContain("No production operators on duty at 06:00");
    expect(simulateProcess(site, graph, { shift: "Früh" }).complete).toBe(
      false,
    );
    expect(html("Spät")).toContain("<strong>1 of 1</strong>");
    expect(simulateProcess(site, graph, { shift: "Spät" }).complete).toBe(true);
    expect(html("Nacht")).toContain("No production operators on duty at 22:00");
  });
  it.each(["Warehouse", "Lab"] as const)(
    "shows real %s coverage in the editor",
    (owner) => {
      const { site, graph } = fixture();
      const block = graph.blocks[0];
      block.owner = owner;
      const html = renderToStaticMarkup(
        createElement(BlockFields, {
          site,
          model: graph,
          block,
          change: () => {},
        }),
      );
      expect(html).toContain(
        owner +
          " staffing · First Monday · 0 at 06:00 · 1 at 14:00 · 0 at 22:00",
      );
      expect(simulateProcess(site, graph, { shift: "Früh" }).complete).toBe(
        false,
      );
      expect(simulateProcess(site, graph, { shift: "Spät" }).complete).toBe(
        true,
      );
    },
  );
});
