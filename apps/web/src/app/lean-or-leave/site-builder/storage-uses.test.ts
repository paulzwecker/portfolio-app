import { simulateBatch } from "./batch-engine";
import { weekExample, weekRoutes } from "./week-routes";
import { WEEK } from "./week-model";
import { simulateProcess, type ProcessBlock } from "./process-v7";
import { describe, expect, it } from "vitest";
import { batchRoutes } from "./batch-routes";
import { legacyCampus } from "./campus";
import { createAsset, emptySite, exampleSite } from "./example";
import { openingQuantity } from "./inventory-ledger";
import { openingLimit, stockLocation } from "./inventory-policy";
import { blankMaterial } from "./materials";
import type { StorageUse } from "./model";
import { defaultPlace, validPlace, matchingHandoff } from "./places";
import { parseProject } from "./storage";
import {
  eligibleUseSlots,
  storageBox,
  storageConditions,
  supplySlots,
  syncStorage,
  validStorage,
} from "./storage-layout";
import {
  handoffs,
  sourceAsset,
  sourceScope,
  usageAt,
  capacityAt,
  usesWithCapacity,
} from "./storage-uses";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { travelLegs } from "./week-travel";

function fixture() {
  const x = createAsset("mixer", [], "x");
  const y = createAsset("mixer", [x], "y");
  const rack = createAsset("rack", [], "r4");
  const material = {
    ...blankMaterial("a"),
    name: "A",
    quantity: 50,
    container: "Box",
    storage: "Dry",
    hazards: ["Toxic"],
  };
  rack.capacity = 24;
  rack.storage = {
    layout: { bays: 2, levels: 4, slots: 3 },
    allowed: ["Toxic"],
  };
  const site = { ...emptySite(), assets: [x, y, rack], materials: [material] };
  return { x, y, rack, site, material };
}

describe("rack and buffer handoffs", () => {
  it.each(["inbound", "outbound"] as const)(
    "prefers a dedicated %s and shares the remaining address among compatible machines",
    (role) => {
      const { x, y, rack, site, material } = fixture();
      const shared = {
        role,
        level: 1,
        place: { ...defaultPlace(role), materialId: material.id },
      };
      const dedicated = {
        role,
        level: 2,
        place: { ...defaultPlace(role), machineId: x.id },
      };
      rack.storage!.uses = [shared, dedicated];
      const points = handoffs(site);
      expect(matchingHandoff(site, points, x.id, material)?.place).toBe(
        dedicated.place,
      );
      expect(matchingHandoff(site, points, y.id, material)?.place).toBe(
        shared.place,
      );
      expect(
        matchingHandoff(site, points, y.id, { ...material, id: "other" }),
      ).toBeUndefined();
      rack.storage!.allowed = [];
      expect(matchingHandoff(site, points, y.id, material)).toBeUndefined();
    },
  );

  it("plans and runs a pickup without an assigned machine while keeping its slot limit", () => {
    const site = weekExample();
    const point = site.assets.find((a) => a.id === "AB1")!;
    point.kind = "buffer";
    point.storage = { mode: "outbound" };
    point.capacity = 1;
    point.place = defaultPlace("outbound");
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.outbound.id === point.id,
    )!;
    expect(route.upper.outbound.capacity).toBe(1);
    const result = simulateWeek(
      site,
      {
        campaign: 1,
        orders: [
          {
            id: "A",
            routeId: route.id,
            batches: 1,
            priority: 1,
            release: 0,
            due: WEEK,
          },
        ],
      },
      { ...standardWeek(), production24: true, logistics24: true },
    );
    expect(result.issues).toEqual([]);
    expect(result.lots[0].mixerFree).toBeDefined();
    expect(result.peak[point.id]).toBe(1);
    expect(result.lots[0].units.every((u) => u.pickup !== undefined)).toBe(
      true,
    );
  });

  it("partitions crossed bays, levels and slots independently of edit order and respects inherited conditions", () => {
    const { x, y, rack, site, material } = fixture();
    const delivery: StorageUse = {
      role: "inbound",
      level: 1,
      place: { ...defaultPlace("inbound"), machineId: x.id },
    };
    const bay: StorageUse = {
      role: "outbound",
      bay: 2,
      place: { ...defaultPlace("outbound"), machineId: y.id },
    };
    const slot: StorageUse = {
      role: "kanban",
      bay: 2,
      level: 1,
      slot: 1,
      place: {
        ...defaultPlace("kanban"),
        machineId: x.id,
        materialId: material.id,
        material: material.name,
      },
    };
    const part: StorageUse = {
      ...delivery,
      bay: 1,
      place: { ...delivery.place, machineId: y.id },
    };
    rack.storage!.uses = [slot, part, bay, delivery];
    rack.storage!.overrides = [
      { bay: 2, allowed: [] },
      { level: 1, temperatureC: -18, allowed: ["Toxic"] },
      { bay: 2, level: 1, slot: 3, allowed: [] },
    ];
    expect(usageAt(rack, slot)).toBe(slot);
    expect(usageAt(rack, { bay: 2, level: 1, slot: 2 })).toBe(delivery);
    expect(usageAt(rack, { bay: 1, level: 1, slot: 1 })).toBe(part);
    expect(usageAt(rack, { bay: 2, level: 2 })).toBe(bay);
    expect(usageAt(rack, { bay: 1, level: 2 }).role).toBe("random");
    expect(
      [slot, part, bay, delivery, {}].map((s) => capacityAt(rack, s)),
    ).toEqual([1, 3, 9, 2, 9]);
    expect(capacityAt(rack, { level: 2 })).toBe(6);
    expect(storageBox(site, rack, { level: 1 })).toMatchObject({
      capacity: 6,
      width: rack.width,
      z: 0,
    });
    expect(storageConditions(site, rack, slot)).toEqual({
      temperatureC: -18,
      allowed: ["Toxic"],
    });
    expect(eligibleUseSlots(site, rack, delivery, material)).toBe(1);
    expect(eligibleUseSlots(site, rack, slot, material)).toBe(1);
    expect(supplySlots(site, rack, material)).toBe(9);
    expect(openingLimit(site, rack, material)).toBe(450);
    const points = handoffs(site);
    expect(points).toHaveLength(4);
    expect(new Set(points.map((a) => a.id)).size).toBe(4);
    for (const point of points) {
      expect(sourceAsset(site, point)).toBe(rack);
      expect(usageAt(rack, sourceScope(point)).place).toBe(point.place);
    }
    const before = usesWithCapacity(rack);
    rack.storage!.uses.reverse();
    expect(usesWithCapacity(rack)).toEqual(before);
    expect(parseProject(JSON.stringify(site)).assets[2].storage).toEqual(
      rack.storage,
    );
  });

  it("keeps a fully overridden rack editable without offering its original capacity again", () => {
    const { x, y, rack, site, material } = fixture();
    rack.storage!.mode = "inbound";
    rack.place = { ...defaultPlace("inbound"), machineId: x.id };
    rack.storage!.uses = [1, 2].map((bay) => ({
      bay,
      role: "outbound",
      place: { ...defaultPlace("outbound"), machineId: y.id },
    }));
    expect(capacityAt(rack, {})).toBe(0);
    expect(stockLocation(rack, material.id, site)).toBe(false);
    expect(handoffs(site).map((a) => a.kind)).toEqual(["outbound", "outbound"]);
    expect(validPlace(rack, site)).toBe(true);
    rack.place.occupied = 1;
    expect(validPlace(rack, site)).toBe(false);
    const [u] = rack.storage!.uses;
    for (const uses of [
      [u, u],
      [{ ...u, bay: 3 }],
      [{ ...u, bay: undefined, level: 1, slot: 1 }],
      [{ ...u, slot: 1 }],
    ])
      expect(
        validStorage({ ...rack, storage: { ...rack.storage, uses } }, site),
      ).toBe(false);
  });

  it("uses a single floor capacity for delivery or pickup and excludes Kanban", () => {
    const { x, site, material } = fixture();
    const floor = createAsset("buffer", site.assets, "floor");
    floor.capacity = 5;
    floor.storage = { mode: "inbound", heightM: 1, allowed: ["Toxic"] };
    floor.place = {
      ...defaultPlace("inbound"),
      machineId: x.id,
      materialId: material.id,
      material: material.name,
      occupied: 3,
    };
    site.assets.push(floor);
    expect(validStorage(floor, site)).toBe(true);
    expect(validPlace(floor, site)).toBe(true);
    expect(handoffs(site)).toMatchObject([
      { id: floor.id, kind: "inbound", capacity: 5 },
    ]);
    expect(stockLocation(floor, material.id, site)).toBe(false);
    expect(openingQuantity(site, material)).toBe(150);
    floor.storage.mode = "outbound";
    expect(parseProject(JSON.stringify(site)).assets[3]).toMatchObject({
      storage: { mode: "outbound" },
    });
    floor.storage.mode = "kanban";
    expect(validStorage(floor, site)).toBe(false);
    expect(validPlace(floor, site)).toBe(false);
  });

  it("does not invent hazard restrictions for a configured floor buffer", () => {
    const { x, site, material } = fixture();
    const floor = createAsset("buffer", site.assets, "floor");
    floor.capacity = 5;
    floor.storage = { mode: "random", heightM: 1 };
    site.assets.push(floor);
    expect(supplySlots(site, floor, material)).toBe(5);
    floor.storage.mode = "inbound";
    floor.place = { ...defaultPlace("inbound"), machineId: x.id };
    expect(
      matchingHandoff(site, handoffs(site), x.id, material)?.capacity,
    ).toBe(5);
    floor.storage.allowed = [];
    expect(
      matchingHandoff(site, handoffs(site), x.id, material),
    ).toBeUndefined();
    floor.storage.mode = "random";
    delete floor.place;
    expect(supplySlots(site, floor, material)).toBe(0);
  });

  it("runs two independent Kanban slots on one rack without duplicating opening stock", () => {
    const site = legacyCampus();
    const kb = site.assets.find((a) => a.id === "KB1")!;
    const place = kb.place!;
    const base = site.materials!.find((m) => m.id === "base")!;
    const other = { ...place, materialId: base.id, material: base.name };
    kb.kind = "rack";
    kb.capacity = 4;
    delete kb.place;
    kb.storage = {
      layout: { bays: 1, levels: 1, slots: 4 },
      uses: [place, other].map((p, i) => ({
        role: "kanban",
        bay: 1,
        level: 1,
        slot: i + 1,
        place: {
          ...p,
          occupied: 1,
          reorderAt: 0,
          replenishment: { unitsPerSlot: 10 + i, leadMinutes: 20 },
        },
      })),
    };
    expect(validPlace(kb, site)).toBe(true);
    const report = simulateWeek(
      site,
      { orders: [], campaign: 1 },
      standardWeek(),
    ).kanban!;
    expect(report.locations).toMatchObject([
      { materialId: "add", initial: 10, capacity: 10 },
      { materialId: "base", initial: 11, capacity: 11 },
    ]);
    expect(report.locations[0].placeId).not.toBe(report.locations[1].placeId);
    expect(openingQuantity(site, base, kb.id)).toBe(11);
    kb.storage.uses![1].place = { ...kb.storage.uses![0].place };
    expect(validPlace(kb, site)).toBe(false);
  });

  it("routes through the right pickup level while retaining physical flow and travel IDs", () => {
    const site = exampleSite();
    const rack = site.assets.find((a) => a.id === "AB1")!;
    const x = rack.place!.machineId;
    rack.kind = "rack";
    rack.capacity = 8;
    delete rack.place;
    rack.storage = {
      layout: { bays: 2, levels: 2, slots: 2 },
      uses: [
        {
          role: "outbound",
          level: 2,
          place: { ...defaultPlace("outbound"), machineId: "F1" },
        },
        {
          role: "outbound",
          level: 1,
          place: { ...defaultPlace("outbound"), machineId: x },
        },
        {
          role: "random",
          bay: 1,
          level: 1,
          slot: 1,
          place: defaultPlace("rack"),
        },
      ],
    };
    const { routes, issues } = batchRoutes(site, site.products[0]);
    expect(issues).toEqual([]);
    expect(routes).toHaveLength(2);
    expect(routes[0].outbound).toMatchObject({
      capacity: 3,
      place: { machineId: x },
    });
    expect(sourceScope(routes[0].outbound)).toEqual({ level: 1 });
    expect(travelLegs(site).some((t) => t.to.includes("::rack:"))).toBe(false);
  });
  it("reserves the one temperature-compatible position until that load is collected", () => {
    const { x, y, rack, site, material } = fixture();
    rack.storage!.overrides = [{ bay: 1, level: 1, slot: 1, temperatureC: 4 }];
    const cold = { ...material, maxTemperatureC: 4 };
    site.materials = [cold];
    const move = (id: string, from: string, to: string): ProcessBlock => ({
      id,
      name: id,
      kind: "transport",
      from,
      to,
      materialId: cold.id,
      minutes: 5,
    });
    const run = () =>
      simulateProcess(site, {
        edges: [],
        groups: [],
        blocks: [
          move("first", x.id, rack.id),
          move("second", x.id, rack.id),
          move("collect", rack.id, y.id),
        ],
      });
    expect(supplySlots(site, rack, cold)).toBe(1);
    const trial = run();
    expect(trial.issues).toEqual([]);
    expect(trial.steps.find((s) => s.blockId === "second")?.start).toBe(5);
    rack.storage!.overrides = [];
    expect(supplySlots(site, rack, cold)).toBe(0);
    expect(run().issues[0]).toContain("not approved");
  });

  it("keeps transport loads on their own one-slot pickup even when the rest of the rack is free", () => {
    const { x, y, rack, site, material } = fixture();
    rack.storage!.uses = [
      {
        role: "outbound",
        bay: 1,
        level: 1,
        slot: 1,
        place: {
          ...defaultPlace("outbound"),
          machineId: x.id,
          materialId: material.id,
          material: material.name,
        },
      },
    ];
    function move(id: string, from: string, to: string): ProcessBlock {
      return {
        id,
        name: id,
        kind: "transport",
        from,
        to,
        materialId: material.id,
        minutes: 5,
      };
    }
    const result = simulateProcess(site, {
      edges: [],
      groups: [],
      blocks: [
        move("first", x.id, rack.id),
        move("second", x.id, rack.id),
        move("collect", rack.id, y.id),
      ],
    });
    expect(result.issues).toEqual([]);
    expect(result.steps.find((step) => step.blockId === "collect")?.start).toBe(
      5,
    );
    expect(result.steps.find((step) => step.blockId === "second")?.start).toBe(
      5,
    );
  });
  it.each(["freezer", "thaw"] as const)(
    "excludes dedicated addresses from %s capacity in batch and weekly simulations",
    (area) => {
      const site = weekExample();
      const route = weekRoutes(site).routes[0];
      const room = route.upper[area];
      const rack = createAsset("rack", site.assets, "shelf");
      rack.capacity = 8;
      rack.storage = {
        parentId: room.id,
        layout: { bays: 2, levels: 2, slots: 2 },
        uses: [
          { role: "inbound", level: 1, place: defaultPlace("inbound") },
          { role: "kanban", level: 2, place: defaultPlace("kanban") },
        ],
      };
      site.assets.push(rack);
      const updated = syncStorage(site);
      expect(updated.assets.find((a) => a.id === room.id)?.capacity).toBe(8);
      const batch = batchRoutes(updated, route.upper.product).routes[0];
      expect(batch[area].capacity).toBe(0);
      expect(simulateBatch(batch).status).toBe("blocked");
      const result = simulateWeek(
        updated,
        {
          campaign: 1,
          orders: [
            {
              id: "A",
              routeId: route.id,
              batches: 1,
              priority: 1,
              release: 0,
              due: WEEK,
            },
          ],
        },
        { ...standardWeek(), freezerSlots: 100, thawSlots: 100 },
      );
      expect(result.capacity[room.id]).toBe(0);
      expect(result.lots[0].status).toBe("blocked");
      rack.storage.uses!.pop();
      expect(
        batchRoutes(updated, route.upper.product).routes[0][area].capacity,
      ).toBe(4);
      rack.place = {
        ...defaultPlace("rack"),
        materialId: "different",
        material: "Other",
      };
      expect(
        batchRoutes(updated, route.upper.product).routes[0][area].capacity,
      ).toBe(0);
    },
  );
  it("applies the same reservations to direct sale shipping rooms", () => {
    const site = exampleSite();
    const product = site.products[0];
    const route = batchRoutes(site, product).routes[0];
    product.steps = [route.mixStep];
    product.shippingId = route.thaw.id;
    const rack = createAsset("rack", site.assets, "shelf");
    rack.capacity = 8;
    rack.storage = {
      parentId: route.thaw.id,
      mode: "inbound",
      layout: { bays: 2, levels: 2, slots: 2 },
    };
    rack.place = defaultPlace("inbound");
    site.assets.push(rack);
    expect(
      batchRoutes(syncStorage(site), product).deliveries[0].shipping.capacity,
    ).toBe(0);
  });
});
