import { checkIntake } from "./intake-summary";
import { assessReadiness } from "./simulation-readiness";
import { baselineV7Study } from "./baseline-v7";
import { labExample } from "./lab-example";
import { describe, expect, it } from "vitest";
import { distributionCatalog } from "./distribution-catalog";
import { rotationKey, staffKey } from "./distribution-keys";
import {
  bindDraws,
  departmentAttendance,
  shiftAttendance,
} from "./event-draws";
import type { Person } from "./model";
import { mixerWindows } from "./nominal-mixer";
import { processResources } from "./process-v7-resources";
import { assignTeam, shiftTemplate } from "./shift-model";
import { defaultShiftPolicy } from "./shift-policy";
import { WeekCalendar } from "./week-calendar";
import { machineCapacity } from "./week-capacity";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { weekExample } from "./week-routes";

const operator: Person = {
  id: "A",
  name: "One",
  shift: "Früh",
  skills: ["M1"],
};
const recipe = {
  productId: "p",
  stepId: "s",
  name: "Manual work",
  inputs: [],
  phases: [{ name: "Load", minutes: 510, people: 1 }],
};
function fixture() {
  const site = weekExample();
  const options = standardWeek();
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  const model = shiftTemplate("8/5", "day");
  site.shiftModels = [model];
  site.people = [assignTeam(operator, model, 0)];
  const machine = site.assets.find((a) => a.id === "M1")!;
  machine.crew = 1;
  return { site, machine, options, result, model };
}
describe("Runtime attendance for coexisting shift models", () => {
  it.each([false, true])(
    "links 09–17 capacity and actual dispatch across 14:00, breaks enabled %s",
    (enabled) => {
      const { site, machine, result, options } = fixture();
      site.shiftPolicy = { ...defaultShiftPolicy(), enabled, mode: "fixed" };
      const calendar = new WeekCalendar(site, options, result, 1, 1440);
      expect(calendar.machineReadyAt(machine)).toBe(180);
      expect(calendar.machineReadyAt(machine, 480)).toBe(480);
      expect(calendar.machineReadyAt(machine, 660)).toBe(1620);
      calendar.enqueue({
        lot: {
          id: "lot",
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
        },
        machine,
        recipe,
        resin: "r",
        priority: 1,
        bookedAt: 0,
        begin: () => {},
        done: () => {},
        label: "Load",
      });
      calendar.run();
      const events = result.events.filter((e) => e.kind === "work");
      expect(events[0].start).toBe(180);
      expect(events.at(-1)?.end).toBe(660);
      const minutes = enabled ? 435 : 480;
      expect(events.reduce((sum, e) => sum + e.end - e.start, 0)).toEqual(
        minutes,
      );
      const row = machineCapacity(site, options, result, [], 0, 1440).find(
        (c) => c.asset.id === "M1",
      );
      expect(row?.available).toEqual(minutes);
      if (enabled)
        expect(result.shifts?.events.map((e) => e.start)).toEqual([360, 495]);
    },
  );
  it("plans only covered mixer slices, skips weekends and rejects incompatible crews", () => {
    const { site, machine, result, options } = fixture();
    const forecast = mixerWindows(site, machine, options, recipe)!;
    expect(forecast.next(0)).toEqual(180);
    expect(forecast.reserve(0).slices).toEqual([
      { start: 180, end: 660 },
      { start: 1620, end: 1650 },
    ]);
    expect(forecast.next(5 * 1440)).toEqual(WEEK + 180);
    site.people.push({ ...operator, id: "B", shift: "Nacht" });
    machine.crew = 2;
    expect(
      mixerWindows(site, machine, options, {
        ...recipe,
        phases: [{ name: "Load", minutes: 60 }],
      })?.reserve(0).conflict,
    ).toMatch(/qualified/);
    expect(
      new WeekCalendar(site, options, result, 1).machineReadyAt(machine),
    ).toBe(Infinity);
  });
  it("scopes absence draws to the actual duty, including department and personal overrides", () => {
    const { site, model } = fixture();
    const absent = {
      kind: "binomial",
      origin: "assumption",
      params: [100],
    } as const;
    model.absence = {
      Production: { ...absent, params: [100] },
      Warehouse: { ...absent, params: [0] },
    };
    site.teams = { Warehouse: [{ ...site.people[0], id: "W" }] };
    site.people.push(
      { ...site.people[0], id: "B", absence: { ...absent, params: [0] } },
      operator,
    );
    site.people[0].id = "C";
    const variables = distributionCatalog(site);
    expect(
      variables.find((v) => v.id === rotationKey("day", "Warehouse")),
    ).toMatchObject({ team: "Warehouse", rotationId: "day" });
    const personal = variables.find((v) => v.value === site.people[1].absence)!;
    expect(personal.source).toContain("8/5 · Team A");
    bindDraws(site, 42, {
      [rotationKey("day", "Production")]: model.absence.Production!,
      [rotationKey("day", "Warehouse")]: model.absence.Warehouse!,
      [personal.id]: personal.value!,
      [staffKey("Früh")]: { ...absent, params: [100] },
    });
    const production = shiftAttendance(site, site.people)!;
    expect(production(60)).toEqual([]);
    expect(production(180).map((p) => p.id)).toEqual(["B"]);
    expect(production(480).map((p) => [p.id, p.shift])).toEqual([
      ["B", "Spät"],
    ]);
    const warehouse = departmentAttendance(site, "Warehouse", {
      Früh: 1,
      Spät: 0,
      Nacht: 0,
    })!;
    expect(warehouse(0)).toEqual([]);
    expect(warehouse(180)).toHaveLength(1);
    expect(warehouse(480)).toHaveLength(1);
    expect(warehouse(660)).toEqual([]);
  });
  it("respects shorter duties with the same start regardless of event query order", () => {
    const { site, model } = fixture();
    model.duties = [{ start: 360, end: 600, days: "RRRRR--" }];
    site.people.push({ ...operator, id: "B" });
    bindDraws(site, 42, {
      [staffKey("Früh")]: {
        kind: "binomial",
        origin: "assumption",
        params: [0],
      },
    });
    const forward = shiftAttendance(site, site.people)!;
    expect(forward(0)).toHaveLength(2);
    expect(forward(240).map((p) => p.id)).toEqual(["B"]);
    const reverse = shiftAttendance(site, site.people)!;
    expect(reverse(240).map((p) => p.id)).toEqual(["B"]);
    expect(reverse(0)).toHaveLength(2);
  });
  it("counts a lab team spanning Monday 06:00, without leaking fallback positions outside duty", () => {
    const { site, model } = fixture();
    model.duties = [{ start: 1380, end: 420, days: "------R" }];
    site.teams = { Lab: [{ ...site.people[0], id: "L" }] };
    const pool = processResources(
      site,
      { groups: [], edges: [], blocks: [] },
      {},
    );
    const task = {
      id: "test",
      name: "Inspection",
      kind: "activity" as const,
      owner: "Lab" as const,
    };
    expect(pool.available(task)).toHaveLength(1);
    pool.changeShift([], "Nacht", false, -421);
    expect(pool.available(task)).toEqual([]);
    pool.changeShift([], "Nacht", false, -420);
    expect(pool.available(task)).toHaveLength(1);
    pool.changeShift([], "Früh", false, 60);
    expect(pool.available(task)).toEqual([]);
  });
  it("reports actual scheduled Lab hours and dispatches inspections only on duty", () => {
    const study = labExample(baselineV7Study());
    const { site } = study;
    const day = shiftTemplate("8/5", "day");
    site.shiftModels = [day];
    site.teams = {
      Lab: [
        assignTeam(
          { ...operator, id: "L001", name: "L001", skills: [] },
          day,
          0,
        ),
      ],
    };
    expect(assessReadiness(study, "lab").checks).toContainEqual(
      expect.objectContaining({
        label: "Shift coverage",
        level: "warning",
        detail: expect.stringContaining("40 of 168"),
      }),
    );
    const run = simulateWeek(site, study.plan, study.options);
    expect(run.issues).toEqual([]);
    const attended = run.events.filter(
      (e) => e.processOwner === "Lab" && e.crew?.length,
    );
    expect(attended.length).toBeGreaterThan(0);
    for (const e of attended) {
      expect(e.start % 1440).toBeGreaterThanOrEqual(180);
      expect(e.end % 1440).toBeLessThanOrEqual(660);
      expect(e.end).toBeLessThanOrEqual(5 * 1440);
    }
  });
  it("uses real shift-start attendance for production setup gaps", () => {
    const { site, machine } = fixture();
    const gaps = checkIntake({
      ...site,
      assets: [machine],
      products: [],
    }).findings.filter((f) => f.shift && !f.team);
    expect(gaps.map((f) => f.shift)).toEqual(["Früh", "Nacht"]);
    expect(gaps[0].message).toContain("First Monday at shift start");
  });
  it("uses the current weekly team, and only counts activated optional shifts", () => {
    const { site, options, machine, result } = fixture();
    const model = shiftTemplate("24/5.5", "week");
    site.shiftModels = [model];
    site.people = [assignTeam(operator, model, 0)];
    const cal = new WeekCalendar(site, options, result, 1);
    expect(cal.machineReadyAt(machine, WEEK)).toBe(WEEK + 960);
    expect(cal.rosterAt(5 * 1440)).toEqual([]);
    model.duties[0].days = "RRRRRX-";
    const changed = new WeekCalendar(site, options, result, 1);
    expect(changed.rosterAt(5 * 1440)).toHaveLength(1);
  });
});
