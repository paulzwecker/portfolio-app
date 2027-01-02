import { describe, expect, it } from "vitest";
import {
  createExperiment,
  openExperiment,
  saveExperiment,
} from "./experiment-file";
import { cargoStockAt } from "./cargo-stock";
import { mixerTrial, trialRecipes } from "./mixer-trial";
import { simulateProcess } from "./process-v7";
import { resinBalance, resinDecision } from "./resin-balance";
import { stagedCharges } from "./staged-charges";
import { emptyPlan } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { WEEK, type WeekResult } from "./week-model";
import { chainStudy } from "./week-resin-chain.fixture";
import {
  STUDY_ENGINE,
  parseStudy,
  serializeStudy,
  type WeekStudy,
} from "./week-study";

// A study replaces personal IDs with roster codes. Compare the same people,
// resources, inventory transitions and times on both sides of that boundary.
function replay(study: WeekStudy, extend = false) {
  const run = ({ site, plan, options }: WeekStudy) =>
    extend
      ? simulatePeriod(site, [plan, emptyPlan()], options)
      : simulateWeek(site, plan, options);
  const reopened = parseStudy(serializeStudy(study));
  const before = run(study);
  const codes = new Map(
    study.site.people.map((p, i) => [p.id, reopened.site.people[i].id]),
  );
  const events = before.events.map((e) => ({
    ...e,
    crew: e.crew?.map((id) => codes.get(id) ?? id),
  }));
  const result = run(reopened);
  expect(result.issues).toEqual([]);
  expect(result).toEqual({ ...before, events });

  const until = new Map<string, number>();
  for (const e of result.events) {
    const resources = [...(e.crew ?? [])];
    if (e.resource) resources.push(e.resource);
    for (const id of resources) {
      expect(e.start, id + " · " + e.label).toBeGreaterThanOrEqual(
        until.get(id) ?? 0,
      );
      until.set(id, e.end);
    }
  }
  return result;
}

const charges = ({ events }: WeekResult) =>
  events.flatMap((e) => (e.mix ? [e.mix] : []));

function coldWait({ events }: WeekResult) {
  return events
    .filter(
      (e) =>
        e.assetId === "TK" && e.label === "Resin frozen · Awaiting lab release",
    )
    .map((e) => [e.start, e.end]);
}

describe("One order from two truck receipts through timed resin filling", () => {
  it("reconciles the isolated process and mixer trial with the staffed plant and a delayed release", () => {
    const study = chainStudy();
    study.plan.orders[0].resinReview = { hold: false, delayMinutes: 220 };
    const week = replay(study);
    const [lot] = week.lots;
    const { result: receipt, releasedAt } = lot.process!;
    const { graph } = study.site.workflows![0];
    const isolated = simulateProcess(study.site, graph);
    expect(isolated.issues).toEqual([]);
    expect(receipt.cargo).toEqual(isolated.cargo);
    expect(receipt.stock).toEqual(isolated.stock);
    expect(receipt.personMinutes).toBe(isolated.personMinutes);
    // Standalone uses one fixed shift. The plant rotates after eight hours.
    const trips = (p: typeof isolated) =>
      p.cycles!.map((c) => ({ ...c, crew: c.crew.length }));
    expect(trips(receipt)).toEqual(trips(isolated));
    expect(receipt.cargo!.reduce((sum, c) => sum + c.actual, 0)).toBe(680);
    const ready = (minute: number) =>
      cargoStockAt(receipt, minute).reduce((sum, r) => sum + r.available, 0);
    expect([ready(587), ready(588)]).toEqual([0, 195]);
    const weighed = receipt.stock!.reduce(
      (sum, e) => sum + (e.weighed ?? 0),
      0,
    );
    expect(weighed).toBe(485);
    expect(week.support!.ovenLoads).toBe(0);
    const oven = graph.blocks.find((b) => b.cargoAction === "preheat")!;
    expect(receipt.steps.find((s) => s.blockId === oven.id)).toMatchObject({
      start: 88,
      end: 568,
    });
    expect(releasedAt).toBe(578);

    const ports = stagedCharges(graph)!;
    const [stored] = trialRecipes(study.site, ports);
    const trial = mixerTrial(
      graph,
      isolated,
      ports,
      stored.recipe,
      stored.crew,
    )!;
    expect(trial.lots[0]).toMatchObject({ start: 578, batchEnd: 807 });
    // Only the plant moves the prepared load for 60 min plus two handlings.
    // The later weighing gates the second charge in both simulations.
    expect(lot).toMatchObject({
      start: 642,
      batchEnd: 807,
      kg: 500,
      status: "complete",
    });
    expect(week.events.filter((e) => e.waitingForCharge)).toMatchObject([
      { start: 692, end: 788, crew: [] },
    ]);
    expect(charges(week)).toEqual(charges(trial));
    expect(charges(week).map((m) => [m.kind, m.amount])).toEqual([
      ["charge", 405],
      ["charge", 78],
      ["check", 2],
      ["topUp", 2],
      ["recheck", 0],
    ]);
    const additive = stored.recipe.inputs.find(
      (i) => i.materialId === "add-c",
    )!;
    expect(weighed + additive.amount).toBe(lot.kg);
    const sample = week.events.find(
      (e) => e.kind === "sample" && e.crew?.length,
    )!;
    expect(sample).toMatchObject({ start: 807, end: 812 });
    expect(sample.crew).toHaveLength(2);
    expect(lot.filling).toMatchObject({
      containers: 7,
      minutes: 36,
      filledAt: 855,
      lastPickup: 918,
      cleanMinutes: 25,
    });
    expect(
      lot.units.map((u) => [
        u.kg,
        u.fill!.started,
        u.fill!.ready,
        u.pickup,
        u.frozen,
      ]),
    ).toEqual([
      [160, 812, 822, 839, 901],
      [160, 822, 832, 839, 901],
      [160, 839, 849, 918, 980],
      [20, 849, 855, 918, 980],
    ]);
    const loads = week.events.filter(
      (e) => e.transportPhase === "loaded" && e.from === "AB1",
    );
    expect(
      loads.map((e) => [e.start, e.end, e.units, e.driverId, e.resource]),
    ).toEqual([
      [839, 899, 2, "Driver 1", "Vehicle 1"],
      [918, 978, 2, "Driver 1", "Vehicle 1"],
    ]);
    expect(loads.flatMap((e) => e.itemIds)).toEqual(lot.units.map((u) => u.id));
    expect(week.peak).toMatchObject({ AB1: 2, TK: 4 });
    expect(lot.mixerFree).toBe(943);
    expect(lot.labEnd).toBe(1097);
    expect(coldWait(week)).toEqual([[980, 1097]]);
    expect(lot.units.every((u) => u.exit! >= lot.labEnd!)).toBe(true);
    expect(lot.usedKg).toBe(480);
    expect(week.remainders).toEqual([
      { materialId: "h1", unit: "kg", kept: 20, scrap: 0 },
    ]);
  });

  it("dispatches the first pallet alone if a mixer outage interrupts the second", () => {
    const study = chainStudy();
    const normal = replay(study);
    const [base] = normal.lots;
    expect(base.units.map((u) => u.pickup)).toEqual([839, 839, 918, 918]);
    expect(base.labEnd).toBe(877);
    study.options = {
      ...study.options,
      outageAsset: "M3",
      outageStart: 825,
      outageMinutes: 60,
    };
    const stopped = replay(study);
    const [lot] = stopped.lots;
    expect(lot.process!.result.stock).toEqual(base.process!.result.stock);
    expect(charges(stopped)).toEqual(charges(normal));
    expect(lot.labEnd).toBe(base.labEnd);
    expect(lot.units[1].fill!.ready).toBe(base.units[1].fill!.ready! + 60);
    expect(lot.units.map((u) => u.pickup)).toEqual([839, 918, 918, 997]);
    expect(lot).toMatchObject({
      status: "complete",
      mixerFree: 1022,
      usedKg: 480,
    });
    expect(stopped.remainders).toEqual(normal.remainders);
  });

  it("retains two local and two departed pallets until each disposal completes", () => {
    const study = chainStudy();
    study.plan.orders[0].resinReview = {
      hold: true,
      delayMinutes: 0,
      mixerScrapMinutes: 20,
      coldScrapMinutes: 30,
    };
    const week = replay(study);
    const [held] = week.lots;
    expect(held).toMatchObject({
      status: "blocked",
      end: 877,
      usedKg: 0,
      mixerFree: 922,
    });
    expect(held.labEnd).toBeUndefined();
    expect(held.filmStart).toBeUndefined();
    expect(resinDecision(held)).toMatchObject({
      held: true,
      scrapped: 500,
      kg: { mixer: 0, pickup: 180, transit: 320, frozen: 0 },
    });
    expect(held.units.map((u) => u.frozen)).toEqual([
      901,
      901,
      undefined,
      undefined,
    ]);
    expect(held.units.every((u) => u.exit === undefined)).toBe(true);
    expect(
      week.events.filter((e) => e.scrapKg).map((e) => [e.start, e.scrapKg]),
    ).toEqual([
      [897, 180],
      [931, 320],
    ]);
    expect(
      week.events
        .filter((e) => e.kind === "storage" && e.end > held.end!)
        .map((e) => [e.assetId, e.units, e.end]),
    ).toEqual([
      ["AB1", 1, 897],
      ["AB1", 1, 897],
      ["TK", 2, 931],
    ]);
  });

  it("continues an unfinished pallet and an active trip across weeks without double counting", () => {
    const study = chainStudy();
    const [order] = study.plan.orders;
    order.release = WEEK - 850;
    const first = replay(study);
    const [open] = first.lots;
    expect(open.status).toBe("open");
    expect(open.units[3].fill!.started).toBe(WEEK - 1);
    expect(open.units[3].fill!.ready).toBeUndefined();
    expect(open.mixerFree).toBeUndefined();
    expect(open.labEnd).toBeUndefined();
    expect(resinBalance(open, WEEK)).toEqual({
      mixer: 20,
      pickup: 160,
      transit: 320,
      frozen: 0,
    });
    const both = replay(study, true);
    const [complete] = both.lots;
    expect(charges(both)).toEqual(charges(first));
    expect(resinBalance(complete, WEEK)).toEqual(resinBalance(open, WEEK));
    expect(complete.units[0].frozen).toBe(WEEK + 51);
    expect(complete.units[3].fill!.ready).toBe(WEEK + 485);
    expect(complete.status).toBe("complete");
    const delivered = both.events.filter(
      (e) => e.transportPhase === "loaded" && e.from === "AB1",
    );
    expect(delivered.map((e) => e.units)).toEqual([2, 1, 1]);
    expect(delivered.flatMap((e) => e.itemIds)).toEqual(
      complete.units.map((u) => u.id),
    );
  });

  it("reopens engine 16 experiments with a quality hold and preserves both study inputs", () => {
    const baseline = chainStudy();
    const variant = structuredClone(baseline);
    variant.plan.orders[0].resinReview = { hold: true, delayMinutes: 220 };
    const input = { baseline, variant };
    const saved = saveExperiment({
      input,
      form: createExperiment(input, 1),
      period: { weeks: 1, backlog: false },
    });
    const file = JSON.parse(saved);
    file.engine = file.baseline.engine = file.variant.engine = 16;
    expect(openExperiment(JSON.stringify(file))).toEqual(openExperiment(saved));
    for (const invalid of ["16", 16.5, STUDY_ENGINE + 1, 7]) {
      file.engine = file.baseline.engine = file.variant.engine = invalid;
      expect(() => openExperiment(JSON.stringify(file))).toThrow(
        /supported Factory Twin experiment/,
      );
    }
  });

  it("reports the freezer wait at cutoff and stops it at a rejection in the next week", () => {
    const study = chainStudy();
    const [order] = study.plan.orders;
    order.release = WEEK - 1000;
    order.resinReview = { hold: true, delayMinutes: 220 };
    const previous = parseStudy(
      JSON.stringify({ ...JSON.parse(serializeStudy(study)), engine: 16 }),
    );
    expect(previous.plan).toEqual(study.plan);
    const first = replay(previous);
    expect(coldWait(first)).toEqual([[WEEK - 20, WEEK]]);
    expect(first.lots[0].filling!.heldAt).toBeUndefined();
    const both = replay(previous, true);
    expect(coldWait(both)).toEqual([[WEEK - 20, WEEK + 97]]);
    expect(resinDecision(both.lots[0])).toMatchObject({
      held: true,
      kg: { frozen: 500 },
      scrapped: 0,
    });
  });
});
