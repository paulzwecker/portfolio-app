import { describe, it, expect } from "vitest";
import { legacyCampus } from "./campus";
import { speedKey } from "./distribution-keys";
import { bindDraws } from "./event-draws";
import type { Recipe } from "./model";
import { defaultShiftPolicy } from "./shift-policy";
import { nominalTapeExtra, validTapeProduction } from "./tape-progress";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import type { TapeRun, WeekLot } from "./week-model";

function fixture({
  outageStart = 0,
  outageMinutes = 0,
  end = 100,
  changeMinutes = 3,
  auto = false,
  people = 2,
  speed = 0,
  rolls = 2,
  breakAt = 0,
} = {}) {
  const site = legacyCampus();
  const options = {
    ...standardWeek(),
    outageAsset: "T1",
    outageStart,
    outageMinutes,
  };
  const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
  site.people = Array.from({ length: people }, (_, i) => ({
    id: "P" + i,
    name: "P" + i,
    shift: "Früh",
    skills: ["T1"],
  }));
  if (breakAt)
    site.shiftPolicy = {
      ...defaultShiftPolicy(),
      enabled: true,
      mode: "fixed",
      regular: { earliest: breakAt, latest: breakAt, duration: 7 },
    };
  const machine = { ...site.assets.find((a) => a.id === "T1")!, crew: 2 };
  const lot: WeekLot = {
    id: "A-1",
    orderId: "A",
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
  const recipe: Recipe = {
    productId: "A",
    stepId: "tape",
    name: "Tape",
    inputs: [],
    speedMPerMinute: (rolls * 500) / 40,
    web: { lengthM: 500, rolls, widthM: 1, minM: 400, maxM: 1000 },
    phases: [
      { name: "Setup", minutes: 5 },
      { name: "Production", minutes: 40 },
      { name: "Cleaning", minutes: 5 },
    ],
  };
  if (auto) for (const p of recipe.phases) p.attendance = "automatic";
  if (speed)
    bindDraws(site, 1, {
      [speedKey("T1", "A", "tape")]: {
        kind: "empirical",
        params: [speed],
        origin: "assumption",
      },
    });
  const run: TapeRun = {
    id: "A-1-T1",
    parents: ["A-1-O1", "A-1-U1"],
    rolls,
    lengthM: 500,
    upperM: 1000,
    lowerM: 1020,
    fibreM: 990,
    upperUsedM: 0,
    lowerUsedM: 0,
    fibreUsedM: 0,
    upperStockM: 1100,
    lowerStockM: 1100,
    readyAt: 0,
    creelAt: 0,
    wound: [],
    draws: [],
    changes: 0,
    changeMinutes: 0,
  };
  const calendar = new WeekCalendar(site, options, result, 1, end);
  calendar.enqueue({
    machine,
    lot,
    recipe,
    resin: "H1",
    priority: 1,
    itemId: run.id,
    label: "Impregnate",
    tapeRun: {
      run,
      changeMinutes,
      wound: (index, at) => {
        expect(calendar.now).toBe(at);
        expect(index).toBe(run.wound.length + 1);
        expect(run.upperUsedM).toBeCloseTo((index * run.upperM) / rolls, 8);
        run.wound.push(at);
      },
    },
    begin: () => {
      run.started = calendar.now;
    },
    done: () => {
      run.finished = calendar.now;
    },
  });
  return { calendar, run, result, recipe, lot, machine };
}

describe("Continuous tape progress", () => {
  it("draws film and fibre during winding only, with a timed handoff before the next roll and routine cleaning", () => {
    const { calendar, run, result, machine } = fixture();
    expect(calendar.machineReadyAt(machine)).toBe(53);
    expect(run.draws).toEqual([]);
    calendar.at(8, () => {});
    calendar.at(24, () => {});
    calendar.run();
    expect(run).toMatchObject({
      started: 0,
      wound: [25, 48],
      finished: 53,
      changes: 1,
      changeMinutes: 3,
      upperUsedM: 1000,
      lowerUsedM: 1020,
      fibreUsedM: 990,
      draws: [
        {
          start: 5,
          end: 25,
          roll: 1,
          metres: 500,
          upperM: 500,
          lowerM: 510,
          fibreM: 495,
        },
        {
          start: 28,
          end: 48,
          roll: 2,
          metres: 500,
          upperM: 500,
          lowerM: 510,
          fibreM: 495,
        },
      ],
    });
    expect(result.setup).toBe(3);
    const change = result.events.find((e) => e.kind === "setup");
    expect(change).toMatchObject({ start: 25, end: 28 });
    expect(change?.crew).toHaveLength(2);
  });
  it.each(["outage", "break"])(
    "preserves the unspent input balance during a %s",
    (kind) => {
      const { calendar, run } = fixture(
        kind === "outage"
          ? { outageStart: 15, outageMinutes: 7 }
          : { breakAt: 15 },
      );
      calendar.at(18, () => {
        expect(run).toMatchObject({
          upperUsedM: 250,
          lowerUsedM: 255,
          fibreUsedM: 247.5,
          wound: [],
        });
      });
      calendar.run();
      expect(run).toMatchObject({
        wound: [32, 55],
        finished: 60,
        draws: [
          { start: 5, end: 15, metres: 250 },
          { start: 22, end: 32, metres: 250 },
          { start: 35, end: 55, metres: 500 },
        ],
      });
    },
  );
  it("reports only the partial roll and real consumption when the horizon cuts through winding", () => {
    const { calendar, run } = fixture({ end: 38 });
    calendar.run();
    expect(run).toMatchObject({
      upperUsedM: 750,
      lowerUsedM: 765,
      fibreUsedM: 742.5,
      wound: [25],
    });
    expect(run.draws.at(-1)).toMatchObject({
      roll: 2,
      start: 28,
      end: 38,
      metres: 250,
    });
    expect(run.finished).toBeUndefined();
  });
  it("keeps a partly completed roll change across a technical stop", () => {
    const { calendar, run, result } = fixture({
      outageStart: 26,
      outageMinutes: 7,
    });
    calendar.at(32, () => {
      expect(run).toMatchObject({
        changeMinutes: 1,
        changes: 0,
        upperUsedM: 500,
        wound: [25],
      });
    });
    calendar.run();
    expect(run).toMatchObject({
      wound: [25, 55],
      changes: 1,
      changeMinutes: 3,
    });
    expect(result.setup).toBe(3);
  });
  it("requires qualified crew for an output roll change even when winding is automatic", () => {
    const { calendar, run, result } = fixture({ auto: true, people: 1 });
    calendar.run();
    expect(run).toMatchObject({
      upperUsedM: 500,
      wound: [25],
      changes: 0,
      changeMinutes: 0,
    });
    expect(result.events).toContainEqual(
      expect.objectContaining({ kind: "staff", start: 25, end: 100 }),
    );
    expect(run.finished).toBeUndefined();
  });
  it("draws speed once and rounds cumulative boundaries without adding a minute at every cut", () => {
    const { calendar, run } = fixture({
      speed: 150,
      rolls: 3,
      changeMinutes: 0,
    });
    calendar.run();
    expect(run).toMatchObject({
      wound: [8, 12, 15],
      finished: 20,
      changes: 2,
      changeMinutes: 0,
    });
    expect(run.draws.map((d) => d.metres)).toEqual([500, 500, 500]);
  });
  it("reserves a whole minute per master roll even for a very fast sampled speed", () => {
    const { calendar, run, recipe } = fixture({
      speed: 10000,
      rolls: 3,
      changeMinutes: 0,
    });
    recipe.phases[0].minutes = 12;
    calendar.run();
    expect(run.wound).toEqual([13, 14, 15]);
    expect(run.finished).toBe(20);
  });
  it.each([
    [40, 3],
    [2, 3],
    [0.2, 0],
    [0.2, 3],
  ])(
    "agrees with planned minutes for %d productive minutes and %d min per change",
    (minutes, changeMinutes) => {
      const { calendar, run, recipe, machine } = fixture({
        rolls: 5,
        changeMinutes,
      });
      recipe.phases[1].minutes = minutes;
      const planned =
        Math.ceil(10 + minutes) +
        nominalTapeExtra(recipe, 10 + minutes, changeMinutes);
      expect(calendar.machineReadyAt(machine)).toBe(planned);
      calendar.run();
      expect(run.finished).toBe(planned);
    },
  );
  it("completes cleaning if the last wound output is handed off immediately", () => {
    const { calendar, run, lot } = fixture();
    calendar.at(
      48,
      () => {
        lot.status = "complete";
      },
      true,
    );
    calendar.run();
    expect(run.finished).toBe(53);
  });
  it("rejects ambiguous operations and a tape recipe containing only setup and cleaning", () => {
    const { recipe } = fixture();
    expect(validTapeProduction(recipe)).toBe(true);
    recipe.phases[1].name = "Wind tape";
    expect(validTapeProduction(recipe)).toBe(true);
    recipe.phases.splice(1, 1);
    expect(validTapeProduction(recipe)).toBe(false);
    recipe.phases.push(
      { name: "Production", minutes: 5 },
      { name: "Produktion", minutes: 5 },
    );
    expect(validTapeProduction(recipe)).toBe(false);
  });
});
