import { describe, expect, it } from "vitest";
import { dynamicMaterials } from "./dynamic-materials";
import type { InventoryRecord } from "./inventory-policy";
import { baselineV7Study } from "./baseline-v7";
import { createAsset } from "./example";
import { inventoryIssue, stockLocation } from "./inventory-policy";
import { materialBlock } from "./material-flow";
import { syncStorage } from "./storage-layout";
import { bindDraws } from "./event-draws";
import {
  openingQuantity,
  planInventory,
  simulateInventory,
  type Requirement,
} from "./inventory-ledger";
import { plannedPurchases, simulatedPurchases } from "./procurement-plan";
import { WEEK } from "./week-model";

function setup() {
  const { site, plan, options } = baselineV7Study();
  const material = site.materials!.find((m) => m.id === "base")!;
  material.quantity = 200;
  material.containersPerSlot = 2;
  const policy = {
    materialId: material.id,
    locationId: "warehouse",
    modelId: "comet",
    groupId: "receiving",
    releaseId: "store",
  };
  site.inventory = [policy];
  function request(
    need: number,
    ...operations: [string, number][]
  ): Requirement {
    return {
      material,
      need,
      quantity: operations.reduce((sum, [, amount]) => sum + amount, 0),
      uses: operations.map(([operation, amount]) => ({ operation, amount })),
    };
  }
  return { site, plan, options, material, policy, request };
}

describe("Material receipt ledger", () => {
  it("prevents a second supply rule for the same material in a shared Kanban bin", () => {
    const { site, material, policy } = setup();
    const bin = createAsset("rack", site.assets, "shared");
    bin.storage = { mode: "kanban" };
    bin.place = {
      materialId: material.id,
      material: material.name,
      occupied: 1,
      incoming: 0,
      reorderAt: 0,
      replenishment: { unitsPerSlot: 50, leadMinutes: 15 },
    };
    const store = createAsset("room", [], policy.locationId);
    site.assets = [store, bin];
    expect(inventoryIssue(site, policy)).toMatch(/already supplies.*Kanban/);
  });

  it("counts assigned slots only at the selected location and respects an explicit count", () => {
    const { site, material, request, policy } = setup();
    const shelf = {
      ...site.assets[0],
      id: policy.locationId,
      place: {
        materialId: material.id,
        material: material.name,
        occupied: 2,
        incoming: 100,
      },
    };
    site.assets = [shelf, { ...shelf, id: "remote" }];
    expect(openingQuantity(site, material)).toBe(800);
    expect(openingQuantity(site, material, "remote")).toBe(800);
    const stock = planInventory(site, [request(0, ["A", 800])]);
    expect(stock.lots).toMatchObject([
      { source: "stock", quantity: 800, remaining: 0, locationId: "warehouse" },
    ]);
    expect(stock.available.size).toBe(0);
    expect(stock.byInput.size).toBe(0);
    site.assets[0].place!.materialIds = [material.id, "other"];
    expect(openingQuantity(site, material)).toBe(0);
    site.inventory = [{ ...policy, opening: 30 }];
    expect(openingQuantity(site, material)).toBe(30);
  });
  it("counts eligible rack slots once and restores floor stock after removing all racks", () => {
    const { site, material, request, policy } = setup();
    material.hazards = ["Toxic"];
    site.materials = [material];
    const room = createAsset("room", [], policy.locationId);
    room.storage = { allowed: ["Toxic"] };
    room.place = {
      material: material.name,
      materialId: material.id,
      occupied: 5,
      incoming: 0,
    };
    const rack = createAsset("rack", []);
    rack.storage = {
      parentId: room.id,
      layout: { bays: 2, levels: 2, slots: 2 },
      overrides: [
        { bay: 1, allowed: [] },
        { bay: 1, level: 2, slot: 1, allowed: ["Toxic"] },
      ],
    };
    rack.place = { ...room.place, occupied: 7 };
    const bin = createAsset("rack", [rack]);
    bin.place = { ...room.place, occupied: 1, reorderAt: 0 };
    bin.storage = { parentId: room.id, mode: "kanban" };
    const nested = syncStorage({ ...site, assets: [room, rack, bin] });
    const supply = nested.assets[0];
    expect(stockLocation(supply, material.id, nested)).toBe(true);
    expect(openingQuantity(nested, material)).toBe(2000);
    expect(openingQuantity(nested, material, rack.id)).toBe(2000);
    expect(
      openingQuantity(
        { ...nested, inventory: [{ ...policy, locationId: bin.id }] },
        material,
      ),
    ).toBe(0);
    expect(
      planInventory(nested, [request(0, ["A", 2300])]).lines[0],
    ).toMatchObject({ stock: 2000, containers: 2 });
    const unrestricted = { ...nested, inventory: undefined };
    expect(openingQuantity(unrestricted, material)).toBe(2400);
    expect(
      planInventory(unrestricted, [request(0, ["B", 2500])])
        .lots.filter((l) => l.source === "stock")
        .map((l) => l.locationId),
    ).toEqual([rack.id, bin.id]);
    const override = { ...policy, opening: 2400 };
    expect(
      openingQuantity({ ...nested, inventory: [override] }, material),
    ).toBe(2000);
    expect(inventoryIssue(nested, override)).toMatch(/eligible slots/);
    const floor = syncStorage({ ...nested, assets: [supply] });
    expect(openingQuantity(floor, material)).toBe(2000);
    supply.place = { ...room.place, materialId: "other" };
    expect(stockLocation(supply, material.id, nested)).toBe(false);
    expect(stockLocation(rack, material.id, nested)).toBe(false);
    expect(openingQuantity(nested, material)).toBe(0);
    expect(inventoryIssue(nested, policy)).toMatch(/compatible/);
    expect(materialBlock("inventory", nested).to).toBeUndefined();
  });

  it("uses only materials of the assigned equipment and excludes restricted floor locations", () => {
    const { site, material, policy } = setup();
    const mixer = createAsset("mixer", []);
    const rack = createAsset("rack", [], policy.locationId);
    rack.place = {
      machineId: mixer.id,
      materialId: material.id,
      material: material.name,
      occupied: 1,
      incoming: 0,
    };
    const room = createAsset("room", []);
    material.hazards = ["Toxic"];
    room.storage = { allowed: [] };
    room.place = { ...rack.place, machineId: undefined };
    site.assets = [mixer, rack, room];
    site.products = [];
    expect(stockLocation(rack, material.id, site)).toBe(false);
    expect(stockLocation(room, material.id, site)).toBe(false);
    expect(openingQuantity(site, material)).toBe(0);
    expect(openingQuantity(site, material, room.id)).toBe(0);
    expect(
      openingQuantity(
        { ...site, inventory: [{ ...policy, opening: 400 }] },
        material,
      ),
    ).toBe(0);
    mixer.recipes = [
      {
        name: "Mix",
        stepId: "s",
        productId: "p",
        inputs: [
          {
            name: material.name,
            materialId: material.id,
            amount: 10,
            unit: "kg",
          },
        ],
        phases: [],
      },
    ];
    expect(stockLocation(rack, material.id, site)).toBe(true);
    expect(openingQuantity(site, material)).toBe(400);
  });
  it("reserves each partial lot once and waits for all shares, including a confirmed order arriving late", () => {
    const { site, request, policy, options } = setup();
    const settings = {
      ...policy,
      opening: 20,
      delayHours: 2,
      confirmed: [
        { id: "B", quantity: 50, arrival: 120 },
        { id: "A", quantity: 40, arrival: -20 },
      ],
    };
    site.inventory = [settings];
    const plan = simulateInventory(
      site,
      [request(900, ["C", 140]), request(0, ["A", 80], ["B", 50])],
      { ...options, receiptDelayHours: 24 },
    );
    expect(plan.lines.map((x) => [x.stock, x.containers, x.remaining])).toEqual(
      [
        [110, 1, 180],
        [180, 0, 40],
      ],
    );
    expect(plan.reservations.get("A")?.map((r) => r.amount)).toEqual([
      20, 40, 20,
    ]);
    expect(plan.reservations.get("B")?.map((r) => r.amount)).toEqual([30, 20]);
    expect(plan.available.get("A")?.at).toBe(240);
    expect(plan.available.get("B")?.at).toBe(240);
    expect(plan.byInput.get("C")?.get("base")).toBe(-10 * 1440 + 120);
    expect(
      plan.lots
        .find((l) => l.source === "purchase")
        ?.uses.map((x) => x.operation),
    ).toEqual(["B", "C"]);
    for (const lot of plan.lots) {
      expect(lot.id).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
      expect(lot.uses.reduce((sum, r) => sum + r.amount, lot.remaining)).toBe(
        lot.quantity,
      );
    }
    expect(settings.confirmed[0].id).toBe("B");
  });
  it("never waits on another lot for binary rounding dust, but buys whole containers even for tiny inputs", () => {
    const { site, policy, material, request } = setup();
    site.inventory = [
      {
        ...policy,
        opening: 0.3,
        confirmed: [{ id: "later", quantity: 1, arrival: 65 }],
      },
    ];
    const stocked = planInventory(site, [
      request(0, ["A", 0.1], ["B", 0.2], ["C", 0.3]),
    ]);
    expect([...stocked.available.keys()]).toEqual(["C"]);
    expect(stocked.reservations.get("B")).toHaveLength(1);
    expect(stocked.lots.find((l) => l.source === "stock")?.remaining).toBe(0);
    site.inventory = [{ ...policy, opening: 0 }];
    material.quantity = 1000000;
    const tiny = planInventory(site, [request(0, ["A", 0.0001])]);
    expect(tiny.lots).toMatchObject([
      { quantity: 1000000, uses: [{ amount: 0.0001 }] },
    ]);
  });
  it("keeps unique bounded calendar keys for long similar purchase IDs", () => {
    const { site, policy } = setup();
    const prefix = "X".repeat(60);
    site.inventory = [
      {
        ...policy,
        confirmed: Array.from({ length: 100 }, (_, i) => ({
          id: prefix + i,
          arrival: 0,
          quantity: 10,
        })),
      },
    ];
    const plan = planInventory(site, []);
    expect(new Set(plan.lots.map((l) => l.id)).size).toBe(100);
    expect(plan.lots.every((l) => l.id.length <= 64)).toBe(true);
    expect(plan.lots.at(-1)?.reference).toBe(prefix + "99");
  });
  it("applies the sampled delay once per confirmed receipt, also when the week has no demand", () => {
    const { site, policy, request } = setup();
    site.inventory = [
      {
        ...policy,
        delayHours: 9,
        confirmed: [{ id: "A", quantity: 600, arrival: -60 }],
      },
    ];
    const events: string[] = [];
    bindDraws(
      site,
      42,
      {
        receiptDelayHours: {
          kind: "empirical",
          params: [2.5],
          origin: "assumption",
        },
      },
      undefined,
      { record: (_, event) => events.push(event) },
    );
    const plan = simulateInventory(site, [
      request(0, ["A", 20], ["B", 20]),
      request(2, ["C", 10]),
    ]);
    expect(events).toHaveLength(1);
    expect(plan.lots).toMatchObject([
      {
        source: "confirmed",
        reference: "A",
        quantity: 600,
        remaining: 550,
        arrival: 90,
      },
    ]);
    expect([...plan.available.values()].map((x) => x.at)).toEqual([90, 90, 90]);
    expect(planInventory(site, []).lots).toMatchObject([
      { source: "confirmed", remaining: 600, uses: [] },
    ]);
  });
  it("plans against supplier promises without observing delays or running a Monte Carlo draw", () => {
    const { site, policy, plan, options } = setup();
    site.inventory = [
      {
        ...policy,
        opening: 0,
        delayHours: 8,
        confirmed: [{ id: "A", quantity: 10000, arrival: 30 }],
      },
    ];
    const draws: string[] = [];
    bindDraws(
      site,
      42,
      {
        receiptDelayHours: {
          kind: "empirical",
          params: [3],
          origin: "assumption",
        },
      },
      undefined,
      { record: (_, key) => draws.push(key) },
    );
    const planning = plannedPurchases(site, [plan]);
    expect(draws).toEqual([]);
    expect(planning.lots.find((l) => l.source === "confirmed")?.arrival).toBe(
      30,
    );
    expect(planning.byInput.get("A01-1-mix")?.get("base")).toBe(30);
    const simulation = simulatedPurchases(site, [plan], {
      ...options,
      receiptDelayHours: 9,
    });
    expect(draws.length).toBeGreaterThan(0);
    expect(simulation.lots.find((l) => l.source === "confirmed")?.arrival).toBe(
      210,
    );
    expect(simulation.byInput.get("A01-1-mix")?.get("base")).toBe(210);
    expect(simulation.reservations).toEqual(planning.reservations);
    expect(simulation.lines).toEqual(planning.lines);
  });
  it("plans a fresh receipt if inventory expires exactly when needed and protects the new delivery from premature expiry", () => {
    const { site, policy, request } = setup();
    site.inventory = [{ ...policy, opening: 40, shelfLifeHours: 1 }];
    const plan = planInventory(site, [
      request(59, ["A", 10]),
      request(60, ["B", 10]),
      request(61, ["C", 10]),
    ]);
    expect(plan.lots.map((l) => [l.plannedAt, l.remaining])).toEqual([
      [0, 30],
      [30, 180],
    ]);
    expect(plan.lots.flatMap((l) => l.uses.map((u) => u.operation))).toEqual([
      "A",
      "B",
      "C",
    ]);
  });
  it("does not repeat opening stock or confirmed receipts across a multiweek horizon", () => {
    const { site, plan, policy } = setup();
    plan.orders = [{ ...plan.orders[0], batches: 1 }];
    const initial = plannedPurchases(site, [plan]);
    const amount = initial.reservations
      .get("A01-1-mix")!
      .find((r) => r.materialId === "base")!.amount;
    site.inventory = [
      {
        ...policy,
        opening: amount / 2,
        confirmed: [{ id: "once", quantity: amount, arrival: 30 }],
      },
    ];
    const result = plannedPurchases(site, [plan, plan]);
    const base = result.lots.filter((l) => l.materialId === "base");
    expect(base.filter((l) => l.source === "stock")).toHaveLength(1);
    expect(base.find((l) => l.reference === "once")?.uses).toMatchObject([
      { operation: "W1-A01-1-mix", amount: amount / 2, need: 0 },
      { operation: "W2-A01-1-mix", amount: amount / 2, need: WEEK },
    ]);
    expect(base.filter((l) => l.source === "purchase")).toHaveLength(1);
  });
});

describe("Material planning at the time of a release", () => {
  function runStudy(amount = 200) {
    const { site, material, request, options } = setup();
    material.deliveryLeadDays = 1;
    const ledger = simulateInventory(
      site,
      [
        request(1440, ["skipped", amount]),
        request(3440, ["first", 300], ["second", 250]),
      ],
      options,
    );
    const clock = { now: 1500, at: () => {} };
    const planner = dynamicMaterials(ledger, clock);
    const [donor, purchase] = ledger.lots;
    const release = () => planner.release(new Set(["skipped"]));
    return { ledger, clock, planner, donor, purchase, release };
  }
  it("splits a shared purchase in entry order, merges identical picks and keeps the remaining pack", () => {
    const { release, planner, ledger, donor, purchase } = runStudy(170);
    release();
    release();
    expect(donor.uses).toMatchObject([{ operation: "first", amount: 200 }]);
    expect(purchase.uses).toMatchObject([
      { operation: "first", amount: 100 },
      { operation: "second", amount: 250 },
    ]);
    expect(purchase).toMatchObject({ quantity: 400, remaining: 50 });
    expect(ledger.reservations.get("first")).toHaveLength(2);
    expect(ledger.available.get("first")?.at).toBe(2000);
    expect(planner.result().changes).toMatchObject([
      { kind: "release", amount: 170 },
      { kind: "transfer", amount: 170, operation: "first" },
      { kind: "reduce", before: 600, after: 400, containers: 1, slots: 1 },
    ]);
  });
  it("preserves started picks and waits for known release, including a request already due", () => {
    const { planner, clock, release, donor, purchase } = runStudy();
    planner.lock("first");
    const row: InventoryRecord = {
      id: donor.id,
      materialId: "base",
      source: "purchase",
      quantity: 200,
      arrival: 1400,
      status: "checking",
      issued: 0,
      remaining: 200,
    };
    planner.register(row);
    release();
    expect(donor.uses).toEqual([]);
    clock.now = 2000;
    row.status = "released";
    planner.received(donor);
    expect(planner.result().changes).toHaveLength(1);
    expect(purchase.quantity).toBe(600);
  });
  it("does not reserve blocked or expiring stock for a later operation", () => {
    for (const status of ["held", "checking", "released", "expired"] as const) {
      const { planner, release, donor, purchase } = runStudy();
      planner.register({
        id: donor.id,
        materialId: "base",
        source: "purchase",
        quantity: 200,
        arrival: 1400,
        status,
        expires: status === "released" ? 3440 : undefined,
        issued: 0,
        remaining: 200,
      });
      release();
      expect(planner.result().changes).toHaveLength(1);
      expect(purchase.quantity).toBe(600);
      expect(donor.remaining).toBe(200);
    }
  });
  it("protects the first call-off from later transfers and releases", () => {
    const { planner, ledger, release, donor, purchase } = runStudy();
    planner.lock("first");
    release();
    expect(donor.uses).toMatchObject([{ operation: "second", amount: 200 }]);
    expect(purchase.uses).toMatchObject([
      { operation: "first", amount: 300 },
      { operation: "second", amount: 50 },
    ]);
    planner.release(new Set(["first", "second"]));
    expect(ledger.reservations.get("first")).toMatchObject([
      { lotId: purchase.id, amount: 300 },
    ]);
    expect(ledger.reservations.has("second")).toBe(false);
    expect(purchase).toMatchObject({ quantity: 400, remaining: 100 });
  });
  it("uses only observed arrivals and never cancels a commitment because of a future delay", () => {
    const { site, options, request, material } = setup();
    material.deliveryLeadDays = 1;
    const ledger = simulateInventory(
      site,
      [request(1440, ["skipped", 200]), request(3440, ["later", 200])],
      { ...options, receiptDelayHours: 30 },
    );
    const timers = new Map<number, () => void>();
    const clock = {
      now: 1500,
      at: (at: number, fn: () => void) => timers.set(at, fn),
    };
    const planner = dynamicMaterials(ledger, clock);
    planner.release(new Set(["skipped"]));
    expect(planner.result().changes).toHaveLength(1);
    expect(ledger.available.get("later")?.at).toBe(3800);
    clock.now = 1800;
    timers.get(clock.now)!();
    expect(planner.result().changes).toMatchObject([
      { kind: "release" },
      { kind: "transfer", at: 1800 },
      { kind: "reduce", after: 0 },
    ]);
    expect(ledger.byInput.get("later")?.get("base")).toBe(1800);
    expect(ledger.available.get("later")?.at).toBe(1800);
  });

  it("passes on the spare part of a required container only on receipt", () => {
    const { site, options, request, material } = setup();
    material.quantity = 100;
    material.deliveryLeadDays = 1;
    const ledger = simulateInventory(
      site,
      [
        request(1440, ["skipped", 50], ["A", 50]),
        request(1500, ["B", 100]),
        request(1560, ["C", 50]),
      ],
      options,
    );
    const timers = new Map<number, () => void>();
    const clock = {
      now: 10,
      at: (at: number, fn: () => void) => timers.set(at, fn),
    };
    const planner = dynamicMaterials(ledger, clock);
    planner.release(new Set(["skipped"]));
    expect(planner.result().lots).toHaveLength(3);
    expect(ledger.lots[1].remaining).toBe(50);
    clock.now = 60;
    timers.get(clock.now)!();
    expect(planner.result().lots).toHaveLength(2);
    expect(planner.result().changes).toMatchObject([
      { kind: "release", at: 10, amount: 50 },
      { kind: "transfer", at: 10, operation: "B", amount: 50 },
      { kind: "transfer", at: 60, operation: "C", amount: 50 },
      { kind: "reduce", at: 60, before: 100, after: 0 },
    ]);
    expect(ledger.lots[1].uses).toMatchObject([
      { operation: "B", amount: 50 },
      { operation: "C", amount: 50 },
    ]);
    expect(ledger.lots[1].remaining).toBe(0);
  });
});
