import { describe, expect, it } from "vitest";
import type { Person, PhaseAttendance, Step } from "./model";
import { defaultShiftPolicy, type ShiftPolicy } from "./shift-policy";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { weekExample } from "./week-routes";

function operation({
  name = "Cleaning",
  start = 170,
  minutes = 20,
  attendance,
  phases,
  followup,
  policy = {},
  replacement,
}: {
  name?: string;
  start?: number;
  minutes?: number;
  attendance?: PhaseAttendance;
  phases?: Step["phases"];
  followup?: Step["phases"];
  policy?: Partial<ShiftPolicy>;
  replacement?: Person;
} = {}) {
  const site = weekExample();
  const options = standardWeek();
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  site.shiftPolicy = {
    ...defaultShiftPolicy(),
    enabled: true,
    mode: "fixed",
    ...policy,
  };
  site.people = [{ id: "A", name: "One", shift: "Früh", skills: ["M1"] }];
  if (replacement) site.people.push(replacement);
  const machine = { ...site.assets.find((a) => a.id === "M1")!, crew: 1 };
  const cal = new WeekCalendar(site, options, result, 1, 480);
  const lot = {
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
    status: "open" as const,
    reason: "",
  };
  const job = {
    lot,
    bookedAt: start,
    machine,
    recipe: {
      productId: "p",
      stepId: "s",
      name: "operate",
      inputs: [],
      phases: phases ?? [{ name, minutes, attendance }],
    },
    resin: "r",
    priority: 1,
    begin: () => {},
    done: () => {},
    label: "Mix",
  };
  cal.enqueue(job);
  if (followup)
    cal.enqueue({ ...job, recipe: { ...job.recipe, phases: followup } });
  cal.run();
  const work = result.events.filter((e) => e.kind === "work");
  const wait = result.events
    .filter((e) => e.kind === "staff")
    .reduce((sum, e) => sum + e.end - e.start, 0);
  const report = result.shifts!;
  const pauses = report?.events.filter(
    (e) => e.kind === "regular" || e.kind === "flexible",
  );
  return { work, wait, report, pauses };
}

describe("Operator attendance at the same mixer and break window", () => {
  it.each([true, false])(
    "changes phase crew without altering machine crew (breaks %s)",
    (enabled) => {
      const settings = {
        start: 5,
        policy: { enabled, relief: false, handoverMinutes: 0 },
        phases: [
          { name: "Load", minutes: 5, people: 1 },
          { name: "Fill", minutes: 10, people: 2 },
          { name: "Heat", minutes: 15, people: 0 },
          { name: "Check", minutes: 5 },
        ],
      };
      const { work, wait } = operation({
        ...settings,
        replacement: { id: "B", name: "Two", shift: "Früh", skills: ["M1"] },
      });
      expect(wait).toBe(0);
      expect(
        work.map(({ crew, start, end }) => [crew?.length, start, end]),
      ).toEqual([
        [1, 5, 10],
        [2, 10, 20],
        [0, 20, 35],
        [1, 35, 40],
      ]);
      expect(operation(settings).wait).toBeGreaterThan(0);
    },
  );
  it("rechecks staff when a new operation starts without setup", () => {
    const next = (people: number) =>
      operation({
        start: 5,
        minutes: 5,
        policy: { enabled: false },
        followup: [{ name: "Fill", minutes: 5, people }],
      });
    expect(next(0).work).toMatchObject([
      { start: 5, end: 10, crew: ["A"] },
      { start: 10, end: 15, crew: [] },
    ]);
    expect(next(2).work).toHaveLength(1);
    expect(next(2).wait).toBeGreaterThan(0);
  });
  it("continues autonomous mixing through the same break that pauses cleaning", () => {
    const mixing = operation({ name: "Production" });
    const cleaning = operation();
    expect(mixing.pauses).toEqual(
      cleaning.pauses.map((p) => ({ ...p, station: undefined })),
    );
    expect(mixing.pauses).toMatchObject([
      { start: 180, end: 210 },
      { start: 315, end: 330 },
    ]);
    expect(mixing.report).toMatchObject({
      required: 2,
      taken: 2,
      breakMinutes: 45,
    });
    expect(mixing.work).toMatchObject([{ start: 170, end: 190, crew: [] }]);
    expect(mixing.wait).toBe(0);
    expect(cleaning.work).toMatchObject([
      { start: 170, end: 180, crew: ["A"] },
      { start: 210, end: 220, crew: ["A"] },
    ]);
    expect(cleaning.wait).toBe(30);
    expect(operation({ name: "Production", attendance: "manual" }).wait).toBe(
      30,
    );
    expect(
      operation({ name: "Production", policy: { autonomousMixing: false } })
        .wait,
    ).toBe(30);
    expect(
      operation({ name: "Custom phase", attendance: "automatic" }).wait,
    ).toBe(0);
  });
  it("delays continuous work and reports an impossible shift without crediting work", () => {
    const protectedRun = operation({ policy: { interruptSetup: false } });
    expect(protectedRun.work).toMatchObject([
      { start: 210, end: 230, crew: ["A"] },
    ]);
    expect(protectedRun.report.conflicts).toBe(0);
    const impossible = operation({
      attendance: "continuous",
      start: 0,
      minutes: 400,
    });
    expect(impossible.work).toHaveLength(0);
    expect(impossible.report).toMatchObject({ taken: 2, conflicts: 1 });
    expect(
      impossible.report.events.find((e) => e.kind === "conflict"),
    ).toMatchObject({ station: "M1", lotId: "lot" });
  });
  it("charges a briefing only for an available qualified replacement", () => {
    const replacement: Person = {
      id: "B",
      name: "Two",
      shift: "Früh",
      skills: ["M1"],
    };
    const policy = { mode: "staggered" as const };
    const covered = operation({ policy, replacement });
    expect(covered.work).toMatchObject([
      { start: 170, end: 180, crew: ["A"] },
      { start: 185, end: 195, crew: ["B"] },
    ]);
    expect(covered.report).toMatchObject({
      taken: 4,
      reliefs: 1,
      handoverMinutes: 5,
    });
    expect(
      covered.report.events.find((e) => e.kind === "handover"),
    ).toMatchObject({ start: 180, end: 185, personId: "B", from: "A" });
    expect(
      operation({ policy, replacement: { ...replacement, skills: ["M2"] } })
        .wait,
    ).toBe(30);
    expect(
      operation({ policy: { ...policy, relief: false }, replacement }).wait,
    ).toBe(30);
  });
  it("moves an adaptive break to a free gap, forcing it at the inclusive latest start", () => {
    const policy = { mode: "adaptive" as const };
    const open = operation({ policy });
    expect(open.pauses).toMatchObject([
      { start: 190, end: 220 },
      { start: 315, end: 330 },
    ]);
    expect(open.wait).toBe(0);
    const long = operation({ policy, minutes: 120 });
    expect(long.pauses).toMatchObject([
      { start: 270, end: 300 },
      { start: 320, end: 335 },
    ]);
    expect(long.wait).toBe(30);
  });
  it("draws repeatable start times independently for each pause", () => {
    const pauses = (seed: number) =>
      operation({ policy: { mode: "random", seed } }).pauses.map(
        (e) => e.start,
      );
    expect(pauses(7)).toEqual(pauses(7));
    expect(pauses(7)).not.toEqual(pauses(8));
    for (let seed = 1; seed < 10; seed++) {
      const [regular, flexible] = pauses(seed);
      expect(regular).toBeGreaterThanOrEqual(180);
      expect(regular).toBeLessThanOrEqual(270);
      expect(flexible).toBeGreaterThanOrEqual(315);
      expect(flexible).toBeLessThanOrEqual(420);
    }
  });
});
