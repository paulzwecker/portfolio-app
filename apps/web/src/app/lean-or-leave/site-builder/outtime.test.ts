import { exampleSchedule } from "./example-schedule";
import { cargoOperation } from "./planning-schedule";
import { planningReport } from "./production-plan";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { streamCategory } from "./dispatch-review";
import { expiryRecord, lotBalance, outtimeReview } from "./outtime";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekEvent, type WeekLot } from "./week-model";
import {
  cargoLabel,
  delay,
  focusedEvent,
  replayPoint,
  timingSteps,
} from "./week-review";

function example() {
  const { site, plan, options } = baselineV7Study();
  const order = {
    ...plan.orders[0],
    batches: 1,
    bookings: [{ batch: 1, step: "T1", assetId: "T2", at: WEEK + 60 }],
  };
  const run = simulateWeek(site, { ...plan, orders: [order] }, options);
  const lot = run.lots[0];
  const event = run.events.find((e) => e.kind === "loss")!;
  return { run, lot, event };
}

describe("Outtime review", () => {
  it("counts a lot once at its actual expiry step, independent of other releases and holds", () => {
    const { run, lot, event } = example();
    const lots: WeekLot[] = [
      lot,
      { ...lot, id: "A", status: "blocked" },
      { ...lot, id: "B", status: "complete" },
      { ...lot, id: "C", status: "open" },
    ];
    const activity = new Map([[lot.id, [...run.events, event]]]);
    const { rows, counts } = outtimeReview(lots, activity);
    expect(lotBalance(lots)).toEqual({
      partial: 0,
      expired: 1,
      blocked: 1,
      open: 1,
      complete: 1,
    });
    expect(rows).toHaveLength(1);
    expect(counts.film).toBe(1);
    expect(event.itemId).toBeTruthy();
    expect(rows[0]).toMatchObject({
      at: lot.end,
      id: event.itemId,
      storage: "No freezer entry",
    });
    expect(streamCategory(event)).toBe("expiry");
    expect(delay(event)).toBe(false);
    const trace = timingSteps(lot, run);
    expect(trace.output?.id).toBe(event.itemId);
    expect(
      trace.rows.flatMap((r) => r.events).filter((e) => e.kind === "loss"),
    ).toEqual([event]);
  });
  it("shows physical cold time and the concurrent wait of the affected load only", () => {
    const { lot, event } = example();
    const item = lot.items.find((i) => i.id === event.itemId)!;
    item.at = 10;
    item.frozen = 20;
    item.exit = 80;
    lot.end = 100;
    const wait: WeekEvent = {
      ...event,
      kind: "wait",
      start: 88,
      end: 100,
      label: "Vehicle busy",
      itemId: "other",
    };
    const shared = { ...wait, itemIds: ["other", item.id] };
    const record = expiryRecord(lot, [
      wait,
      { ...shared, end: 99 },
      shared,
      event,
    ]);
    expect(record).toMatchObject({ storage: "After retrieval", warm: 30 });
    expect(record?.wait).toBe(shared);
    expect(expiryRecord(lot, [wait])?.wait).toBeUndefined();
  });
  it("traces resin expiry on a unit even when the horizon clips the event marker", () => {
    const { lot, run } = example();
    const unit = lot.units[0];
    lot.expiredItemId = unit.id;
    lot.end = WEEK;
    const record = expiryRecord(lot, []);
    expect(record).toMatchObject({
      stage: "resin",
      made: lot.batchEnd,
      at: WEEK,
      id: unit.id,
    });
    expect(record?.event).toBeUndefined();
    const marker: WeekEvent = {
      kind: "loss",
      lotId: lot.id,
      assetId: "M2",
      itemId: unit.id,
      label: "Expired",
      start: WEEK - 1,
      end: WEEK,
    };
    const { rows } = timingSteps(lot, { ...run, events: [marker] });
    expect(
      rows.some(
        (r) => r.item === unit.id && r.title === "Unfinished operation",
      ),
    ).toBe(false);
  });
  it("returns to the selected secondary roll on a shared trip and traces that same movement", () => {
    const { lot, event, run } = example();
    const id = event.itemId!;
    const shared: WeekEvent = {
      ...event,
      itemId: "other",
      itemIds: ["other", id],
      kind: "move",
      label: "To freezer",
      resource: "Vehicle 1",
      start: 10,
      end: 15,
    };
    const point = replayPoint(lot, shared, 12, id);
    expect(point.itemId).toBe(id);
    expect(focusedEvent([shared], point)).toBe(shared);
    expect(
      focusedEvent([shared], { ...point, itemId: "third" }),
    ).toBeUndefined();
    expect(cargoLabel(shared)).toBe("other, " + id);
    const { rows } = timingSteps(lot, { ...run, events: [shared] }, id);
    expect(rows.find((r) => r.item === id)?.events).toEqual([shared]);
  });
});

it("opens the selected roll's shared tape run or its actual consuming cut when the producer is outside the visible period", () => {
  const base = baselineV7Study();
  base.plan.orders = [{ ...base.plan.orders[0], batches: 1, target: 1000 }];
  const report = planningReport({ ...base, weeks: 1, backlog: false });
  const lot = report.run.lots[0];
  const [one, two] = lot.items.filter((i) => i.kind === "tape");
  const event: WeekEvent = {
    lotId: lot.id,
    assetId: "freezer",
    kind: "move",
    label: "Transfer",
    start: 10,
    end: 15,
    itemId: one.id,
    itemIds: [one.id, two.id],
  };
  const point = replayPoint(lot, event, 12, two.id);
  expect(cargoOperation(report.operations, lot, point)?.step).toBe("T1");
  const cuts = report.operations.filter((op) => op.step.endsWith("-S"));
  expect(cargoOperation(cuts, lot, point)?.step).toBe("T1.2-S");
  expect(cargoOperation(cuts, lot, replayPoint(lot, event))?.step).toBe(
    "T1.1-S",
  );
});

it("balances the example through handover and links every stopped lot to exactly one live unit", () => {
  const { site, options } = baselineV7Study();
  const { run } = planningReport({
    ...exampleSchedule(site, options),
    weeks: 3,
    backlog: false,
  });
  const activity = new Map(
    run.lots.map((lot) => [
      lot.id,
      run.events.filter((e) => e.lotId === lot.id),
    ]),
  );
  const { rows, counts } = outtimeReview(run.lots, activity);
  expect(lotBalance(run.lots)).toEqual({
    complete: 18,
    partial: 0,
    expired: 6,
    open: 8,
    blocked: 0,
  });
  expect(counts).toEqual({ resin: 0, film: 5, tape: 1, slit: 0, unknown: 0 });
  for (const { lot, event, at, id } of rows) {
    expect(activity.get(lot.id)?.filter((e) => e.kind === "loss")).toEqual([
      event,
    ]);
    expect(event?.itemId).toBe(id);
    const item = lot.items.find((i) => i.id === id)!;
    expect(item.consumed).toBeUndefined();
    expect(item.expires).toBe(at);
    if (item.frozen !== undefined) expect(item.exit).toBeDefined();
  }
});
