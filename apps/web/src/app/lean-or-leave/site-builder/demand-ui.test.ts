import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { CycleLog } from "./cycle-log";
import { DemandLog } from "./demand-log";
import { DemandInput } from "./cargo-stock-fields";
import { emptySite } from "./example";
import { simulateProcess } from "./process-v7";
import { ModuleRepeatField } from "./repeat-fields";
import { BlockFields } from "./v7-editor-fields";

function text(element: ReactElement) {
  return renderToStaticMarkup(element)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function demo(quantity = 1200, reject = false) {
  const sample = addTruckArrivals(
    emptySite(),
    { groups: [], edges: [], blocks: [] },
    undefined,
    undefined,
    "demand",
  );
  if (typeof sample === "string") throw Error(sample);
  const { site, graph } = sample;
  const supply = graph.blocks.find((b) => b.cargoAction === "supply")!;
  supply.demandQuantity = quantity;
  const lab = graph.blocks.find((b) => b.cargoAction === "inspect")!;
  const result = simulateProcess(
    site,
    graph,
    reject ? { forcedOutcomes: { [lab.id]: "rejected" } } : {},
  );
  const at = (minute = result.duration) =>
    text(createElement(DemandLog, { site, graph, result, minute }));
  return { site, graph, supply, result, at };
}

describe("Production demand", () => {
  it("tracks quantities independently of the pallet label and shows only observed handovers", () => {
    const { at, result, site, graph } = demo();
    expect(result.issues).toEqual([]);
    expect(at(0)).toContain("Not requested yet");
    expect(at(59)).not.toContain("Requested at");
    expect(at(60)).toContain("Shared forklift occupied");
    expect(at(77)).toContain("Waiting for quality release");
    expect(at(77)).toContain("Delivered 0 kg");
    expect(at(78)).toContain(
      "Delivered 0 kg In transit 400 kg Outstanding 1200 kg",
    );
    expect(at(100)).toContain(
      "Delivered 800 kg In transit 0 kg Outstanding 400 kg",
    );
    expect(at(127)).toContain(
      "Delivered 800 kg In transit 400 kg Outstanding 400 kg",
    );
    expect(at(99)).not.toContain("Mix batch waiting");
    expect(at(127)).toContain("Mix batch waiting for material since +100 min");
    expect(at(127)).not.toContain("Mix batch started");
    expect(at(128)).toContain(
      "Delivered 1200 kg In transit 0 kg Outstanding 0 kg",
    );
    expect(at(128)).toContain("Filled at +128 min");
    expect(at(128)).toContain("Waited 53 min");
    expect(at(128)).toContain("Mix batch started at +128 min");
    expect(at(128)).toContain(
      "Material arrived 28 min after the other inputs.",
    );
    const cycles = text(
      createElement(CycleLog, { site, graph, result, minute: 128 }),
    );
    expect(cycles).toContain("Trip 1 · PAL-1 (Truck 1) Load · 400 kg");
    expect(cycles).toContain("Trip 3 · PAL-1 (Truck 2) Load · 400 kg");
  });
  it("shows a real surplus and separates delivery from the scheduled production start", () => {
    const { at } = demo(750);
    expect(at(99)).toContain("Delivered 800 kg In transit 0 kg Surplus 50 kg");
    expect(at(99)).not.toContain("Mix batch started");
    expect(at(100)).toContain("Mix batch started at +100 min");
  });
  it("shows a blocked request only once the remaining delivery cannot be filled", () => {
    const { at } = demo(1200, true);
    expect(at(75)).not.toContain("Blocked");
    expect(at()).toContain("Blocked");
    expect(at()).toContain(
      "Delivered 800 kg In transit 0 kg Outstanding 400 kg",
    );
    expect(at()).not.toContain("Mix batch started");
  });
  it("offers a pooled supply action, quantity and trip size without a source selector", () => {
    const { site, graph, supply } = demo();
    const fields = text(
      createElement(BlockFields, {
        site,
        model: graph,
        block: supply,
        change: () => {},
        saveGraph: () => {},
      }),
    );
    expect(fields).toContain("Supply production demand");
    expect(fields).toContain("Demand material");
    expect(fields).toContain("Minimum quantity (kg)");
    expect(fields).toContain("Carriers per trip");
    expect(fields).not.toContain("Source manifest");
    expect(fields).not.toContain("Whole manifest");
    expect(fields).not.toContain("Leave blank for one trip");
    const shared = createElement(ModuleRepeatField, {
      field: "carriersPerTrip",
      block: supply,
      save: () => {},
    });
    expect(text(shared)).not.toContain("Use 0 for one trip");
    expect(renderToStaticMarkup(shared)).toContain('min="1"');
    const linked = createElement(DemandInput, {
      unit: "kg",
      inherit: 1200,
      save: () => {},
    });
    expect(renderToStaticMarkup(linked)).toContain(
      'placeholder="Default · 1200"',
    );
    expect(renderToStaticMarkup(linked)).not.toContain("required");
  });
});
