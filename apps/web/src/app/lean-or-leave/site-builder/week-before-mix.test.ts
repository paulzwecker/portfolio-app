import { describe, expect, it } from "vitest";
import { filmReuseStudy } from "./week-reuse.fixture";
import { simulateWeek, simulatePeriod } from "./week-engine";
import { summarizeHorizon } from "./horizon";
import { weekRoutes } from "./week-routes";

function example() {
  const { site, plan, options } = filmReuseStudy();
  const [first, next] = plan.orders;
  next.filmReuse = { mode: "prefer", changeMinutes: 7, beforeMix: true };
  const base = weekRoutes(site).routes.find((r) => r.id === first.routeId)!;
  const top = site.materials!.find((m) => m.id === base.upperMaterial.id)!;
  const bottom = site.materials!.find((m) => m.id === base.lowerMaterial.id)!;
  const run = () => {
    const result = simulateWeek(site, plan, options);
    expect(result.issues).toEqual([]);
    return result;
  };
  return { site, plan, options, first, next, top, bottom, run };
}

describe("Release against physical film inventory", () => {
  it("avoids a whole mix, film BOM and testing, leaving the tape and cuts intact", () => {
    const { run, next } = example();
    const result = run();
    const [a, b] = result.lots;
    expect(a.tapeRuns![0].returns!.map((r) => r.target)).toEqual([
      "B01-1-T1",
      "B01-1-T1",
    ]);
    expect(b.filmRuns!.map((f) => f.reuse!.reserved)).toEqual([2600, 2600]);
    expect(b.mixCheck!.released).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ materialId: "base", unit: "kg" }),
        expect.objectContaining({ unit: "m", amount: 1000 }),
      ]),
    );
    expect(
      b.items.filter((i) => i.kind === "slit" && i.release !== undefined),
    ).toHaveLength(1);
    expect(
      result.events.filter(
        (e) => e.lotId === b.id && ["M2", "F2"].includes(e.assetId),
      ),
    ).toEqual([]);
    expect(b).toMatchObject({
      status: "complete",
      kg: 0,
      usedKg: 0,
      area: 600,
      units: [],
      mixCheck: {
        at: 2600,
        skipped: true,
        resinKg: 250,
        films: 2,
        paperM: 2000,
      },
    });
    expect(b.batchEnd).toBeUndefined();
    expect(b.labEnd).toBeUndefined();
    expect(b.lastDraw).toBeUndefined();
    expect(b.mixerFree).toBeUndefined();
    expect(b.supply).toBeUndefined();
    expect(b.filling).toBeUndefined();
    expect(b.tapeRuns![0].returns!.map((i) => i.metres)).toEqual([100, 100]);
    expect(run()).toEqual(result);
    next.filmReuse!.beforeMix = false;
    const legacy = run().lots[1];
    expect(legacy.batchEnd).toBeDefined();
    expect(legacy.mixCheck).toBeUndefined();
    expect(legacy.kg).toBe(250);
  });
  it("keeps mixing for one side, then checks again after actual returns", () => {
    const { run, bottom, top } = example();
    top.minRest = 700;
    bottom.minRest = 701;
    const [, b] = run().lots;
    expect(b).toMatchObject({
      usedKg: 31.25,
      kg: 250,
      mixCheck: { skipped: false, replaced: 0, released: [] },
    });
    expect(b.filmRuns![0].reuse!.reserved).toBeGreaterThan(b.batchEnd!);
  });
  it("does not anticipate a future return or undo actual work", () => {
    const { next, run } = example();
    next.release = 2000;
    const [a, b] = run().lots;
    expect(a.tapeRuns![0].returns![0].frozen).toBeGreaterThan(next.release);
    expect(b).toMatchObject({
      status: "complete",
      kg: 250,
      usedKg: 0,
      mixCheck: { at: 2000, skipped: false },
    });
    expect(b.labEnd).toBeDefined();
  });

  it("keeps all rolls free after an incomplete two-pair attempt and never double-books", () => {
    const { plan, next, run } = example();
    plan.orders.push(
      { ...structuredClone(next), id: "C01" },
      { ...structuredClone(next), id: "D01" },
    );
    next.target = 1200;
    const [a, b, c, d] = run().lots;
    expect(b.mixCheck).toMatchObject({ films: 4, skipped: false });
    expect(c.mixCheck).toMatchObject({ films: 2, skipped: true });
    expect(d.mixCheck!.skipped).toBe(false);
    expect(a.tapeRuns![0].returns!.map((r) => r.target)).toEqual([
      "C01-1-T1",
      "C01-1-T1",
    ]);
    expect(c.area).toBe(600);
  });
  it("checks a whole batch of two pairs against four distinct remnants", () => {
    const { first, next, run } = example();
    first.target = 1800;
    next.target = 1200;
    next.release = 4200;
    const [, b] = run().lots;
    expect(b.mixCheck).toMatchObject({
      films: 4,
      replaced: 4,
      skipped: true,
      paperM: 4000,
    });
    expect(new Set(b.filmRuns!.map((f) => f.reuse!.sourceId)).size).toBe(4);
    expect(b.area).toBe(1200);
  });
  it("keeps full stock if remaining exposure cannot cover mounting and use", () => {
    const { run, top } = example();
    top.outtime = 23;
    const [a, b] = run().lots;
    expect(b.mixCheck!.skipped).toBe(false);
    expect(b.filmRuns![0].reuse!.reason).toContain("outtime");
    expect(a.tapeRuns![0].returns![0].status).toBe("frozen");
  });
  it("uses nominal mixer and coating savings together in economic mode", () => {
    const { run, next } = example();
    next.filmReuse!.mode = "economic";
    next.filmReuse!.changeMinutes = 70;
    expect(run().lots[1].mixCheck!.skipped).toBe(true);
    next.filmReuse!.changeMinutes = 350;
    const [a, b] = run().lots;
    expect(b.mixCheck!.skipped).toBe(false);
    expect(a.tapeRuns![0].returns!.every((r) => !r.target)).toBe(true);
  });
  it("retains cross-week source identity and reports avoided gross requirements once", () => {
    const { first, next, site, plan, options } = example();
    next.filmCampaign!.crossBatch = false;
    const result = simulatePeriod(
      site,
      [
        { ...plan, orders: [first] },
        { ...plan, orders: [next] },
      ],
      options,
    );
    expect(result.issues).toEqual([]);
    expect(result.lots[1].filmRuns![0].reuse).toMatchObject({
      sourceId: "W1-A01-1-O1-rest",
      usedM: 600,
    });
    expect(
      summarizeHorizon({ site, plan, options }, result, 2).mixSavings,
    ).toEqual({ checks: 1, batches: 1, resinKg: 250, paperM: 2000 });
  });

  it("keeps a donor lot open while its final film is still reserved for a later tape slot", () => {
    const { run, first, next } = example();
    first.batches = 2;
    first.target = 2700;
    Object.assign(next, {
      batches: 2,
      filmM: 1200,
      tapeM: 650,
      target: 1950,
      due: 10000,
      release: 3550,
      bookings: [{ batch: 1, step: "T2", assetId: "T2", at: 6500 }],
    });
    next.filmRolls!.dailyM = 12000;
    const [, , owner, donor] = run().lots;
    expect([owner.area, donor.area]).toEqual([1300, 650]);
    expect([owner.status, donor.status]).toEqual(["complete", "complete"]);
    expect([owner.mixCheck!.skipped, donor.mixCheck!.skipped]).toEqual([
      true,
      true,
    ]);
    const borrowed = donor.filmRuns!.find((f) => f.id.endsWith("-U2"))!;
    expect(borrowed.reuse!.arrived).toBeGreaterThanOrEqual(6500);
    expect(donor.end!).toBeGreaterThanOrEqual(borrowed.reuse!.finished!);
    expect(borrowed.roll!.tapeId).toBe(owner.id + "-T2");
  });

  it("includes the second mount in the remaining outtime for a split pair", () => {
    const { run, next, top, bottom } = example();
    next.batches = 2;
    next.filmRolls!.dailyM = 5000;
    next.filmReuse!.changeMinutes = 100;
    top.outtime = 1810 / 60;
    bottom.outtime = 1690 / 60;
    const [source, owner, donor] = run().lots;
    expect(source.tapeRuns![0].returns!.map((r) => r.status)).toEqual([
      "frozen",
      "frozen",
    ]);
    expect([owner.mixCheck!.skipped, donor.mixCheck!.skipped]).toEqual([
      false,
      false,
    ]);
    expect(owner.status).toBe("complete");
    expect(owner.area).toBe(600);
  });

  it("waits in the freezer for the other batch to release its fresh side", () => {
    const { run, next, top, bottom } = example();
    next.batches = 2;
    next.filmRolls!.dailyM = 5000;
    bottom.minRest = 701;
    top.outtime = 2300 / 60;
    const [, owner, donor] = run().lots;
    expect([owner.mixCheck!.skipped, donor.mixCheck!.skipped]).toEqual([
      true,
      false,
    ]);
    expect(owner.filmRuns![0].reuse!.picked!).toBeGreaterThanOrEqual(
      donor.labEnd!,
    );
    expect([owner.status, donor.status]).toEqual(["complete", "complete"]);
    expect(owner.area).toBe(600);
  });
  it("does not commit to a known impossible slit window without a cold buffer", () => {
    const { run, next, options } = example();
    options.rollBuffers = false;
    next.bookings = [{ assetId: "S2", step: "T1.1-S", batch: 1, at: 7000 }];
    const [, b] = run().lots;
    expect(b.mixCheck!.skipped).toBe(false);
    expect(b.status).toBe("complete");
  });

  it("returns an uncollected split reservation if the other resin batch is held", () => {
    const { run, next, site, bottom } = example();
    const base = weekRoutes(site).routes.find((r) => r.id === next.routeId)!;
    base.upper.mixRecipe.filling = {
      container: "Crate of moulds",
      minutesPerContainer: 4,
      minutesPerSlot: 2,
    };
    next.batches = 2;
    next.release = 4400;
    next.filmRolls!.dailyM = 5000;
    bottom.minRest = 701;
    next.resinReview = { delayMinutes: 0, hold: true };
    const [source, owner, donor] = run().lots;
    expect(donor.filling!.heldAt).toBeDefined();
    expect(owner.status).toBe("blocked");
    expect(owner.reason).toContain("Partner batch");
    expect(source.tapeRuns![0].returns![0].status).toBe("frozen");
    expect(source.tapeRuns![0].returns![0].target).toBeUndefined();
    expect(owner.filmRuns![0].reuse!.reserved).toBeUndefined();
    expect(owner.filmRuns![0].reuse!.picked).toBeUndefined();
  });
  it("rechecks the remaining outtime against a late cut after committing to a mix", () => {
    const { run, next, options } = example();
    options.rollBuffers = false;
    next.bookings = [{ assetId: "S2", step: "T1.1-S", batch: 1, at: 9200 }];
    const [a, b] = run().lots;
    expect(b.mixCheck!.skipped).toBe(false);
    expect(a.tapeRuns![0].returns!.every((r) => !r.target)).toBe(true);
    expect(b.filmRuns!.every((f) => f.started !== undefined)).toBe(true);
  });
});
