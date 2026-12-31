import { describe, expect, it } from "vitest";
import { cargoStockAt, inspectionOutcomes } from "./cargo-stock";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import type { CargoUnit } from "./process-cargo";
import {
  simulateProcess,
  type ProcessBlock,
  type ProcessGraph,
} from "./process-v7";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess } from "./process-v7-runtime";
import { syncStorage } from "./storage-layout";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekPlan } from "./week-model";
import { weekExample } from "./week-routes";

function delivery(site = emptySite()) {
  const material = {
    ...blankMaterial("incoming"),
    name: "Incoming resin",
    container: "Drum",
    quantity: 80,
    containersPerSlot: 2,
  };
  site.materials = [...(site.materials ?? []), material];
  const cargo: CargoUnit[] = [1, 2].map((n) => ({
    id: "D" + n,
    materialId: material.id,
    expected: material.quantity,
    container: material.container,
    unit: material.unit,
    lot: "L1",
    carrierId: "P1",
  }));
  const store: ProcessBlock = {
    id: "put",
    name: "Put away",
    kind: "activity",
    minutes: 3,
    owner: "Warehouse",
    people: 1,
    cargoSource: "in",
    cargoAction: "store",
    to: "area",
  };
  const lab: ProcessBlock = {
    id: "lab",
    name: "Test",
    kind: "activity",
    minutes: 9,
    owner: "Lab",
    people: 1,
    cargoSource: "in",
    cargoAction: "inspect",
    outcomes: inspectionOutcomes(),
  };
  const graph: ProcessGraph = {
    groups: [],
    resources: [{ id: "area", name: "Store", capacity: 1 }],
    blocks: [
      { id: "in", name: "Unload", kind: "activity", minutes: 2, cargo },
      store,
      lab,
    ],
    edges: [
      { from: "in", to: "put" },
      { from: "in", to: "lab" },
    ],
  };
  function withdraw(action: "issue" | "remove", materialId?: string) {
    graph.blocks.push({
      id: action,
      name: action,
      kind: "activity",
      minutes: 4,
      owner: "Production",
      cargoAction: action,
      cargoSource: "in",
      materialId,
    });
    graph.edges.push({ from: "in", to: action });
  }
  return { site, graph, cargo, store, lab, withdraw, material };
}

describe("Stock and release on a shared process clock", () => {
  it("uses one place for a pallet, withholds both units until the lab signs off, and releases only physical quantity", () => {
    const { site, graph } = delivery();
    const before = structuredClone(site);
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(run.complete).toBe(true);
    expect(cargoStockAt(run, 0)).toEqual([]);
    expect(cargoStockAt(run, 1)).toMatchObject([
      { state: "dock", quality: "unchecked", available: 0 },
    ]);
    expect(cargoStockAt(run, 2)[1]).toMatchObject({
      state: "moving",
      quality: "testing",
      available: 0,
    });
    const pending = cargoStockAt(run, 5);
    expect(pending).toHaveLength(2);
    for (const row of pending)
      expect(row).toMatchObject({
        state: "stored",
        quality: "testing",
        locationId: "area",
        actual: 80,
        available: 0,
      });
    expect(cargoStockAt(run, 10)).toEqual(pending);
    for (const row of cargoStockAt(run, 11))
      expect(row).toMatchObject({
        state: "stored",
        quality: "released",
        locationId: "area",
        actual: 80,
        available: 80,
      });
    expect(site).toEqual(before);
  });

  it("never offers a moving pallet, even if the result arrives first", () => {
    const { site, graph, lab, withdraw } = delivery();
    lab.minutes = 1;
    withdraw("issue");
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(cargoStockAt(run, 3)[0]).toMatchObject({
      quality: "released",
      state: "moving",
      available: 0,
    });
    expect(run.steps.at(-1)).toMatchObject({ start: 5, wait: 3, end: 9 });
    expect(run.criticalPath).toEqual(["in", "put", "issue"]);
    expect(cargoStockAt(run, 6)[0]).toMatchObject({
      state: "stored",
      reserved: true,
      available: 0,
    });
    expect(cargoStockAt(run)[0]).toMatchObject({
      state: "issued",
      available: 0,
    });
  });

  it("keeps a rejected pallet in the only slot and prevents production from taking it", () => {
    const { site, graph, withdraw } = delivery();
    withdraw("issue");
    const pool = processResources(site, graph, {});
    const a = createScheduledProcess(
      site,
      graph,
      { forcedOutcomes: { lab: "rejected" } },
      pool,
    );
    const b = createScheduledProcess(site, graph, {}, pool);
    a.advance(2);
    b.advance(2);
    a.advance(11);
    b.advance(11);
    expect(a.result.steps.at(-1)).toMatchObject({
      state: "waiting",
      reason: expect.stringMatching(/blocked/),
    });
    expect(cargoStockAt(a.result)[0]).toMatchObject({
      state: "stored",
      quality: "blocked",
      available: 0,
    });
    expect(b.result.steps[1]).toMatchObject({
      state: "waiting",
      reason: expect.stringMatching(/slot/),
    });
    expect(cargoStockAt(b.result)[0].state).toBe("dock");
    expect(pool.occupied.size).toBe(0);
    a.stop();
    expect(b.advance(13)).toBe(Infinity);
    expect(b.result.steps[1].state).toBe("waiting");
  });

  it.each(["issue", "remove"] as const)(
    "returns the slot exactly at the end of %s, once",
    (action) => {
      const { site, graph, withdraw } = delivery();
      withdraw(action);
      const pool = processResources(site, graph, {});
      const a = createScheduledProcess(
        site,
        graph,
        action === "remove" ? { forcedOutcomes: { lab: "rejected" } } : {},
        pool,
      );
      const b = createScheduledProcess(site, graph, {}, pool);
      a.advance(2);
      b.advance(2);
      a.advance(14);
      b.advance(14);
      expect(a.result.steps.at(-1)).toMatchObject({
        state: "active",
        start: 11,
        wait: 9,
      });
      expect(b.result.steps[1].state).toBe("waiting");
      a.advance(15);
      a.stop();
      expect(cargoStockAt(a.result)[0].state).toBe(
        action === "remove" ? "removed" : "issued",
      );
      b.advance(15);
      expect(b.result.steps[1]).toMatchObject({ start: 15, wait: 13 });
      expect(
        pool.reserve({
          id: "work",
          kind: "activity",
          name: "Other",
          assetId: "area",
        }),
      ).toHaveProperty("wait");
    },
  );

  it.each([{ actual: 0 }, { actual: 75 }, { damaged: true as const }])(
    "holds the entire carrier with %o, allows a different material on the same manifest",
    (exception) => {
      const { site, graph, withdraw, material, cargo } = delivery();
      Object.assign(cargo[1], exception);
      site.materials!.push({
        ...material,
        id: "second",
        name: "Other material",
      });
      cargo.push({
        ...cargo[0],
        id: "D3",
        carrierId: "P2",
        materialId: "second",
      });
      graph.resources![0].capacity = 2;
      withdraw("issue", "second");
      const run = simulateProcess(site, graph);
      expect(run.issues).toEqual([]);
      const stock = cargoStockAt(run);
      expect(stock).toHaveLength(exception.actual === 0 ? 2 : 3);
      expect(stock[0]).toMatchObject({
        state: "stored",
        quality: "blocked",
        available: 0,
      });
      expect(stock.at(-1)).toMatchObject({
        state: "issued",
        quality: "released",
      });
    },
  );

  it("issues only released carriers of the same material and returns only their slots", () => {
    const { site, graph, cargo, withdraw } = delivery();
    cargo[1].carrierId = "P2";
    cargo[1].damaged = true;
    graph.resources![0].capacity = 2;
    withdraw("issue");
    const pool = processResources(site, graph, {});
    const run = createScheduledProcess(site, graph, {}, pool);
    run.advance(15);
    expect(run.result.complete).toBe(true);
    expect(cargoStockAt(run.result)).toMatchObject([
      { unitId: "D1", state: "issued", quality: "released" },
      { unitId: "D2", state: "stored", quality: "blocked", available: 0 },
    ]);
    const work: ProcessBlock = {
      id: "one",
      kind: "activity",
      name: "Other",
      assetId: "area",
    };
    expect(pool.reserve(work)).toHaveProperty("crew");
    expect(pool.reserve({ ...work, id: "two" })).toHaveProperty("wait");
  });

  it("does not reserve a place for a missing carrier", () => {
    const { site, graph, cargo } = delivery();
    cargo[0].actual = 0;
    cargo[0].carrierId = "absent";
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(cargoStockAt(run)).toMatchObject([
      { unitId: "D2", quality: "released", available: 80 },
    ]);
  });

  it("rolls back partial reservations, returns the crew and does not reveal a future lab result on cancellation", () => {
    const { site, graph, cargo } = delivery();
    const pool = processResources(site, graph, {});
    cargo[1].carrierId = "P2";
    const tooBig = createScheduledProcess(site, graph, {}, pool);
    tooBig.advance(2);
    expect(tooBig.result.steps[1].state).toBe("waiting");
    tooBig.stop(3);
    expect(cargoStockAt(tooBig.result)[0]).toMatchObject({
      state: "dock",
      quality: "unchecked",
    });
    expect(pool.occupied.size).toBe(0);
    cargo[1].carrierId = "P1";
    const cancelled = createScheduledProcess(site, graph, {}, pool);
    cancelled.advance(2);
    expect(cancelled.result.steps[1].state).toBe("active");
    cancelled.stop(4);
    cancelled.stop(5);
    expect(cargoStockAt(cancelled.result)[0]).toMatchObject({
      state: "dock",
      quality: "unchecked",
    });
    const retry = createScheduledProcess(site, graph, {}, pool);
    retry.advance(12);
    expect(retry.result.complete).toBe(true);
  });

  it("shares the only suitable cold rack position with ordinary transfers but never picks up identified cargo as an anonymous load", () => {
    const { site, graph, store, material, withdraw } = delivery();
    const room = createAsset("room", [], "room");
    room.storage = { temperatureC: 20, allowed: ["Toxic"] };
    const rack = createAsset("rack", [], "rack");
    rack.capacity = 8;
    rack.storage = {
      parentId: "room",
      layout: { bays: 2, levels: 2, slots: 2 },
      overrides: [{ bay: 1, level: 1, slot: 1, temperatureC: 4 }],
    };
    material.hazards = ["Toxic"];
    material.maxTemperatureC = 4;
    site.assets = [room, rack, createAsset("mixer", [], "M")];
    store.to = "room";
    withdraw("issue");
    const plant = syncStorage(site);
    const pool = processResources(plant, graph, {});
    const incoming = createScheduledProcess(plant, graph, {}, pool);
    incoming.advance(5);
    expect(incoming.result.issues).toEqual([]);
    expect(cargoStockAt(incoming.result)[0]).toMatchObject({
      locationId: "rack",
      state: "stored",
      available: 0,
    });
    const move: ProcessBlock = {
      id: "back",
      name: "Transfer",
      kind: "transport",
      from: "rack",
      to: "M",
      materialId: "incoming",
    };
    expect(pool.reserve(move)).toHaveProperty("wait");
    const put = { ...move, from: "M", to: "rack" };
    expect(pool.reserve(put)).toHaveProperty("wait");
    incoming.advance(14);
    expect(pool.reserve(put)).toHaveProperty("wait");
    incoming.advance(15);
    expect(pool.reserve(put)).toHaveProperty("crew");
  });

  it("finds a joint assignment across racks even when first-fit would block the last carrier", () => {
    const { site, graph, store, material, cargo } = delivery();
    const room = createAsset("room", [], "room");
    room.storage = {};
    const racks = [
      ["Toxic", "Water hazardous"],
      ["Toxic"],
      ["Water hazardous"],
    ].map((allowed, i) => {
      const rack = createAsset("rack", [], "rack" + i);
      rack.capacity = 1;
      rack.storage = {
        parentId: "room",
        layout: { bays: 1, levels: 1, slots: 1 },
        allowed,
      };
      return rack;
    });
    site.assets = [room, ...racks];
    material.hazards = ["Toxic"];
    site.materials!.push({
      ...material,
      id: "water",
      name: "B",
      hazards: ["Water hazardous"],
    });
    cargo[1] = { ...cargo[1], carrierId: "P2", materialId: "water" };
    cargo.push({ ...cargo[1], id: "D3", carrierId: "P3" });
    store.to = "room";
    const run = simulateProcess(syncStorage(site), graph);
    expect(run.issues).toEqual([]);
    const places = cargoStockAt(run).map((u) => u.locationId);
    expect(places[0]).toBe("rack1");
    expect(places.slice(1).sort()).toEqual(["rack0", "rack2"]);

    // A small forklift still needs to keep the flexible rack available for
    // Water. Later trips cannot hold slots against a concurrent request.
    for (const limit of [1, 2]) {
      store.carriersPerTrip = limit;
      const plant = syncStorage(site);
      const pool = processResources(plant, graph, {});
      const incoming = createScheduledProcess(plant, graph, {}, pool);
      incoming.advance(2);
      expect(cargoStockAt(incoming.result)[0]).toMatchObject({
        state: "moving",
        locationId: "rack1",
      });
      const other = pool.claimCargo("room", Array(3 - limit).fill("water"));
      if ("wait" in other) throw Error(other.wait);
      expect(other).toHaveLength(3 - limit);
      other.forEach((place) => place.free());
      incoming.advance(11);
      expect(incoming.result.complete).toBe(true);
      expect(incoming.result.cycles).toHaveLength(Math.ceil(3 / limit));
      const stored = cargoStockAt(incoming.result);
      expect(stored.map((row) => row.locationId).sort()).toEqual([
        "rack0",
        "rack1",
        "rack2",
      ]);
    }
  });

  it("counts a transfer arriving before the first cargo model starts in the week", () => {
    const { site, graph, withdraw } = delivery(weekExample());
    withdraw("issue");
    const flow: ProcessGraph = {
      groups: [],
      resources: [
        ...graph.resources!,
        { id: "outside", name: "Outside", capacity: 1 },
      ],
      blocks: [
        {
          id: "transfer",
          name: "Deliver",
          kind: "transport",
          minutes: 3,
          from: "outside",
          to: "area",
          materialId: "incoming",
        },
        { id: "delay", name: "Wait", kind: "activity", minutes: 17 },
        {
          id: "collect",
          name: "Collect",
          kind: "transport",
          minutes: 3,
          from: "area",
          to: "outside",
          materialId: "incoming",
        },
      ],
      edges: [
        { from: "transfer", to: "delay" },
        { from: "delay", to: "collect" },
      ],
    };
    site.workflows = [
      { id: "flow", name: "Flow", graph: flow },
      { id: "receipt", name: "Receipt", graph },
    ];
    const orders: WeekPlan["orders"] = [0, 5].map((release, i) => ({
      id: "Order" + i,
      routeId: "",
      batches: 1,
      priority: 1,
      release,
      due: WEEK,
      process: {
        stage: "delivery",
        modelId: i ? "receipt" : "flow",
        releaseId: i ? "issue" : "collect",
        seed: 1,
      },
    }));
    const week = simulateWeek(
      site,
      { campaign: 1, orders, commitments: [] },
      standardWeek(),
    );
    expect(week.issues).toEqual([]);
    const [first, second] = week.lots.map((lot) => lot.process!);
    expect(first.released).toBe(true);
    expect(second.released).toBe(true);
    expect(first.result.steps[2].start).toBe(20);
    expect(second.result.steps[1]).toMatchObject({ wait: 13, start: 15 });
    expect(cargoStockAt(second.result, 14)[0]).toMatchObject({
      state: "dock",
      quality: "released",
      available: 0,
    });
  });

  it("shares occupancy across weekly delivery orders with identical cargo and block IDs", () => {
    const { site, graph, withdraw } = delivery(weekExample());
    withdraw("issue");
    site.workflows = [{ id: "receipt", name: "Receipt", graph }];
    const orders: WeekPlan["orders"] = [0, 1].map((release, i) => ({
      id: "Order" + i,
      routeId: "",
      batches: 1,
      priority: 1,
      release,
      due: WEEK,
      process: {
        stage: "delivery",
        modelId: "receipt",
        releaseId: "issue",
        seed: 1,
      },
    }));
    const week = simulateWeek(
      site,
      { campaign: 1, orders, commitments: [] },
      standardWeek(),
    );
    expect(week.issues).toEqual([]);
    const [first, second] = week.lots.map((lot) => lot.process!);
    expect(first.released).toBe(true);
    expect(second.released).toBe(true);
    expect(first.result.steps[3]).toMatchObject({
      start: 11,
      wait: 9,
      end: 15,
    });
    expect(second.result.steps[1]).toMatchObject({ wait: 12, start: 14 });
    expect(cargoStockAt(second.result, 13)[0].state).toBe("dock");
    for (const run of [first, second])
      expect(cargoStockAt(run.result)).toMatchObject([
        { state: "issued" },
        { state: "issued" },
      ]);
  });
});
