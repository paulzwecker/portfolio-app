import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { legacyCampus } from "./campus";
import { createAsset } from "./example";
import type { Asset, Site } from "./model";
import {
  kanbanConsumers,
  kanbanRoute,
  transferLocation,
  validPlace,
} from "./places";
import { openingQuantity } from "./inventory-ledger";
import { parseProject } from "./storage";
import { eligibleSlots } from "./storage-layout";
import { netRequirements } from "./procurement-plan";
import { SAT22, SUN22, WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import type { WeekLot } from "./week-model";

function enable(
  site: Site,
  id: string,
  occupied = 2,
  level = 1,
  unitsPerSlot = 10,
) {
  const asset = site.assets.find((a) => a.id === id)!;
  asset.place = {
    ...asset.place!,
    occupied,
    reorderAt: level,
    replenishment: { unitsPerSlot, leadMinutes: 20 },
  };
  return asset;
}
function sequence({
  occupied = 2,
  level = 1,
  machineIds,
  consumption = [10, 10, 10],
  slots = 4,
  vehicles = 1,
  until = 200,
  start = 0,
  dynamic = true,
  duplicate = false,
  sourceUnit = "kg",
  cancelAt,
  held = false,
  configure,
}: {
  occupied?: number;
  level?: number;
  consumption?: number[];
  machineIds?: string[];
  slots?: number;
  vehicles?: number;
  until?: number;
  start?: number;
  dynamic?: boolean;
  duplicate?: boolean;
  sourceUnit?: string;
  cancelAt?: number;
  held?: boolean;
  configure?: (site: Site, bin: Asset) => void;
} = {}) {
  const site = legacyCampus();
  const options = {
    ...standardWeek(),
    dynamicLogistics: dynamic,
    drivers: 1,
    vehicles,
    vehicleSlots: slots,
    returnMinutes: 0,
    production24: true,
  };
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  const a = enable(site, "KB1", occupied, level);
  configure?.(site, a);
  if (duplicate) {
    const base = structuredClone(a);
    base.id = base.name = "KB-Base";
    base.place!.materialId = "base";
    site.assets.push(base);
  }
  const m = site.assets.find((a) => a.id === "M1")!;
  const machine = { ...m, crew: 1, changeovers: [] };
  const cal = new WeekCalendar(site, options, result, 1, until);
  for (const [index, amount] of consumption.entries()) {
    const lot: WeekLot = {
      id: "lot-" + index,
      orderId: "order",
      routeId: "route",
      product: "test",
      kg: 1,
      packs: "",
      units: [],
      items: [],
      area: 0,
      plannedArea: 0,
      usedKg: 0,
      status: "open",
      reason: "",
    };
    const row = {
      materialId: "add",
      name: "Additive",
      amount,
      unit: sourceUnit,
    };
    const inputs = duplicate
      ? [row, { ...row, materialId: "base", name: "Base resin" }]
      : [row];
    cal.enqueue({
      lot,
      bookedAt: start,
      machine: machineIds ? { ...machine, id: machineIds[index] } : machine,
      recipe: {
        productId: "p",
        stepId: "s",
        name: "op",
        inputs,
        phases: [{ name: "Production", minutes: 5 }],
      },
      resin: "H1",
      priority: 1,
      begin: () => {},
      done: () => {
        lot.status = "complete";
        lot.end = cal.now;
      },
      label: "Mix",
    });
    if (cancelAt !== undefined)
      cal.at(cancelAt, () => {
        lot.status = "expired";
        lot.end = cal.now;
      });
  }
  if (held) {
    cal.at(3, () => cal.processLock(machine, machine.id, true));
    cal.at(35, () => cal.processLock(machine, machine.id, false));
  }
  cal.run();
  const report = result.kanban!;
  const row = report.locations[0];
  const work = result.events.filter((e) => e.kind === "work");
  return {
    report,
    row,
    work,
    events: result.events,
    loadedTrips: result.loadedTrips,
  };
}

describe("Consumption-driven Kanban supply", () => {
  it("reserves shared opening stock once when two mixers dispatch simultaneously", () => {
    const { report, row, work } = sequence({
      machineIds: ["M1", "M2"],
      occupied: 1,
      level: 0,
      consumption: [10, 10],
      configure(site, bin) {
        delete bin.place!.machineId;
        bin.kind = "rack";
        bin.storage = {
          mode: "kanban",
          layout: { bays: 2, levels: 1, slots: 2 },
        };
        expect(validPlace(bin, site)).toBe(true);
        expect(kanbanConsumers(site, "add").map((m) => m.id)).toEqual(
          expect.arrayContaining(["M1", "M2"]),
        );
        const second = { ...bin, id: "second" };
        expect(
          validPlace(second, { ...site, assets: [...site.assets, second] }),
        ).toBe(false);
      },
    });
    expect(report.locations).toHaveLength(1);
    expect(report).toMatchObject({
      signals: 1,
      trips: 1,
      deliveries: 1,
      stockouts: 1,
    });
    expect(work.map((e) => e.start)).toEqual([0, 24]);
    expect(row).toMatchObject({
      initial: 10,
      consumed: 20,
      received: 40,
      remaining: 30,
    });
  });

  it("suspends shared replenishment when the last consumer disappears, even if a machine still produces the material", () => {
    const { row, report } = sequence({
      occupied: 0,
      consumption: [],
      configure(site, bin) {
        delete bin.place!.machineId;
        const product = site.products[0];
        const step = {
          ...product.steps[0],
          machines: ["M1"],
          inputs: [],
          outputMaterialId: "add",
        };
        site.products = [{ ...product, steps: [step], flows: [] }];
        for (const a of site.assets) delete a.recipes;
        expect(kanbanConsumers(site, "add")).toEqual([]);
      },
    });
    expect(row.issue).toMatch(/consuming machine/);
    expect(report.signals).toBe(0);
  });

  it("prefers the machine's own rule without charging the shared balance twice", () => {
    const { report } = sequence({
      machineIds: ["M1", "M2"],
      consumption: [5, 5],
      configure(site, bin) {
        delete bin.place!.machineId;
        const dedicated = enable(site, "KB2");
        expect(validPlace(bin, site)).toBe(true);
        expect(validPlace(dedicated, site)).toBe(true);
      },
    });
    expect(report.locations).toMatchObject([
      { placeId: "KB1", consumed: 5, remaining: 15 },
      { placeId: "KB2", consumed: 5, remaining: 15 },
    ]);
    expect(report.events.filter((e) => e.kind === "consume")).toMatchObject([
      { placeId: "KB1", lotId: "lot-0" },
      { placeId: "KB2", lotId: "lot-1" },
    ]);
  });

  it("checks a standalone Kanban footprint before dispatching stock or refills", () => {
    function run(width: number) {
      return sequence({
        consumption: [10],
        configure(site, bin) {
          const material = site.materials!.find((m) => m.id === "add")!;
          material.carrier = {
            kind: "euro-pallet",
            widthMm: 1200,
            depthMm: 800,
            heightMm: 1100,
            grossKg: 420,
          };
          material.containersPerSlot = 1;
          bin.width = width;
          const loaded = parseProject(JSON.stringify(site));
          const saved = loaded.assets.find((a) => a.id === bin.id)!;
          expect(saved.place!.occupied).toBe(2);
          expect(eligibleSlots(loaded, saved, material)).toBe(
            width < 0.8 ? 0 : 4,
          );
          expect(openingQuantity(loaded, material, saved.id)).toBe(
            width < 0.8 ? 0 : 20,
          );
          expect(!!transferLocation(loaded, saved, "M1", material.id)).toBe(
            width >= 0.8,
          );
        },
      });
    }
    const blocked = run(0.5);
    expect(blocked.row.issue).toMatch(/carrier dimensions/);
    expect(blocked.row).toMatchObject({
      initial: 0,
      consumed: 0,
      received: 0,
      pending: 0,
    });
    expect(blocked.report).toMatchObject({
      signals: 0,
      trips: 0,
      deliveries: 0,
      stockouts: 1,
    });
    expect(blocked.work).toHaveLength(0);
    const allowed = run(0.8);
    expect(allowed.row.issue).toBeUndefined();
    expect(allowed.row).toMatchObject({
      initial: 20,
      consumed: 10,
      received: 30,
      remaining: 40,
    });
  });

  it("suspends active replenishment if the room, any slot or the equipment no longer accepts the material", () => {
    function run(change?: (site: Site, room: Asset, rack: Asset) => void) {
      return sequence({
        occupied: 1,
        consumption: [10],
        configure(site, rack) {
          const room = createAsset("room", site.assets);
          Object.assign(room, {
            x: rack.x,
            y: rack.y,
            width: rack.width,
            height: rack.height,
            capacity: rack.capacity,
            storage: { allowed: ["Toxic"], floorSlots: 8 },
          });
          site.assets.push(room);
          site.materials!.find((m) => m.id === "add")!.hazards = ["Toxic"];
          rack.kind = "rack";
          rack.storage = {
            parentId: room.id,
            mode: "kanban",
            layout: { bays: 2, levels: 1, slots: 2 },
          };
          change?.(site, room, rack);
        },
      });
    }
    const valid = run();
    expect(valid.row.issue).toBeUndefined();
    expect(valid.report.signals).toBe(1);
    expect(valid.row.consumed).toBe(10);
    for (const result of [
      run((_, room) => {
        room.storage!.allowed = [];
      }),
      run((_, room) => {
        room.place = {
          material: "Other",
          materialId: "base",
          occupied: 0,
          incoming: 0,
        };
      }),
      run((_, __, rack) => {
        rack.storage!.overrides = [{ bay: 1, level: 1, slot: 1, allowed: [] }];
      }),
      run((site) => {
        site.products = [];
        for (const a of site.assets) {
          if (a.id === "M1") a.recipes = [];
          if (a.kind === "inbound" || a.kind === "outbound") delete a.place;
        }
      }),
    ]) {
      expect(result.row.issue).toMatch(/Kanban/);
      expect(result.row).toMatchObject({
        initial: 0,
        consumed: 0,
        received: 0,
      });
      expect(result.report).toMatchObject({
        signals: 0,
        trips: 0,
        deliveries: 0,
        stockouts: 1,
      });
      expect(result.work).toHaveLength(0);
    }
  });
  it("ends the stock wait at delivery when another process has taken the machine", () => {
    for (const dynamic of [true, false]) {
      const { report, events, work } = sequence({
        consumption: [10],
        occupied: 0,
        dynamic,
        held: true,
      });
      const arrival = dynamic ? 24 : 20;
      expect(report.waitMinutes).toBe(arrival);
      expect(
        events.filter((e) => e.kind === "wait" && e.lotId === "lot-0"),
      ).toMatchObject([
        { start: 0, end: arrival, label: expect.stringMatching(/^Kanban/) },
        { start: arrival, end: 35, label: expect.stringContaining("occupied") },
      ]);
      expect(work[0].start).toBe(35);
    }
  });
  it("uses the material flow, derives stock from local slot size and leaves manual receipts out", () => {
    const site = legacyCampus();
    const paper = enable(site, "KBF1", 2, 1, 700);
    paper.place!.incoming = 20;
    expect(kanbanRoute(site, paper)).toMatchObject({
      source: { id: "paper-store" },
      minutes: 75,
    });
    const material = site.materials!.find((m) => m.id === "paper")!;
    const lines = netRequirements(site, [
      { material, quantity: 1700, need: 60 },
    ]);
    expect(lines[0].stock).toBe(3400);
    expect(validPlace(paper, site)).toBe(true);
    for (const patch of [
      { unitsPerSlot: 0 },
      { unitsPerSlot: Infinity },
      { leadMinutes: -2 },
      { leadMinutes: 1.5 },
    ]) {
      const changed: Asset = {
        ...paper,
        place: {
          ...paper.place!,
          replenishment: { ...paper.place!.replenishment!, ...patch },
        },
      };
      expect(validPlace(changed, site)).toBe(false);
    }
    const duplicate = { ...paper, id: "KBF1-copy" };
    expect(
      validPlace(duplicate, { ...site, assets: [...site.assets, duplicate] }),
    ).toBe(false);
  });
  it("draws once per actual operation, queues one order and blocks only the third job until drop-off", () => {
    const { report, row, work, events } = sequence();
    expect(report).toMatchObject({
      signals: 1,
      trips: 1,
      deliveries: 1,
      stockouts: 1,
      waitMinutes: 14,
    });
    expect(work.map((e) => e.start)).toEqual([0, 5, 24]);
    expect(row).toMatchObject({
      initial: 20,
      consumed: 30,
      received: 30,
      pending: 0,
      remaining: 20,
    });
    expect(report.events.filter((e) => e.kind === "trip")).toMatchObject([
      { start: 2, end: 24, resource: "Vehicle 1", driverId: "Driver 1" },
    ]);
    expect(
      events.filter((e) => e.label.startsWith("Kanban · KB1 ·")),
    ).toMatchObject([{ kind: "wait", start: 10, end: 24 }]);
    expect(report.events.filter((e) => e.kind === "wait")).toMatchObject([
      { start: 10, end: 24 },
    ]);
    expect(
      report.events.filter((e) => e.kind === "consume").map((e) => e.start),
    ).toEqual([0, 5, 24]);
    const earlier = sequence({ level: 2 });
    expect(earlier.report.events.find((e) => e.kind === "signal")?.reason).toBe(
      "Opening stock",
    );
    expect(sequence({ level: 0 }).report.waitMinutes).toBe(19);
  });
  it("handles opening shortage in partial deliveries without claiming all vehicles or ignoring driver contention", () => {
    const { report, row, work } = sequence({
      occupied: 0,
      slots: 2,
      vehicles: 2,
      consumption: [15],
    });
    expect(work[0].start).toBe(24);
    expect(report.trips).toBe(2);
    expect(report.deliveries).toBe(2);
    expect(row.remaining).toBe(25);
    expect(report.events.filter((e) => e.kind === "trip")).toMatchObject([
      { start: 2, end: 24, driverId: "Driver 1" },
      { start: 26, end: 48, driverId: "Driver 1" },
    ]);
  });
  it("isolates shortage from the requesting lot and carries undelivered units through cutoff", () => {
    const short = sequence({ occupied: 0, consumption: [10], until: 11 });
    expect(short.report).toMatchObject({
      signals: 1,
      stockouts: 1,
      deliveries: 0,
      trips: 1,
      waitMinutes: 11,
    });
    expect(short.row).toMatchObject({ consumed: 0, pending: 40, remaining: 0 });
    const expired = sequence({ occupied: 0, consumption: [10], cancelAt: 5 });
    expect(expired.report).toMatchObject({
      signals: 1,
      stockouts: 1,
      deliveries: 1,
      waitMinutes: 5,
    });
    expect(expired.row).toMatchObject({
      consumed: 0,
      pending: 0,
      remaining: 40,
    });
  });
  it("refills above threshold if the recipe cannot start and waits only once for competing materials", () => {
    const { report, row, work } = sequence({
      consumption: [25],
      duplicate: true,
    });
    expect(report).toMatchObject({
      signals: 2,
      stockouts: 2,
      deliveries: 2,
      waitMinutes: 48,
    });
    expect(work[0].start).toBe(48);
    expect(row).toMatchObject({
      initial: 20,
      received: 20,
      consumed: 25,
      remaining: 15,
    });
    expect(
      report.events.filter((e) => e.kind === "wait").map((e) => e.end),
    ).toEqual([24, 48]);
  });
  it("reports impossible quantities and mismatched units without crediting work", () => {
    for (const args of [
      { consumption: [41] },
      { consumption: [15], sourceUnit: "m" },
    ]) {
      const { work, row, report } = sequence(args);
      expect(work).toHaveLength(0);
      expect(row.issue).toBeTruthy();
      expect(row.consumed).toBe(0);
      expect(report.waitMinutes).toBe(200);
    }
  });
  it("counts a loaded trip once across the logistics weekend with either dispatch policy", () => {
    for (const dynamic of [true, false]) {
      const { loadedTrips, report, events } = sequence({
        start: SAT22 - 10,
        until: SUN22 + 100,
        consumption: [10],
        dynamic,
        slots: 2,
      });
      // One three-slot refill takes two trips. The first is split at shutdown.
      expect(events.filter((e) => e.kind === "move" && e.units)).toHaveLength(
        3,
      );
      expect(loadedTrips).toBe(2);
      expect(report.trips).toBe(2);
      expect(report.deliveries).toBe(2);
    }
  });
  it("observes the logistics weekend in the fixed and dynamic fleet calendars", () => {
    for (const dynamic of [true, false]) {
      const { report } = sequence({
        start: SAT22,
        until: SUN22 + 100,
        consumption: [10],
        dynamic,
      });
      expect(report.events.find((e) => e.kind === "trip")).toMatchObject({
        resource: "Vehicle 1",
        start: SUN22 + (dynamic ? 2 : 0),
        end: SUN22 + (dynamic ? 24 : 20),
      });
    }
  });
  it("keeps total material balanced across the complete V7 order book", () => {
    const { site, plan, options } = baselineV7Study();
    const baseline = simulateWeek(site, plan, options);
    expect(baseline.kanban).toBeUndefined();
    const paper = enable(site, "KBF1", 2, 1, 1000);
    const run = simulateWeek(site, plan, options);
    expect(run.issues).toEqual([]);
    const report = run.kanban!;
    const row = report.locations[0];
    expect(report.signals).toBeGreaterThan(0);
    expect(row.consumed).toBeGreaterThan(0);
    expect(row.remaining).toBeCloseTo(
      row.initial + row.received - row.consumed,
    );
    expect(
      report.events.every((e) => e.balance >= 0 && e.balance <= row.capacity),
    ).toBe(true);
    expect(paper.place!.occupied).toBe(2);
  });
});
