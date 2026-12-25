import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { legacyCampus } from "./campus";
import { comparisonChanges } from "./comparison-inputs";
import { exampleSchedule } from "./example-schedule";
import { summarizeHorizon } from "./horizon";
import { planningReport } from "./production-plan";
import { WeekCalendar } from "./week-calendar";
import { simulateWeek } from "./week-engine";
import { dispatchWindow } from "./week-flow";
import type { WeekLot, WeekOptions } from "./week-model";
import { bookShipment } from "./week-shipping";
import { weekStorage } from "./week-storage";
import { parseStudy, serializeStudy } from "./week-study";

function lot(id: string): WeekLot {
  return {
    id,
    orderId: id,
    routeId: "",
    product: "",
    kg: 0,
    packs: "",
    units: [],
    items: [],
    area: 0,
    plannedArea: 0,
    usedKg: 0,
    status: "open",
    reason: "",
  };
}

function shipment(
  overrides: Partial<WeekOptions> = {},
  warm = 0,
  blockDock = false,
) {
  const site = legacyCampus();
  const options = {
    ...baselineV7Study().options,
    vehicles: 1,
    drivers: 1,
    vehicleSlots: 2,
    dynamicLogistics: true,
    reschedulePickup: true,
    dispatchLeadMinutes: 0,
    returnMinutes: 0,
    pickupHours: 1,
    pickupEarlyHours: 0,
    ...overrides,
  };
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  const cal = new WeekCalendar(site, options, result, 1, 210);
  const dock = site.assets[0];
  const store = weekStorage(cal);
  const a = lot("A"),
    b = lot("B");
  const departures: number[] = [],
    arrivals: number[] = [];
  result.capacity[dock.id] = 1;
  // Slot 60 needs a start at minute 46. A prior trip or dock reservation
  // lasts until 65. The following pickup can be reached at minute 120.
  cal.at(0, () => {
    if (blockDock) {
      store.occupy(b, dock, () => {}, undefined, 1);
      cal.at(65, () => store.release(b, dock));
    } else
      cal.service(b, "logistics", dock, 1, 61, "Other trip", () => {}, {
        from: "base",
        to: "cold",
        units: 1,
        depart: () => {},
      });
    bookShipment(
      cal,
      store,
      { lot: a, dock, due: 60, travel: 10, cold: 1 - warm, warm },
      (window) => {
        cal.service(
          a,
          "logistics",
          dock,
          1,
          10,
          "To dispatch",
          () => {
            arrivals.push(cal.now);
            store.release(a, dock);
            a.status = "complete";
          },
          {
            window,
            from: "cold",
            to: "dock",
            units: 1,
            depart: () => departures.push(cal.now),
            resin: !!warm,
          },
        );
      },
    );
  });
  cal.run();
  return {
    departures,
    arrivals,
    events: result.events,
    free: store.free(dock),
  };
}

describe("Cold dispatch windows", () => {
  it.each([false, true])(
    "retries once with the complete load still frozen (dock unavailable %s)",
    (blocked) => {
      const run = shipment({}, 0, blocked);
      expect(run.departures).toEqual([108]);
      expect(run.arrivals).toEqual([120]);
      expect(
        run.events.filter((e) => e.label.startsWith("Pickup rescheduled")),
      ).toMatchObject([{ start: 47, end: 106, plannedAt: 120 }]);
      expect(run.free).toBe(1);
      expect(
        run.events.filter(
          (e) => e.lotId === "A" && e.transportPhase === "loaded",
        ),
      ).toHaveLength(1);
    },
  );
  it("offers a free slot immediately when the larger FIFO head rebooks", () => {
    const site = legacyCampus();
    const options = { ...baselineV7Study().options, bypass: false };
    const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
    const dock = site.assets[0];
    result.capacity[dock.id] = 2;
    const cal = new WeekCalendar(site, options, result, 1, 150);
    const store = weekStorage(cal);
    const first = lot("A"),
      large = lot("B"),
      small = lot("C");
    const assigned: number[] = [];
    cal.at(0, () => store.occupy(first, dock, () => {}, undefined, 1));
    cal.at(46, () => {
      store.occupy(large, dock, () => {}, undefined, 2);
      store.occupy(small, dock, () => assigned.push(cal.now), undefined, 1);
    });
    cal.at(47, () => store.withdraw(large, dock));
    cal.at(100, () => store.release(first, dock));
    cal.run();
    expect(assigned).toEqual([47]);
  });

  it("uses the earlier booking only for a fully frozen load and leaves warm transfers running", () => {
    expect(shipment({ dispatchLeadMinutes: 15 }).arrivals).toEqual([105]);
    expect(shipment({ reschedulePickup: false }).arrivals).toEqual([79]);
    expect(shipment({}, 1).arrivals).toEqual([79]);
  });
  it("never revokes a committed first truck when a second wave is delayed", () => {
    const study = baselineV7Study();
    const options = {
      ...study.options,
      dynamicLogistics: true,
      drivers: 1,
      vehicles: 1,
      vehicleSlots: 1,
      returnMinutes: 5,
      pickupHours: 1,
      pickupEarlyHours: 0,
    };
    const slot = dispatchWindow(0, 60, 10, [2], options, "pallets");
    expect(slot).toEqual({ request: 22, latest: 27, slot: 60 });
    const site = legacyCampus(),
      dock = site.assets[0],
      a = lot("A");
    const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
    result.capacity[dock.id] = 2;
    const cal = new WeekCalendar(
      site,
      { ...options, reschedulePickup: true, dispatchLeadMinutes: 0 },
      result,
      1,
      180,
    );
    const store = weekStorage(cal);
    const arrivals: number[] = [];
    cal.at(0, () =>
      bookShipment(
        cal,
        store,
        { lot: a, dock, due: 60, travel: 10, cold: 2, warm: 0 },
        (window) => {
          for (const travel of [10, 40])
            cal.service(
              a,
              "logistics",
              dock,
              1,
              travel,
              "Pallet",
              () => arrivals.push(cal.now),
              {
                window,
                from: "cold",
                to: "dock",
                units: 1,
                depart: () => {},
                resin: false,
              },
            );
        },
      ),
    );
    cal.run();
    expect(arrivals).toEqual([36, 85]);
    expect(
      result.events.some((e) => e.label.startsWith("Pickup rescheduled")),
    ).toBe(false);
  });
  it("round-trips the policy, preserves explicit switches, and compares actual handovers separately from QA output", () => {
    const base = baselineV7Study();
    const sample = exampleSchedule(base.site, base.options);
    const options = {
      ...sample.options,
      maxQueueHours: 17,
      dispatchLeadMinutes: 90,
    };
    const study = { ...sample, options };
    expect(parseStudy(serializeStudy(study)).options).toEqual(options);
    const old = exampleSchedule(base.site, {
      ...base.options,
      combineRolls: false,
      prioritizeOuttime: false,
      reschedulePickup: false,
      protectColdPickup: false,
    });
    expect(
      comparisonChanges({ baseline: old, variant: study }).rows.map(
        (c) => c.name,
      ),
    ).toEqual(
      expect.arrayContaining([
        "Priority window (h)",
        "Dispatch buffer (min)",
        "Combine compatible rolls",
      ]),
    );
    for (const patch of [
      { maxQueueHours: 0 },
      { maxQueueHours: true },
      { dispatchLeadMinutes: -1 },
      { dispatchLeadMinutes: 10081 },
      { combineRolls: 42 },
      { prioritizeOuttime: 1 },
      { reschedulePickup: "false" },
      { protectColdPickup: 0 },
    ]) {
      expect(() =>
        parseStudy(
          JSON.stringify({ ...study, options: { ...options, ...patch } }),
        ),
      ).toThrow();
    }
    const { run } = planningReport({ ...sample, weeks: 3, backlog: false });
    const summary = summarizeHorizon(sample, run, 3);
    const delivered = run.lots
      .filter((l) => l.status === "complete")
      .reduce((n, l) => n + l.area, 0);
    expect(summary.handedOver).toBe(delivered);
    expect(delivered).toBeGreaterThan(0);
    expect(delivered).toBeLessThan(summary.area);
    expect(summary.area).toBe(
      delivered +
        summary.releasedOnExpiredLots +
        run.lots
          .filter((l) => l.status === "open" || l.status === "blocked")
          .reduce((n, l) => n + l.area, 0),
    );
    expect(
      run.events.some((e) => e.label.startsWith("Pickup rescheduled")),
    ).toBe(true);
  });
});
