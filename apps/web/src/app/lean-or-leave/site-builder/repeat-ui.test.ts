import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { CycleLog } from "./cycle-log";
import { emptySite } from "./example";
import {
  simulateProcess,
  type ProcessBlock,
  type ProcessGraph,
  type ProcessResult,
} from "./process-v7";
import { ModuleRepeatField } from "./repeat-fields";
import { cycleDuration } from "./v7-editor-canvas";
import { BlockFields } from "./v7-editor-fields";

const step: ProcessBlock = {
  id: "weigh",
  name: "Weigh",
  kind: "activity",
  minutes: 3,
  assetId: "scale",
  repeatCount: 2,
};
const graph: ProcessGraph = {
  blocks: [step],
  edges: [],
  groups: [],
  resources: [
    { id: "scale", name: "Scale A", capacity: 1 },
    { id: "backup", name: "Scale B", capacity: 1 },
  ],
};
function text(element: ReactElement) {
  return renderToStaticMarkup(element)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("Cycle settings", () => {
  it("only offers compatible controls and makes the duration unit explicit", () => {
    const fields = (block: ProcessBlock) =>
      text(
        createElement(BlockFields, {
          block,
          site: emptySite(),
          model: graph,
          change: () => {},
          saveGraph: () => {},
        }),
      );
    const fixed = fields(step);
    expect(cycleDuration(step)).toBe("2 × 3 min");
    expect(fixed).toContain("Cycles per activity");
    expect(fixed).toContain("Duration applies per cycle");
    expect(fixed).not.toContain("Carriers per trip");
    expect(fixed).not.toContain("Release resource after");
    expect(fixed).not.toContain("Times by crew size");
    expect(fixed).not.toContain("Add result");
    const single = { ...step, repeatCount: undefined };
    expect(fields(single)).toContain("Cycles per activity");
    expect(fields({ ...single, minutes: 0 })).not.toContain(
      "Cycles per activity",
    );
    expect(fields({ ...single, holdUntil: "done" })).not.toContain(
      "Cycles per activity",
    );
  });

  it("distinguishes inherited trips from a local whole-load override", () => {
    const block: ProcessBlock = {
      ...step,
      repeatCount: undefined,
      cargoAction: "store",
      carriersPerTrip: 2,
    };
    const local = (value?: number) =>
      createElement(ModuleRepeatField, {
        field: "carriersPerTrip",
        block,
        value,
        save: () => {},
      });
    expect(cycleDuration(block)).toBe("3 min/trip · up to 2");
    expect(text(local())).toContain("Duration applies per trip");
    expect(renderToStaticMarkup(local())).toContain(
      'placeholder="Default · 2"',
    );
    expect(renderToStaticMarkup(local(0))).toContain('value="0"');
    expect(text(local(0))).not.toContain("Duration applies per trip");
    expect(text(local(0))).toContain("Use 0 for one trip.");
  });
});

describe("Cycle history", () => {
  it("replays waits and assignments without revealing a later interruption or cancellation", () => {
    const result: ProcessResult = {
      duration: 13,
      complete: false,
      issues: [],
      criticalPath: [],
      personMinutes: 9,
      steps: [
        {
          blockId: "weigh",
          state: "blocked",
          reason: "Stopped",
          wait: 5,
          crew: ["b", "c"],
        },
      ],
      events: [
        { blockId: "weigh", at: 0, state: "ready", reason: "Ready" },
        { blockId: "weigh", at: 0, state: "waiting", reason: "Scale busy" },
        { blockId: "weigh", at: 2, state: "active", reason: "Cycle 1" },
        { blockId: "weigh", at: 7, state: "ready", reason: "Cycle 1 complete" },
        { blockId: "weigh", at: 7, state: "waiting", reason: "Scale busy" },
        { blockId: "weigh", at: 8, state: "waiting", reason: "No crew" },
        { blockId: "weigh", at: 10, state: "active", reason: "Cycle 2" },
        { blockId: "weigh", at: 13, state: "blocked", reason: "Stopped" },
      ],
      cycles: [
        {
          blockId: "weigh",
          index: 1,
          ready: 0,
          start: 2,
          end: 7,
          paused: 2,
          resourceId: "scale",
          crew: ["a"],
        },
        {
          blockId: "weigh",
          index: 2,
          ready: 7,
          start: 10,
          cancelledAt: 13,
          resourceId: "backup",
          crew: ["b", "c"],
        },
      ],
    };
    const at = (minute: number) =>
      text(
        createElement(CycleLog, {
          site: emptySite(),
          graph,
          result,
          minute,
          format: (n) => "t" + n,
        }),
      );
    expect(at(1)).toContain("Waiting · 1 min · Scale busy");
    expect(at(1)).not.toContain("Scale A");
    expect(at(4)).toContain(
      "Scale A t2 – now Starting crew · 1 Active · 2 min Waited 2 min",
    );
    expect(at(4)).not.toContain("Paused");
    expect(at(9)).toContain("Paused 2 min");
    expect(at(9)).toContain("Waiting · 2 min · No crew");
    expect(at(9)).not.toContain("Scale B");
    expect(at(11)).toContain(
      "Scale B t10 – now Starting crew · 2 Active · 1 min Waited 3 min",
    );
    expect(at(11)).not.toContain("Cancelled");
    expect(at(13)).toContain("1 complete · 0 active · 1 cancelled");
    expect(at(13)).toContain("Cancelled · 3 min");

    // If the process stops while queued it never acquires the second scale.
    result.events.splice(-2, 2, {
      blockId: "weigh",
      at: 10,
      state: "blocked",
      reason: "No crew",
    });
    result.cycles!.pop();
    expect(at(13)).toContain("1 complete · 0 active · 1 blocked");
    expect(at(13)).toContain("Blocked · 3 min · No crew");
    expect(at(13)).not.toContain("Scale B");
  });

  it("uses the observed load of each whole carrier and hides future assignments", () => {
    const example = addTruckArrivals(emptySite(), {
      groups: [],
      edges: [],
      blocks: [],
    });
    if (typeof example === "string") throw Error(example);
    const { site, graph } = example;
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    const at = (minute: number) =>
      text(createElement(CycleLog, { site, graph, result, minute }));
    expect(at(0)).toContain("No cycles started yet.");
    const first = at(
      result.cycles!.find((c) => c.carrierIds?.includes("IBC-01"))!.start,
    );
    expect(first).toContain(
      "Truck 1 · Store received carriers Trip 1 · IBC-01 Load · 1000 kg",
    );
    expect(first).not.toContain("IBC-02");
    const end = at(result.duration);
    expect(end).toContain("5 complete · 0 active");
    expect(end).toContain("Trip 3 · EUR-01 Load · 390 kg");
    expect(end).toContain(
      "Truck 3 · Store received carriers Trip 1 · EUR-02 Load · 100 kg",
    );
  });
});
