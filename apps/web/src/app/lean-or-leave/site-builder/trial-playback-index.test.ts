import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { replayPair, runTrial } from "./monte-carlo-engine";
import { defaultMonteCarloInputs } from "./monte-carlo-inputs";
import { eventsInWeek, playbackIndex } from "./trial-playback-index";
import {
  WEEK,
  type WeekLot,
  type WeekEvent,
  type WeekOrder,
} from "./week-model";

const order: WeekOrder = {
  id: "A",
  release: 0,
  due: WEEK,
  batches: 1,
  priority: 1,
  routeId: "r",
};
function lot(orderId: string, batch = 1): WeekLot {
  return {
    orderId,
    id: orderId + "-" + batch,
    routeId: "r",
    product: "Test",
    status: "open",
    reason: "In progress",
    kg: 10,
    packs: "",
    units: [],
    items: [],
    plannedArea: 0,
    area: 0,
    usedKg: 0,
  };
}

describe("Monte Carlo trial playback", () => {
  it("reconciles the order and deadline counts against the verified seed and keeps the original event objects", () => {
    const baseline = baselineV7Study();
    const input = { baseline, variant: baseline };
    const period = { weeks: 1, backlog: false };
    const pair = runTrial(input, period, defaultMonteCarloInputs, 42);
    const { b } = replayPair(
      input,
      period,
      undefined,
      {},
      defaultMonteCarloInputs,
      pair,
    );
    const { first, byKey } = playbackIndex(b);
    expect(first.due).toBe(b.run.dueOrders);
    expect(first.missed).toBe(b.run.dueOrders - b.run.dueOnTime);
    expect(first.missed).toBeGreaterThan(0);
    expect(first.rows[0].status).not.toBe("On time");
    expect(byKey.size).toBe(b.run.lots.length);
    const e = b.run.events.find((e) => byKey.has(e.lotId))!;
    expect(byKey.get(e.lotId)!.events[0]).toBe(e);
  });

  it("counts a missed order once even with two lots and focuses the blocked lot when it has no events", () => {
    const finished = lot("W1-A");
    finished.status = "complete";
    finished.end = WEEK;
    const held = lot("W1-A", 2);
    held.status = "blocked";
    const { weeks, first } = playbackIndex({
      plans: [
        { campaign: 1, orders: [{ ...order, batches: 2 }] },
        { campaign: 1, orders: [{ ...order, due: WEEK + 1 }] },
      ],
      run: { lots: [finished, held, lot("W2-A")], events: [] },
      usesOrderIds: false,
      orderIds: new Map(),
    });
    expect(first).toMatchObject({ number: 1, missed: 1, due: 1 });
    expect(first.rows[0]).toMatchObject({
      lot: held,
      status: "Held",
      events: [],
    });
    expect(weeks[1]).toMatchObject({ missed: 0, due: 0 });
    expect(weeks[1].rows[0].order.due).toBe(2 * WEEK + 1);
  });

  it("matches the same physical lot when a backlog decision changes its release week and only one side has named event draws", () => {
    const shifted = {
      plans: [
        { campaign: 1, orders: [{ ...order, due: 2 * WEEK }] },
        { campaign: 1, orders: [] },
      ],
      orderIds: new Map([["W1-A", "W2-A"]]),
    };
    for (const enabled of [true, false]) {
      const moved = lot(enabled ? "W2-A" : "W1-A");
      const { byKey, first } = playbackIndex({
        ...shifted,
        usesOrderIds: enabled,
        run: { lots: [moved], events: [] },
      });
      expect(first.number).toBe(2);
      expect(byKey.get("W2-A-1")?.lot).toBe(moved);
      expect(first.rows[0].order.due).toBe(2 * WEEK);
    }
    const original = playbackIndex({
      plans: [
        { campaign: 1, orders: [] },
        { campaign: 1, orders: [order] },
      ],
      run: { lots: [lot("W2-A")], events: [] },
      usesOrderIds: false,
      orderIds: new Map(),
    });
    expect(original.byKey.get("W2-A-1")?.order.due).toBe(2 * WEEK);
  });

  it("preserves carried activity, cutoff losses and non-planned waits across week boundaries", () => {
    const batch = lot("W1-A");
    const planned: WeekEvent = {
      lotId: batch.id,
      assetId: "M",
      kind: "wait",
      label: "Planned start",
      start: 0,
      end: WEEK - 60,
      plannedAt: WEEK - 60,
    };
    const wait: WeekEvent = {
      lotId: batch.id,
      assetId: "M",
      kind: "staff",
      label: "No operator",
      start: WEEK - 60,
      end: WEEK + 20,
    };
    const loss: WeekEvent = {
      ...wait,
      label: "Expired",
      kind: "loss",
      start: 2 * WEEK,
      end: 2 * WEEK,
    };
    const events = [planned, wait, loss];
    const { weeks } = playbackIndex({
      plans: [
        { campaign: 1, orders: [order] },
        { campaign: 1, orders: [] },
      ],
      run: { lots: [batch], events },
      usesOrderIds: false,
      orderIds: new Map(),
    });
    expect(weeks[1].rows[0].longest).toBe(wait);
    expect(eventsInWeek(events, 1, 2)).toEqual([planned, wait]);
    expect(eventsInWeek(events, 2, 2)).toEqual([wait, loss]);
  });
});
