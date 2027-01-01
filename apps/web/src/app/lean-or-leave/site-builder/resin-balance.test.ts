import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { awaitingCollection, stockHistory } from "./buffer-history";
import { campusSite } from "./campus";
import { streamCategory } from "./dispatch-review";
import { heldLoadLabel } from "./freezer-load";
import { expiryRecord } from "./outtime";
import { resinBalance, resinDecision } from "./resin-balance";
import type { WeekEvent, WeekLot, WeekResult } from "./week-model";
import { timingSteps } from "./week-review";
import { weekRoutes } from "./week-routes";
import { WeekTrace } from "./week-trace";

function batch(): WeekLot {
  const units = [160, 160, 160, 40].map((kg, i) => ({
    id: "H4-" + (i + 1),
    kg,
    usedKg: 0,
    slots: 1,
    fill: {
      containers: kg === 40 ? 1 : 2,
      lastKg: kg === 40 ? 40 : 80,
      started: i * 10,
      ready: i < 3 ? (i + 1) * 10 : undefined,
    },
    pickup: [10, 25][i],
    frozen: [24, 39][i],
  }));
  return {
    id: "H4",
    orderId: "A",
    product: "Resin",
    routeId: "H4",
    status: "blocked",
    reason: "Quality hold",
    units,
    items: [],
    batchEnd: 0,
    kg: 520,
    usedKg: 0,
    packs: "7 drums",
    area: 0,
    plannedArea: 0,
    saleKg: 0,
    plannedSaleKg: 520,
    filling: {
      container: "Drum",
      quantity: 80,
      perSlot: 2,
      containers: 7,
      minutes: 36,
      cleanMinutes: 45,
      lastKg: 40,
      blockedMinutes: 0,
      heldAt: 32,
    },
  };
}

function result(lot: WeekLot, events: WeekEvent[]): WeekResult {
  return {
    lots: [lot],
    events,
    area: 0,
    plannedArea: 0,
    plannedSaleKg: 520,
    saleKg: 0,
    onTime: 0,
    totalOrders: 1,
    dueOrders: 1,
    dueOnTime: 0,
    capacity: {},
    issues: [],
    setup: 0,
    peak: {},
  };
}

describe("Resin at the quality decision", () => {
  it("counts a load once when pickup coincides with packing or arrival coincides with the decision", () => {
    const lot = batch();
    expect(resinBalance(lot, 0)).toEqual({
      mixer: 520,
      pickup: 0,
      transit: 0,
      frozen: 0,
    });
    expect(resinBalance(lot, 10)).toEqual({
      mixer: 360,
      pickup: 0,
      transit: 160,
      frozen: 0,
    });
    expect(resinBalance(lot, 24)).toEqual({
      mixer: 200,
      pickup: 160,
      transit: 0,
      frozen: 160,
    });
    expect(resinBalance(lot, 32)).toEqual({
      mixer: 40,
      pickup: 160,
      transit: 160,
      frozen: 160,
    });
    expect(resinBalance(lot, 39)).toEqual({
      mixer: 40,
      pickup: 160,
      transit: 0,
      frozen: 320,
    });
  });

  it("retains the snapshot after arrival and counts only confirmed clearance as scrap", () => {
    const lot = batch();
    expect(resinDecision(lot)?.scrapped).toBe(0);
    lot.filling!.coldClearedAt = 40;
    expect(resinDecision(lot)).toMatchObject({
      at: 32,
      kg: { mixer: 40, pickup: 160, transit: 160, frozen: 160 },
      scrapped: 320,
    });
    lot.filling!.mixerClearedAt = 50;
    expect(resinDecision(lot)?.scrapped).toBe(520);
  });

  it("keeps a pending or successful decision distinct from rejection", () => {
    const lot = batch();
    lot.status = "open";
    delete lot.filling!.heldAt;
    expect(resinDecision(lot)).toBeUndefined();
    lot.labEnd = 0;
    expect(resinDecision(lot)).toMatchObject({
      at: 0,
      held: false,
      disposition: [],
      scrapped: 0,
    });
    lot.ready = 60;
    expect(awaitingCollection([lot], 59).kg).toBe(0);
    expect(awaitingCollection([lot], 60).kg).toBe(520);
    lot.end = 100;
    expect(awaitingCollection([lot], 100).kg).toBe(0);
  });

  it("keeps the first pallet in cold stock across the hold while another arrives", () => {
    const lot = batch();
    lot.end = 32;
    lot.filling!.coldClearedAt = 50;
    const storage: WeekEvent = {
      kind: "storage",
      assetId: "TK",
      lotId: lot.id,
      label: "Reserved",
      start: 10,
      end: 32,
      units: 4,
    };
    const run = result(lot, [
      storage,
      { ...storage, start: 32, end: 50, units: 2 },
    ]);
    const { spans } = stockHistory(run, "TK", 1);
    expect(spans.map((s) => [s.start, s.booked, s.segments[0].units])).toEqual([
      [0, 0, 0],
      [10, 4, 0],
      [24, 4, 1],
      [32, 2, 1],
      [39, 2, 2],
      [50, 0, 0],
    ]);
    const [, moving, waiting, stillFilling] = lot.units;
    expect(heldLoadLabel(lot, moving, 31)).toBeUndefined();
    expect(heldLoadLabel(lot, moving, 32)).toBe("On hold in transit");
    expect(heldLoadLabel(lot, moving, 39)).toContain("Quarantined in freezer");
    expect(heldLoadLabel(lot, moving, 50)).toBe("Scrapped Mon 06:50");
    expect(heldLoadLabel(lot, waiting, 50)).toBe("Quarantined at pickup");
    expect(heldLoadLabel(lot, stillFilling, 50)).toBe("On hold at mixer");
  });

  it("distinguishes quality scrap from an expiry during the same transport", () => {
    const lot = batch();
    const scrap: WeekEvent = {
      kind: "loss",
      assetId: "TK",
      lotId: lot.id,
      label: "Quality scrap",
      start: 50,
      end: 51,
      scrapKg: 320,
    };
    expect(streamCategory(scrap)).toBe("scrap");
    expect(timingSteps(lot, result(lot, [scrap])).rows[0]).toMatchObject({
      title: "Resin quality hold",
      at: 32,
      events: [scrap],
    });
    expect(expiryRecord(lot, [scrap])).toBeUndefined();
    delete lot.filling!.heldAt;
    lot.status = "expired";
    lot.end = 32;
    lot.expiredItemId = lot.units[1].id;
    expect(expiryRecord(lot, [])).toMatchObject({
      storage: "In transit",
      warm: 32,
      frozen: 39,
    });
  });

  it("shows stopped packing, the actual late arrival and both decisions in the lot trace", () => {
    const site = campusSite();
    const routes = weekRoutes(site).sales;
    const lot = batch();
    lot.routeId = routes[0].id;
    lot.filling!.mixerClearedAt = 60;
    const view = renderToStaticMarkup(
      createElement(WeekTrace, {
        site,
        routes,
        lotId: lot.id,
        plan: { orders: [], campaign: 1 },
        run: result(lot, []),
        jump: () => {},
        select: () => {},
        experiment: () => {},
      }),
    );
    expect(view).toContain("Quality hold · Mon 06:32");
    expect(view).toContain("Into freezer Mon 06:39");
    expect(view).toContain("Scrapped Mon 07:00");
    expect(view).toContain("Quarantined");
    expect(view).toContain("Remaining in lot</small><strong>320 kg");
    expect(view).not.toContain("In progress");
    expect(view).not.toContain("Pending pickup");
  });
});
