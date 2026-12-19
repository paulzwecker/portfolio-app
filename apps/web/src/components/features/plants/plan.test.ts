import { describe, expect, it } from "vitest";
import {
  add,
  calendar,
  localDay,
  monthGrid,
  progress,
  record,
  shiftMonth,
  suggestedPlan,
  status,
  undo,
} from "./plan";
import type { Analysis, Plant } from "./types";

const day = "2026-03-29";
const plant: Plant = {
  id: "1",
  name: "Farn",
  species: "",
  room: "",
  waterDays: 5,
  feedDays: 42,
  waterDue: day,
  feedDue: day,
  feedPaused: false,
  events: [],
  photos: [],
};
const hint: Analysis = {
  species: "Farn",
  confidence: "medium",
  concern: "watch",
  water_days: 7,
  feed_days: 56,
  observation: "Flecken",
  action: "Blätter prüfen",
  reason: "Stress möglich",
};

describe("Pflegekalender", () => {
  it("uses local days through DST, leap years and year changes", () => {
    expect(localDay(new Date(2026, 0, 1, 0, 1))).toBe("2026-01-01");
    expect(add(day, 1)).toBe("2026-03-30");
    expect(add("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftMonth("2026-12-31", 1)).toBe("2027-01-01");
    expect(monthGrid(day)).toHaveLength(42);
    expect(monthGrid(day)[0]).toBe("2026-02-23");
  });
  it("shows both tasks and rolls a missed inspection to today only once", () => {
    const entries = calendar([plant], add(day, 12), day, add(day, 60));
    expect(entries.get(day)).toHaveLength(2);
    expect(entries.has(add(day, 5))).toBe(false);
    expect(entries.get(add(day, 12))).toHaveLength(2);
    expect(entries.get(add(day, 17))?.[0].kind).toBe("water");
  });
  it("reschedules each task from actual care, supports undo and blocks duplicate taps", () => {
    const d = add(day, 3);
    const a = record(plant, "water", d, "done");
    const b = record(a, "feed", d, "done");
    expect(b.waterDue).toBe(add(d, 5));
    expect(b.feedDue).toBe(add(d, 42));
    expect(record(b, "water", d, "done")).toBe(b);
    expect(undo(b, b.events[1])).toEqual(a);
    expect(undo({ ...a, waterDue: add(d, 10) }, a.events[0]).waterDue).toBe(
      add(d, 10),
    );
    expect(progress([b], d)).toEqual({ onTime: 0, late: 1, open: 0, total: 1 });
  });
  it("distinguishes moist soil and feed deferral from actual care", () => {
    const p = record(
      record(plant, "water", day, "moist"),
      "feed",
      day,
      "defer",
    );
    expect(p.waterDue).toBe(add(day, 1));
    expect(p.feedDue).toBe(add(day, 7));
    expect(progress([p], add(day, 2))).toEqual({
      onTime: 1,
      late: 0,
      open: 1,
      total: 2,
    });
    expect(progress([p], add(day, 31)).total).toBe(1);
    expect(
      calendar([{ ...plant, feedPaused: true }], day, day, day).get(day),
    ).toHaveLength(1);
  });
  it("protects the product interval, existing deferrals and uncertain observations", () => {
    const p = record(record(plant, "water", day, "done"), "feed", day, "done");
    expect(suggestedPlan(p, hint, day)).toMatchObject({
      waterDue: add(day, 7),
      feedDue: add(day, 56),
    });
    expect(suggestedPlan(p, { ...hint, feed_days: 7 }, day).feedDays).toBe(42);
    expect(suggestedPlan(p, { ...hint, confidence: "low" }, day)).toEqual(p);
    expect(
      suggestedPlan(record(plant, "water", day, "moist"), hint, day).waterDue,
    ).toBe(add(day, 1));
  });
});

it("never advances an upcoming feed through deferral or repeats a dose early", () => {
  const later = { ...plant, feedDue: add(day, 56) };
  expect(record(later, "feed", day, "defer")).toBe(later);
  const fed = record(plant, "feed", day, "done");
  expect(record(fed, "feed", add(day, 1), "done")).toBe(fed);
});
it("does not clear a warning with an inconclusive photo", () => {
  const f = { id: "1", image: "", date: day, note: "", analysis: hint };
  expect(
    status({
      ...plant,
      photos: [f, { ...f, id: "2", analysis: { ...hint, concern: "unclear" } }],
    }),
  ).toBe("watch");
});
