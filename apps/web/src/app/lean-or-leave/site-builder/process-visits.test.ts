import { describe, expect, it } from "vitest";
import { arrivalModule } from "./arrival-module";
import { emptySite } from "./example";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { visitsAt } from "./process-visits";
import { insertShared } from "./shared-process";

function singleTruck() {
  const def = arrivalModule();
  const site = { ...emptySite(), processComponents: [def] };
  const model: ProcessGraph = {
    groups: [],
    edges: [],
    blocks: [
      { id: "arrival", kind: "activity", name: "Truck arrival", minutes: 2 },
    ],
  };
  const use = insertShared(model, def);
  if (typeof use === "string") throw Error(use);
  const { graph } = use;
  const papers = graph.groups[0].shared!.members.find(
    (m) => m.key === "papers",
  )!.id;
  graph.edges.push({ from: "arrival", to: papers, kind: "control" });
  return { site, graph, papers };
}

describe("Temporary visits", () => {
  it("does not turn a blocked predecessor into a truck on site", () => {
    const { site, graph } = singleTruck();
    graph.blocks[0] = {
      id: "arrival",
      kind: "wait",
      name: "Await access",
      signal: "token",
    };
    const run = simulateProcess(site, graph);
    expect(run.complete).toBe(false);
    const [visit] = visitsAt(site, graph, run, run.duration);
    expect(visit).toMatchObject({
      status: "Not started",
      present: false,
      waiting: false,
      occupied: [],
    });
    expect(visit.location).toBeUndefined();
    expect(visit.requested).toBeUndefined();
  });

  it("reports the true blocked step and never marks an unstaffed gate as occupied", () => {
    const { site, graph, papers } = singleTruck();
    // An unvisited downstream block can appear first in the library.
    graph.groups[0].shared!.members.reverse();
    const plant = { ...site, teams: { Warehouse: [] } };
    graph.blocks.push({
      id: "later",
      kind: "activity",
      name: "Unrelated work",
      minutes: 12,
    });
    const run = simulateProcess(plant, graph);
    expect(run.steps.find((s) => s.blockId === papers)?.state).toBe("blocked");
    for (const minute of [2, 12]) {
      const [visit] = visitsAt(plant, graph, run, minute);
      expect(visit).toMatchObject({
        present: true,
        waiting: true,
        requested: "Gatehouse",
        when: 2,
        occupied: [],
      });
      expect(visit.location).toBeUndefined();
      expect(visit.status).toContain("Warehouse staffing");
    }
  });

  it("does not put the truck at the gate during an incoming handover", () => {
    const { site, graph } = singleTruck();
    graph.edges.at(-1)!.minutes = 7;
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(visitsAt(site, graph, run, 8)[0]).toMatchObject({
      status: "Expected",
      present: false,
      occupied: [],
    });
    expect(visitsAt(site, graph, run, 9)[0]).toMatchObject({
      location: "Gatehouse",
      present: true,
      waiting: false,
    });
  });

  it("retains a reservation when a state machine is waiting for a signal", () => {
    const { site, graph, papers } = singleTruck();
    const step = graph.blocks.find((b) => b.id === papers)!;
    step.states = [
      { id: "start", name: "Wait for ID", minutes: 1, signal: "identified" },
    ];
    graph.blocks.push({
      id: "id",
      kind: "message",
      name: "Identify",
      minutes: 5,
      signal: "identified",
    });
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(visitsAt(site, graph, run, 4)[0]).toMatchObject({
      present: true,
      waiting: true,
      location: "Gatehouse",
      occupied: [step.assetId],
    });
  });
});
