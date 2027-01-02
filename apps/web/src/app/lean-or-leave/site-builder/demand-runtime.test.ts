import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cargoStockAt, inspectionOutcomes } from "./cargo-stock";
import { DemandLog } from "./demand-log";
import { departmentStaff } from "./department-staff";
import { createAsset, emptySite } from "./example";
import { defaultPlace } from "./places";
import { blankMaterial } from "./materials";
import type { Material } from "./model";
import type { CargoUnit } from "./process-cargo";
import { processOutlook } from "./process-outlook";
import {
  simulateProcess,
  type ProcessBlock,
  type ProcessGraph,
  type ProcessResult,
} from "./process-v7";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess } from "./process-v7-runtime";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { weekExample } from "./week-routes";

function task(id: string, minutes: number): ProcessBlock {
  return { kind: "activity", id, name: id, minutes };
}
function example(capacity = 6, site = emptySite()) {
  const resin = {
    ...blankMaterial("resin"),
    name: "Resin",
    container: "Drum",
    quantity: 80,
    containersPerSlot: 2,
  };
  const filler = { ...resin, id: "powder", name: "Powder" };
  site.materials = [...(site.materials ?? []), resin, filler];
  const graph: ProcessGraph = {
    groups: [],
    resources: [
      { id: "rack", name: "Storage", capacity },
      { id: "lift", name: "Lift", capacity: 1 },
    ],
    blocks: [],
    edges: [],
  };
  function receipt(
    id: string,
    unload = 2,
    test = 5,
    pallets = 1,
    material: Material = resin,
  ) {
    // Identical lot, carrier and drum labels on independent visit manifests.
    const cargo: CargoUnit[] = Array.from({ length: pallets }, (_, i) => ({
      id: "D" + i,
      lot: "L",
      carrierId: "P" + i,
      expected: material.quantity,
      materialId: material.id,
      container: material.container,
      unit: material.unit,
    }));
    const store: ProcessBlock = {
      ...task("put" + id, 3),
      cargoAction: "store",
      cargoSource: id,
      carriersPerTrip: 4,
      to: "rack",
    };
    const lab: ProcessBlock = {
      ...task("lab" + id, test),
      cargoAction: "inspect",
      cargoSource: id,
      outcomes: inspectionOutcomes(),
    };
    graph.blocks.push({ ...task(id, unload), cargo }, store, lab);
    graph.edges.push({ from: id, to: store.id }, { from: id, to: lab.id });
    return { cargo, store, lab };
  }
  function demand(id: string, amount: number, capacity = 2) {
    const block: ProcessBlock = {
      ...task(id, 4),
      owner: "Warehouse",
      people: 1,
      assetId: "lift",
      cargoAction: "supply",
      materialId: resin.id,
      demandQuantity: amount,
      carriersPerTrip: capacity,
    };
    graph.blocks.push(block, task("mix" + id, 10));
    graph.edges.push({ from: id, to: "mix" + id });
    return block;
  }
  return { site, graph, receipt, demand, filler, resin };
}
function trips(run: ProcessResult, id = "need") {
  return (run.cycles ?? []).filter((c) => c.blockId === id);
}
function step(run: ProcessResult, id = "need") {
  return run.steps.find((s) => s.blockId === id)!;
}
describe("Scheduled demand for inspected stock", () => {
  it("takes a partial load, releases the lift and starts production only after the remaining pickup", () => {
    const { site, graph, receipt, demand } = example();
    receipt("A");
    receipt("B", 22);
    demand("need", 150);
    graph.blocks.push(task("pause", 13), {
      ...task("other", 7),
      assetId: "lift",
      people: 1,
      owner: "Warehouse",
    });
    graph.edges.push({ from: "pause", to: "other" });
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(trips(run)).toMatchObject([
      { ready: 0, start: 7, end: 11, carrierIds: ["P0"], sourceIds: ["A"] },
      { ready: 11, start: 27, end: 31, carrierIds: ["P0"], sourceIds: ["B"] },
    ]);
    expect(step(run, "other")).toMatchObject({ start: 13, end: 20 });
    expect(step(run)).toMatchObject({
      start: 7,
      end: 31,
      wait: 23,
      state: "done",
    });
    expect(run.personMinutes).toBe(15);
    expect(step(run, "mixneed")).toMatchObject({ start: 31, end: 41 });
    expect(cargoStockAt(run, 11)).toMatchObject([
      { sourceId: "A", blockId: "need", state: "issued" },
    ]);
    expect(cargoStockAt(run, 30)).toMatchObject([
      { sourceId: "A", state: "issued" },
      {
        sourceId: "B",
        state: "stored",
        quality: "released",
        reserved: true,
        available: 0,
      },
    ]);
    expect(
      cargoStockAt(run).every(
        (c) => c.blockId === "need" && c.state === "issued",
      ),
    ).toBe(true);
    expect(run.criticalPath).toContain("labB");
  });
  it("uses availability order, breaks ties by actual arrival and keeps the surplus carrier in storage", () => {
    const { site, graph, receipt, demand, filler } = example();
    receipt("B", 4, 6);
    receipt("A", 2, 8);
    receipt("C", 6, 1);
    receipt("D", 1, 3, 1, filler);
    demand("need", 81, 3);
    graph.blocks.push(task("call", 12));
    graph.edges.push({ from: "call", to: "need" });
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(trips(run)).toMatchObject([
      { start: 12, end: 16, carrierIds: ["P0", "P0"], sourceIds: ["C", "A"] },
    ]);
    expect(
      cargoStockAt(run)
        .filter((row) => row.available)
        .map((row) => row.sourceId),
    ).toEqual(["D", "B"]);
  });
  it("never splits a carrier or dispatches an extra one due to decimal arithmetic", () => {
    const { site, graph, receipt, demand, resin } = example();
    resin.quantity = 0.1;
    const { cargo } = receipt("A", 2, 5, 4);
    cargo.push({ ...cargo[0], id: "extra" });
    demand("need", 0.15);
    demand("next", 0.3);
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(trips(run)).toMatchObject([{ carrierIds: ["P0"] }]);
    expect(trips(run, "next")).toMatchObject([
      { carrierIds: ["P1", "P2"] },
      { carrierIds: ["P3"] },
    ]);
    expect(cargoStockAt(run).filter((c) => c.blockId === "need")).toHaveLength(
      2,
    );
  });
  it("leaves a decimal surplus untouched at a ten-pack boundary", () => {
    const { site, graph, receipt, demand, resin } = example(11);
    resin.quantity = 0.1;
    const { store } = receipt("A", 2, 5, 11);
    store.carriersPerTrip = 11;
    demand("need", 1, 4);
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(trips(run).map((c) => c.carrierIds!.length)).toEqual([4, 4, 2]);
    expect(cargoStockAt(run).filter((row) => row.available)).toMatchObject([
      { carrierId: "P10", available: 0.1 },
    ]);
  });

  it("fills a decimal demand across three manifests without taking a spare pallet", () => {
    const { site, graph, receipt, demand, resin } = example(185);
    resin.quantity = 5.387;
    for (const id of ["A", "B", "C"]) {
      receipt(id, 2, 5, id === "C" ? 57 : 64).store.carriersPerTrip = 64;
    }
    // A naive running sum of these 184 carriers falls short by 5e-12.
    const request = demand("need", 991.208, 64);
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(trips(result).map((trip) => trip.carrierIds!.length)).toEqual([
      64, 64, 56,
    ]);
    expect(step(result).state).toBe("done");
    expect(cargoStockAt(result).filter((row) => row.available)).toHaveLength(1);
    const log = renderToStaticMarkup(
      createElement(DemandLog, {
        site,
        graph,
        result,
        minute: result.duration,
      }),
    );
    expect(log).toContain("1 of 1 filled");
    expect(log).toContain("Delivered <strong>991.208 kg</strong>");
    expect(log).not.toContain("Surplus");

    // A genuine shortfall at this scale still needs another whole carrier.
    request.demandQuantity = 991.20800000001;
    const short = simulateProcess(site, graph);
    expect(trips(short).at(-1)?.carrierIds).toHaveLength(57);
  });

  it("selects only accepted consignments across many manifests, even when the first is refused", () => {
    const { site, graph, receipt, demand } = example(24);
    const options: { forcedOutcomes: Record<string, string> } = {
      forcedOutcomes: {},
    };
    const accepted: string[] = [];
    for (let i = 0; i < 24; i++) {
      const id = "load" + i;
      receipt(id);
      const gate = "gate" + i;
      const choice = "choice" + i;
      const refused = i % 3 === 0;
      if (refused) options.forcedOutcomes[gate] = "rejected";
      else accepted.push(id);
      graph.blocks.push(
        { ...task(gate, 1), outcomes: inspectionOutcomes() },
        { id: choice, name: choice, kind: "decision" },
        { id: "skip" + i, name: "Return", kind: "event" },
      );
      graph.edges.push(
        { from: gate, to: choice },
        { from: choice, to: id, when: "released" },
        { from: choice, to: "skip" + i, when: "rejected" },
      );
    }
    demand("need", accepted.length * 80, 6);
    const run = simulateProcess(site, graph, options);
    expect(run.issues).toEqual([]);
    expect(trips(run).flatMap((c) => c.sourceIds)).toEqual(accepted);
    expect(cargoStockAt(run).map((c) => c.sourceId)).toEqual(accepted);
    options.forcedOutcomes.gate1 = "rejected";
    const short = simulateProcess(site, graph, options);
    expect(short.complete).toBe(false);
    expect(step(short, "mixneed").start).toBeUndefined();
    expect(trips(short).flatMap((c) => c.sourceIds)).toEqual(accepted.slice(1));
  });

  it("settles a repeated manifest issue if a parallel demand takes the last carrier", () => {
    const { site, graph, receipt, demand } = example();
    receipt("A", 2, 5, 3);
    demand("need", 160, 1);
    graph.blocks.push({
      ...task("legacy", 4),
      cargoSource: "A",
      cargoAction: "issue",
      carriersPerTrip: 1,
    });
    graph.edges.push({ from: "A", to: "legacy" });
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(trips(run).map((c) => c.carrierIds)).toEqual([["P0"], ["P2"]]);
    expect(trips(run, "legacy")).toMatchObject([{ carrierIds: ["P1"] }]);
    expect(step(run, "legacy")).toMatchObject({ state: "done", end: 11 });
  });

  it("uses a later released pallet without reading future checks, approvals or refusals", () => {
    const { site, graph, receipt, demand } = example();
    receipt("A");
    receipt("B", 22);
    demand("need", 80);
    const ok = simulateProcess(site, graph);
    const options = { forcedOutcomes: { labA: "rejected" } };
    const held = simulateProcess(site, graph, options);
    const at = (minute: number) =>
      processOutlook(site, graph, options, held, minute);
    expect(held.issues).toEqual([]);
    expect(at(6)).toEqual(processOutlook(site, graph, {}, ok, 6));
    expect(at(6).rows.find((r) => r.id === "mixneed")!.forecast.start).toBe(11);
    expect(at(7).rows.find((r) => r.id === "mixneed")!.forecast.start).toBe(31);
    expect(trips(held)).toMatchObject([{ start: 27, sourceIds: ["B"] }]);
    expect(cargoStockAt(held)).toMatchObject([
      { state: "stored", quality: "blocked" },
      { state: "issued", quality: "released" },
    ]);
  });
  it("reserves each picked pallet only once when two demands compete without a common machine", () => {
    const { site, graph, receipt, demand } = example();
    receipt("A", 2, 5, 2);
    demand("first", 160, 1);
    delete demand("second", 160, 1).assetId;
    const run = simulateProcess(site, graph);
    expect(trips(run, "first")).toMatchObject([
      { start: 7, end: 11, carrierIds: ["P0"] },
    ]);
    expect(trips(run, "second")).toMatchObject([
      { start: 7, end: 11, carrierIds: ["P1"] },
    ]);
    expect(run.complete).toBe(false);
    for (const id of ["first", "second"]) {
      expect(step(run, id).state).toBe("blocked");
      expect(step(run, id).reason).toMatch(/additional cargo/);
      expect(step(run, "mix" + id).start).toBeUndefined();
    }
  });
  it("keeps a short or damaged carrier blocked and never spends a missing pack", () => {
    const { site, graph, receipt, demand } = example();
    const { cargo } = receipt("A", 2, 5, 4);
    cargo[0].damaged = true;
    cargo[1].actual = 75;
    cargo[2].actual = 0;
    demand("need", 100, 4);
    const run = simulateProcess(site, graph);
    expect(trips(run)).toMatchObject([{ carrierIds: ["P3"] }]);
    expect(step(run).reason).toContain("blocked by quality");
    expect(step(run, "mixneed").start).toBeUndefined();
    expect(cargoStockAt(run).map((r) => r.state)).toEqual([
      "stored",
      "stored",
      "issued",
    ]);
  });
  it("keeps rejected stock in the only slot until physical collection", () => {
    const { site, graph, receipt, demand } = example(1);
    receipt("A");
    receipt("B", 6, 2);
    demand("need", 80);
    graph.blocks.push(task("delay", 14), {
      ...task("remove", 4),
      cargoSource: "A",
      cargoAction: "remove",
      carriersPerTrip: 1,
    });
    graph.edges.push(
      { from: "delay", to: "remove" },
      { from: "labA", to: "remove" },
    );
    const run = simulateProcess(site, graph, {
      forcedOutcomes: { labA: "rejected" },
    });
    expect(run.issues).toEqual([]);
    expect(step(run, "putB").start).toBe(18);
    expect(trips(run)).toMatchObject([
      { start: 21, end: 25, sourceIds: ["B"] },
    ]);
    expect(
      run.events
        .filter((e) => e.blockId === "need" && e.state === "waiting")
        .map((e) => e.reason),
    ).toEqual([
      "Waiting for additional cargo.",
      "Waiting for quality release.",
      "Waiting for cargo to reach storage.",
    ]);
  });
  it("returns an interrupted reservation while retaining completed issues and storage occupancy", () => {
    const { site, graph, receipt, demand } = example(2);
    receipt("A", 2, 5, 2);
    demand("need", 160, 1);
    const pool = processResources(site, graph, {});
    const engine = createScheduledProcess(site, graph, {}, pool);
    engine.advance(12);
    engine.snapshot(12);
    engine.stop(13);
    expect(trips(engine.result)).toMatchObject([
      { end: 11 },
      { cancelledAt: 13 },
    ]);
    expect(engine.result.personMinutes).toBe(6);
    expect(cargoStockAt(engine.result)).toMatchObject([
      { state: "issued" },
      { state: "stored", available: 80 },
    ]);
    expect(pool.occupied.size).toBe(0);
    expect(
      pool.reserve({ ...task("once", 2), assetId: "rack" }),
    ).toHaveProperty("crew");
    expect(
      pool.reserve({ ...task("twice", 2), assetId: "rack" }),
    ).toHaveProperty("wait");
  });
  it("maintains separate physical stock for processes on the same calendar", () => {
    const { site, graph, receipt, demand } = example();
    receipt("A");
    demand("need", 80);
    const pool = processResources(site, graph, {});
    const first = createScheduledProcess(
      site,
      graph,
      { forcedOutcomes: { labA: "rejected" } },
      pool,
    );
    const other = createScheduledProcess(site, graph, {}, pool);
    first.advance(7);
    other.advance(7);
    other.advance(11);
    first.advance(12);
    expect(trips(first.result)).toEqual([]);
    expect(trips(other.result)).toHaveLength(1);
    expect(step(first.result).state).toBe("waiting");
    first.stop();
  });
  it("does not charge time twice or issue a second carrier after a shift interruption", () => {
    const { site, graph, receipt, demand } = example(1, weekExample());
    receipt("A");
    demand("need", 80);
    site.departmentStaff = {
      ...departmentStaff(site),
      Warehouse: { Früh: 1, Spät: 0, Nacht: 0 },
    };
    site.workflows = [{ id: "model", name: "Supply", graph }];
    const week = simulateWeek(
      site,
      {
        campaign: 1,
        commitments: [],
        orders: [
          {
            id: "A",
            routeId: "",
            batches: 1,
            priority: 1,
            release: 471,
            due: WEEK,
            process: {
              modelId: "model",
              stage: "delivery",
              releaseId: "mixneed",
              seed: 1,
            },
          },
        ],
      },
      standardWeek(),
    );
    expect(week.issues).toEqual([]);
    const run = week.lots[0].process!.result;
    expect(run.issues).toEqual([]);
    expect(trips(run)).toMatchObject([
      { start: 7, end: 971, paused: 960, carrierIds: ["P0"] },
    ]);
    expect(step(run, "mixneed").start).toBe(971);
    expect(run.personMinutes).toBe(4);
    expect(cargoStockAt(run)).toMatchObject([{ state: "issued" }]);
  });
});

describe("Delivery point reservations", () => {
  function staged() {
    const sample = example();
    const { graph, receipt, demand, site } = sample;
    receipt("A", 2, 5, 2);
    const call = demand("need", 160, 1);
    graph.edges.find((e) => e.from === call.id)!.kind = "material";
    const area = createAsset("buffer", site.assets, "stage");
    area.storage = { mode: "inbound" };
    area.place = defaultPlace("inbound");
    area.capacity = 2;
    site.assets.push(area);
    call.to = area.id;
    return { ...sample, area, call };
  }
  it("reserves eligible pallets before a lift is free and cancels both queued and moving claims", () => {
    const { site, graph, area } = staged();
    graph.blocks.push({ ...task("busy", 10), assetId: "lift", priority: 1 });
    const pool = processResources(site, graph, {});
    const engine = createScheduledProcess(site, graph, {}, pool);
    expect(engine.result.issues).toEqual([]);
    engine.advance(9);
    expect(
      cargoStockAt(engine.result).map((row) => row.awaitingPickup),
    ).toEqual([true, true]);
    expect(cargoStockAt(engine.result).some((r) => r.deliveryPointId)).toBe(
      false,
    );
    engine.advance(11);
    expect(
      cargoStockAt(engine.result).filter(
        (row) => row.deliveryPointId === area.id,
      ),
    ).toHaveLength(1);
    engine.stop(12);
    expect(cargoStockAt(engine.result).map((row) => row.available)).toEqual([
      80, 80,
    ]);
    expect(pool.claimCargo(area.id, ["resin", "resin"], 2, true)).toHaveLength(
      2,
    );
    expect(pool.occupied.size).toBe(0);
  });
  it("keeps a full delivery buffer occupied and rejects incompatible targets or ambiguous consumers", () => {
    const { graph, site, area, call } = staged();
    area.place!.occupied = 2;
    const run = simulateProcess(site, graph);
    expect(step(run).reason).toContain(area.name);
    expect(trips(run)).toHaveLength(0);
    area.place!.materialId = "powder";
    const issues = () => simulateProcess(site, graph).issues.join(" ");
    expect(issues()).toMatch(/compatible delivery point/);
    call.to = "lift";
    expect(issues()).toMatch(/compatible delivery point/);
    call.to = "missing";
    expect(issues()).toMatch(/compatible delivery point/);
    call.to = "rack";
    graph.edges.push({ from: call.id, to: "finish", kind: "material" });
    graph.blocks.push(task("finish", 2));
    expect(issues()).toContain("one direct material output");
  });
  it("never frees a point until its consumer can start or credits a waiting request as delivered", () => {
    const { site, graph, area } = staged();
    graph.resources!.push({ id: "mixer", name: "Mixer", capacity: 1 });
    graph.blocks.push({ ...task("clean", 24), assetId: "mixer" });
    graph.blocks.find((b) => b.id === "mixneed")!.assetId = "mixer";
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(step(result, "mixneed").start).toBe(24);
    expect(
      cargoStockAt(result, 23).every((r) => r.deliveryPointId === area.id),
    ).toBe(true);
    expect(cargoStockAt(result, 24).some((r) => r.deliveryPointId)).toBe(false);
    const at = (minute: number) =>
      renderToStaticMarkup(
        createElement(DemandLog, { site, graph, result, minute }),
      ).replace(/<[^>]+>/g, "");
    expect(at(7)).toContain("Reserved in storage 80 kg");
    expect(at(7)).toContain("In transit 80 kg");
    expect(at(7)).toContain("Delivered 0 kg");
    expect(at(15)).toContain("At delivery point 160 kg");
    expect(at(24)).toContain("At delivery point 0 kg");
  });
});
