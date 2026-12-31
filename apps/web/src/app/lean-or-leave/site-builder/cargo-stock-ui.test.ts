import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { CargoLog } from "./cargo-log";
import { cargoStockAt } from "./cargo-stock";
import { CargoStockLog } from "./cargo-stock-log";
import { emptySite } from "./example";
import { simulateProcess, type ProcessBlock } from "./process-v7";
import { BlockFields } from "./v7-editor-fields";

function example() {
  const draft = addTruckArrivals(emptySite(), {
    blocks: [],
    edges: [],
    groups: [],
  });
  if (typeof draft === "string") throw Error(draft);
  return draft;
}

describe("Cargo in storage", () => {
  it("replays actual stock, quarantine and release without looking ahead", () => {
    const { site, graph } = example();
    // Fix docking at its minimum for the IBC-first snapshot. The
    // independent late-arrival case is covered in arrival-module.test.
    const result = simulateProcess(site, graph, {}, (block) =>
      block.holdUntil ? block.minutes : undefined,
    );
    expect(result.issues).toEqual([]);
    const stockAt = (minute: number) =>
      renderToStaticMarkup(
        createElement(CargoStockLog, { site, graph, result, minute }),
      )
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
    const end = (action: string) =>
      Math.min(
        ...graph.blocks
          .filter((b) => b.cargoAction === action)
          .map((b) => result.steps.find((s) => s.blockId === b.id)!.end!),
      );
    expect(stockAt(0)).not.toContain("IBC-01");
    const moving = stockAt(end("store") - 1);
    expect(moving).toContain("1 slot reserved");
    expect(moving).toContain("2 occupied slots");
    expect(moving).toContain("Stored 2000 kg");
    expect(moving).toContain("Stored 0 kg");
    expect(moving).toContain("In transit · Receiving store");
    const receiving = stockAt(end("store"));
    expect(receiving).toContain("3 occupied slots · 0 units available");
    expect(receiving).toContain("Stored 390 kg Available 0 kg");
    expect(receiving).toContain("Stored · Receiving store Testing");
    expect(receiving).toContain("Awaiting result 2390 kg Blocked 0 kg");
    expect(receiving).not.toContain("Blocked Actual");
    expect(receiving).not.toContain("Released");
    const full = stockAt(end("inspect") - 1);
    expect(full).toContain("Receiving store · 5 of 5 slots occupied");
    expect(full).toContain("Stored 3000 kg Available 0 kg");
    const final = stockAt(result.duration);
    expect(final).toContain("5 occupied slots · 7 units available");
    expect(final).toContain("Stored 3000 kg Available 3000 kg");
    expect(final).toContain(
      "In storage 3490 kg Available 3100 kg Awaiting result 0 kg Blocked 390 kg",
    );
    expect(final).toContain("Stored 390 kg Available 0 kg");
    expect(final).toContain("Blocked Actual 190 kg Available 0 kg");
    expect(stockAt(0)).toContain("No cargo received yet.");
    const combined = renderToStaticMarkup(
      createElement(CargoLog, {
        site,
        graph,
        result,
        minute: result.duration,
      }),
    );
    expect(combined).toContain("Stock by unit");
    expect(combined).not.toContain("No stock or quality release");
  });

  it("keeps a legacy putaway atomic when the trip size is absent", () => {
    const { site, graph } = example();
    for (const block of graph.blocks) delete block.carriersPerTrip;
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    const store = graph.blocks.find((block) => block.cargoAction === "store")!;
    const step = result.steps.find((s) => s.blockId === store.id)!;
    const states = (minute: number) =>
      cargoStockAt(result, minute)
        .filter((row) => row.sourceId === store.cargoSource)
        .map((row) => row.state);
    expect(states(step.end! - 1)).toEqual(Array(4).fill("moving"));
    expect(states(step.end!)).toEqual(Array(4).fill("stored"));
    expect(result.cycles ?? []).toHaveLength(0);
  });

  it("accounts for stock reserved by a running withdrawal until physical pickup", () => {
    const { site, graph } = example();
    const source = graph.blocks.find((b) => b.cargo?.length === 1)!;
    graph.blocks.push({
      id: "pick",
      name: "Issue to production",
      kind: "activity",
      minutes: 5,
      cargoAction: "issue",
      cargoSource: source.id,
    });
    graph.edges.push({ from: source.id, to: "pick" });
    const result = simulateProcess(site, graph);
    const start = result.steps.find((s) => s.blockId === "pick")!.start!;
    const summary = (minute: number) =>
      renderToStaticMarkup(
        createElement(CargoStockLog, { site, graph, result, minute }),
      )
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
    expect(summary(start)).toContain("Reserved for issue 1000 kg");
    expect(summary(start)).toContain("In storage 3490 kg");
    expect(summary(start + 5)).toContain("In storage 2490 kg");
    expect(summary(start + 5)).not.toContain("Reserved for issue");
  });

  it("keeps inspection outcomes fixed and restricts the form to compatible fields", () => {
    const {
      site,
      def: { graph: model },
    } = example();
    const html = (block: ProcessBlock) =>
      renderToStaticMarkup(
        createElement(BlockFields, {
          site,
          model,
          block,
          change: () => {},
          saveGraph: () => {},
        }),
      );
    const store = model.blocks.find((b) => b.cargoAction === "store")!;
    expect(html(store)).toContain("Storage destination");
    expect(html(store)).toContain("New storage destination");
    expect(html(store)).not.toContain("Output material");
    const lab = model.blocks.find((b) => b.cargoAction === "inspect")!;
    expect(html(lab)).toContain("Release chance (%)");
    expect(html(lab)).not.toContain("Add result");
    expect(html(lab)).not.toContain("Times by crew size");
    const issue = html({ ...store, cargoAction: "issue", to: undefined });
    expect(issue).toContain("Cargo material");
    expect(issue).toContain("Demo · Liquid resin");
    expect(issue).not.toContain("Demo · Dry filler");
    expect(issue).not.toContain("Storage destination");
    expect(html({ ...store, cargoAction: "remove", to: undefined })).toContain(
      "Only stored, blocked cargo",
    );
    expect(html(model.blocks.find((b) => b.id === "papers")!)).not.toContain(
      "Stock action",
    );
  });
});
