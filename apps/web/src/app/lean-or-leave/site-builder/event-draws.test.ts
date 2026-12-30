import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { campusSite } from "./campus";
import type { Distribution } from "./distribution";
import {
  cellKey,
  inspectionKey,
  partKey,
  sampleKey,
  speedKey,
  staffKey,
  personalKey,
} from "./distribution-keys";
import { distributionCatalog } from "./distribution-catalog";
import { codedSite } from "./project-model";
import { bindDraws, eventDraw, shiftAttendance } from "./event-draws";
import { simulatedPurchases } from "./procurement-plan";
import { defaultShiftPolicy } from "./shift-policy";
import { defaultSupport } from "./support";
import { SupportRuntime } from "./support-runtime";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";

const fixed = (value: number): Distribution => ({
  kind: "empirical",
  params: [value],
  origin: "assumption",
});

function fixture() {
  const study = baselineV7Study();
  study.plan.orders = study.plan.orders.slice(0, 1);
  return study;
}

describe("Event draws in a weekly run", () => {
  it("keys draws by physical event and seed, independent of visit order and isolated from the study", () => {
    const { site } = fixture();
    const config = {
      receiptDelayHours: {
        ...fixed(0),
        kind: "uniform" as const,
        params: [1, 24],
      },
    };
    const draw = (seed: number, events: string[]) => {
      const simulation = { ...site };
      bindDraws(simulation, seed, config);
      return events.map((id) => eventDraw(simulation, "receiptDelayHours", id));
    };
    const [a, b] = draw(12, ["a", "b"]);
    expect(a).not.toEqual(b);
    expect(draw(12, ["b", "a", "b"])).toEqual([b, a, b]);
    expect(draw(13, ["a"])).not.toEqual([a]);
    expect(eventDraw(site, "receiptDelayHours", "a")).toBeUndefined();
  });

  it("delays transport on failure in parallel with notification and respects material inheritance", () => {
    const { site, plan, options } = fixture();
    const step = site.products
      .find((p) => p.id === "h1-a-c")!
      .steps.find((s) => s.id === "resin")!;
    const key = (field: string) => sampleKey("h1-a-c", "resin", field);
    bindDraws(site, 1, {
      [key("transport")]: fixed(20),
      [key("failure")]: {
        kind: "bernoulli",
        origin: "expert",
        params: [100, 30],
      },
      [key("notification")]: fixed(40),
      [inspectionKey("h1", "sampling")]: fixed(6),
      [inspectionKey("h1", "measurement")]: fixed(50),
      [key("measurement")]: fixed(8),
    });
    const duration = () => {
      const { lots, issues } = simulateWeek(site, plan, options);
      expect(issues).toEqual([]);
      return lots[0].labEnd! - lots[0].batchEnd!;
    };
    expect(duration()).toBe(6 + Math.max(20 + 30, 40) + 10 + 50 + 5);
    step.sample!.measurement = 7;
    expect(duration()).toBe(6 + 50 + 10 + 8 + 5);
  });

  it("selects only the actual changeover cell, line speed and defect cuts per roll", () => {
    const { site, plan, options } = fixture();
    bindDraws(site, 1, {
      [cellKey("M2", "setup", "H1", "H1", 2)]: fixed(22),
      [cellKey("M2", "setup", "H1", "H1", 3)]: fixed(100),
      [speedKey("F2", "h1-a-c", "upper")]: fixed(12),
      slitterStops: fixed(2),
    });
    const { events, issues } = simulateWeek(site, plan, options);
    expect(issues).toEqual([]);
    const minutes = (rows: typeof events) =>
      rows.reduce((sum, e) => sum + e.end - e.start, 0);
    expect(
      minutes(events.filter((e) => e.kind === "setup" && e.assetId === "M2")),
    ).toBe(22 + 5);
    expect(
      minutes(
        events.filter((e) => e.kind === "work" && e.itemId === "A01-1-O1"),
      ),
    ).toBe(94);
    // Both sides use the same recipe on this line.
    expect(
      minutes(
        events.filter((e) => e.kind === "work" && e.itemId === "A01-1-U1"),
      ),
    ).toBe(94);
    const cuts = events.filter(
      (e) => e.itemId === "A01-1-T1.1-S" && e.stopIndex,
    );
    expect(cuts.map((e) => e.stopIndex)).toEqual([1, 2]);
  });

  it("draws attendance once per shift and roster position, including after pseudonymisation", () => {
    const { site, plan, options } = fixture();
    const absence = (percent: number): Distribution => ({
      kind: "binomial",
      origin: "assumption",
      params: [percent],
    });
    bindDraws(site, 123, { [staffKey("Früh")]: absence(50) });
    const positions = (team: typeof site.people, at: number) =>
      shiftAttendance(site, team)!(at).map((p) => team.indexOf(p));
    const morning = positions(site.people, 0);
    const coded = site.people.map((p, i) => ({
      ...p,
      id: "p" + i,
      name: "Operator " + i,
    }));
    expect(positions(coded, 479)).toEqual(morning);
    expect(positions(site.people, 1440)).not.toEqual(morning);

    site.shiftPolicy = { ...defaultShiftPolicy(), enabled: true };
    bindDraws(site, 1, { [staffKey("Früh")]: absence(100) });
    const result = simulateWeek(site, plan, options);
    expect(result.lots[0].start).toBe(480);
  });

  it("excludes personal overrides from the team sample and carries them across shifts", () => {
    const { site } = fixture();
    const [person, other] = site.people.filter((p) => p.shift === "Früh");
    site.people = [person, other];
    person.id = "private-id";
    person.absence = fixed(0);
    const personal = distributionCatalog(site).find(
      (v) => v.value === person.absence,
    )!;
    expect(personal.id).toBe(personalKey("Production", "P001"));
    expect(JSON.stringify(personal)).not.toContain(person.id);
    bindDraws(site, 567, {
      [staffKey("Früh")]: fixed(0),
      [staffKey("Früh", "Production")]: fixed(100),
      [personal.id]: person.absence,
    });
    const roster = shiftAttendance(site, site.people)!;
    expect(roster(0)).toEqual([person]);
    expect(roster(479)).toBe(roster(0));
    person.shift = "Nacht";
    const saved = codedSite(site);
    bindDraws(saved, 567, {
      [staffKey("Nacht")]: fixed(100),
      [personal.id]: person.absence,
    });
    expect(shiftAttendance(saved, saved.people)!(960)).toEqual([
      saved.people[0],
    ]);
  });

  it("keeps a fixed team or profile at nominal attendance even when the shift has absences", () => {
    const { site } = fixture();
    const [person, other] = site.people.filter((p) => p.shift === "Früh");
    const team = [person, other];
    const role = staffKey("Früh", "Production");
    const shift = staffKey("Früh");
    site.uncertainty = { [role]: fixed(20), [shift]: fixed(100) };
    person.absence = { kind: "binomial", origin: "assumption", params: [100] };
    const own = distributionCatalog(site).find(
      (v) => v.value === person.absence,
    )!.id;
    bindDraws(site, 567, { [shift]: fixed(100), [own]: person.absence });
    expect(shiftAttendance(site, team)!(0)).toEqual([other]);
    bindDraws(site, 567, { [shift]: fixed(100), [role]: fixed(100) });
    expect(shiftAttendance(site, team)!(0)).toEqual([person]);
  });

  it("applies sampled maintenance intervals in operating hours and service times in minutes", () => {
    const { site, plan, options } = fixture();
    site.assets.find((a) => a.id === "M2")!.parts = [
      { name: "Drive", hours: 800, maintenance: { duration: 30, elapsed: 0 } },
    ];
    bindDraws(site, 1, {
      [partKey("M2", 0, "hours", "Drive")]: fixed(1),
      [partKey("M2", 0, "duration", "Drive")]: fixed(17),
    });
    const report = simulateWeek(site, plan, options).maintenance!;
    expect(report.orders[0]).toMatchObject({
      due: 60,
      duration: 17,
      operatingMinutes: 445,
    });
    expect(report.orders[1]).toMatchObject({ lotId: "A01-2", duration: 17 });
  });

  it("samples one observed absence rate per shift and keeps the selected people for every task", () => {
    const { site } = fixture();
    const team = site.people.filter((p) => p.shift === "Früh").slice(0, 8);
    expect(team.length).toBeGreaterThan(2);
    const id = staffKey("Früh");
    bindDraws(site, 42, { [id]: fixed(50) });
    const roster = shiftAttendance(site, team)!;
    const expected = team.length - Math.round(team.length / 2);
    expect(roster(0)).toHaveLength(expected);
    expect(roster(479)).toBe(roster(0));
    expect(new Set(roster(0)).size).toBe(expected);
    const coded = team.map((p, i) => ({
      ...p,
      name: "Person " + i,
      id: "p" + i,
    }));
    expect(
      shiftAttendance(site, coded)!(0).map((p) => coded.indexOf(p)),
    ).toEqual(roster(0).map((p) => team.indexOf(p)));
    bindDraws(site, 42, { [id]: { ...fixed(0), params: [0, 100] } });
    const daily = shiftAttendance(site, team)!;
    const counts = Array.from({ length: 30 }, (_, i) => daily(i * 1440).length);
    expect(new Set(counts)).toEqual(new Set([0, team.length]));
  });

  it("uses the material's sampled inspection once per incoming delivery lot", () => {
    const site = campusSite();
    const settings = defaultSupport();
    site.support = settings;
    settings.oven.enabled = false;
    settings.oven.lead = 0;
    settings.intake.batchesPerLot = 2;
    settings.supply.travel = 0;
    settings.supply.returnMinutes = 0;
    const recipe = site.assets.find((a) => a.id === "M1")!.recipes![0];
    const single = { ...recipe, inputs: recipe.inputs.slice(0, 1) };
    const id = single.inputs[0].materialId!;
    bindDraws(site, 1, {
      [inspectionKey(id, "sampling")]: fixed(12),
      [inspectionKey(id, "measurement")]: fixed(60),
    });
    const { transport, notice, scheduling, feedback } = settings.intake;
    const expected =
      12 + Math.max(transport, notice) + scheduling + 60 + feedback;
    const support = new SupportRuntime(site);
    expect(support.prepareMixer(single, 0, "A")).toBe(expected);
    expect(support.prepareMixer(single, 0, "B")).toBe(expected);
    expect(support.summary().intakeTests).toBe(1);
  });

  it("shares the sampled arrival across consumers of one purchase without moving the planned arrival", () => {
    const { site, plan, options } = fixture();
    const nominal = simulatedPurchases(site, [plan], {
      ...options,
      receiptDelayHours: 0,
    });
    bindDraws(site, 1, { receiptDelayHours: fixed(250.5) });
    const sampled = simulatedPurchases(site, [plan], {
      ...options,
      receiptDelayHours: 500,
    });
    expect(sampled.lines).toEqual(nominal.lines);
    for (const id of ["A01-1-mix", "A01-2-mix"])
      expect(sampled.byInput.get(id)?.get("base")).toBe(
        nominal.byInput.get(id)!.get("base")! + 250.5 * 60,
      );
  });

  it("keeps a moved receipt paired and draws a new delay for an actual weekly repeat", () => {
    const { site, plan, options } = fixture();
    const idle = { ...plan, orders: [] };
    const values: Record<string, Distribution> = {
      receiptDelayHours: {
        kind: "uniform",
        params: [1, 120],
        origin: "assumption",
      },
    };
    bindDraws(site, 42, values);
    const original = simulatedPurchases(site, [idle, plan], options).byInput;
    const repeat = simulatedPurchases(site, [plan, idle], options).byInput;
    const arrival = original.get("W2-A01-1-mix")!.get("base")!;
    expect(repeat.get("W1-A01-1-mix")!.get("base")).not.toBe(arrival - WEEK);

    bindDraws(site, 42, values, new Map([["W1-A01", "W2-A01"]]));
    const moved = simulatedPurchases(site, [plan, idle], options).byInput;
    expect(moved.get("W2-A01-1-mix")!.get("base")).toBe(arrival - WEEK);
  });
});
