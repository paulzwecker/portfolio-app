import { describe, expect, it } from "vitest";
import { legacyCampus } from "./campus";
import type { PhaseAttendance } from "./model";
import { defaultShiftPolicy, type ShiftPolicy } from "./shift-policy";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import type { WeekLot, WeekOptions } from "./week-model";

function fixture(
  skills: string[][],
  policy: Partial<ShiftPolicy> = {},
  stops: Partial<WeekOptions> = {},
) {
  const site = legacyCampus();
  const options = { ...standardWeek(), ...stops };
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  site.people = skills.map((row, i) => ({
    id: "P" + i,
    name: "P" + i,
    shift: "Früh",
    skills: row,
  }));
  site.shiftPolicy = { ...defaultShiftPolicy(), enabled: true, ...policy };
  const calendar = new WeekCalendar(site, options, result, 1, 100);
  const asset = (id: string) => site.assets.find((a) => a.id === id)!;
  const lot = (id: string): WeekLot => ({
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
  });
  function work(
    id: string,
    crew: number,
    minutes: number,
    {
      attendance = "manual",
      begin = () => {},
    }: { attendance?: PhaseAttendance; begin?: () => void } = {},
  ) {
    calendar.enqueue({
      lot: lot(id),
      machine: { ...asset(id), crew },
      label: id,
      priority: 1,
      resin: "H1",
      recipe: {
        productId: "A",
        stepId: "first",
        name: "Test",
        inputs: [],
        phases: [{ name: "Fill", minutes, attendance }],
      },
      begin,
      done: () => {},
    });
  }
  return { calendar, result, work, asset, lot };
}

describe("Shift coverage across competing stations", () => {
  it("keeps the incoming crew at its destination through a same-minute wakeup", () => {
    function run(wakeup: boolean) {
      const { calendar, work, result } = fixture([["M1"], ["M1", "M2"]], {
        mode: "staggered",
        regular: { earliest: 10, latest: 20, duration: 3 },
      });
      work("M1", 2, 30);
      // P1 reaches M2 at minute 13, exactly when P0 returns to M1.
      calendar.at(10, () =>
        work("M2", 1, 2, {
          begin: () => {
            if (wakeup) calendar.at(calendar.now, () => {});
          },
        }),
      );
      calendar.run();
      return { work: result.events, staff: result.shifts!.events };
    }
    const regular = run(false);
    expect(regular.work).toContainEqual(
      expect.objectContaining({
        kind: "work",
        assetId: "M2",
        crew: ["P1"],
        start: 13,
        end: 15,
      }),
    );
    expect(run(true)).toEqual(regular);
  });

  it("flags a manual operation when no shift can provide its minimum crew", () => {
    const { calendar, result, work } = fixture([["M1", "M2"], ["M1"]]);
    work("M2", 2, 5);
    calendar.run();
    expect(result.events.some((e) => e.kind === "work")).toBe(false);
    expect(result.shifts!.conflicts).toBe(1);
    expect(result.shifts!.events).toContainEqual(
      expect.objectContaining({ kind: "conflict", station: "M2" }),
    );
  });

  it("only replaces the original operator after a stop if relief is allowed", () => {
    function run(relief: boolean) {
      const { calendar, result, work } = fixture(
        [["M1", "M2"], ["M2"]],
        { relief },
        { outageAsset: "M2", outageStart: 10, outageMinutes: 5 },
      );
      work("M2", 1, 30);
      // When M2 reopens at minute 15, P0 must finish M1 before walking back.
      calendar.at(10, () => work("M1", 1, 10, { attendance: "continuous" }));
      calendar.run();
      const resumed = result.events.find(
        (e) => e.kind === "work" && e.assetId === "M2" && e.start >= 15,
      );
      return { reliefs: result.shifts!.reliefs, resumed };
    }
    expect(run(false)).toMatchObject({
      reliefs: 0,
      resumed: { crew: ["P0"], start: 26, end: 46 },
    });
    expect(run(true)).toMatchObject({
      reliefs: 1,
      resumed: { crew: ["P1"], start: 20, end: 40 },
    });
  });

  it("honours disabled in-shift relief when sampling needs the current operator", () => {
    const { calendar, result, work, asset, lot } = fixture(
      [["M1", "M2"], ["M2"]],
      { relief: false },
    );
    work("M2", 1, 30);
    calendar.at(10, () =>
      calendar.sample({
        asset: asset("M1"),
        lot: lot("sample"),
        people: 1,
        left: 5,
        done: () => {},
      }),
    );
    calendar.run();
    expect(result.shifts!.reliefs).toBe(0);
    for (const kind of ["work", "sample"]) {
      const events = result.events.filter((e) => e.kind === kind);
      expect(events.every((e) => e.crew?.[0] === "P0")).toBe(true);
      expect(events.reduce((n, e) => n + e.end - e.start, 0)).toBe(
        kind === "work" ? 30 : 5,
      );
    }
  });
});
