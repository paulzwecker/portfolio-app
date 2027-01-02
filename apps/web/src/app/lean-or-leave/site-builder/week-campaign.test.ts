import { FilmPool, type ReleasedFilm } from "./film-pairing";
import { storedRecipe } from "./recipe-scaling";
import { defaultSupport } from "./support";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { weekRoutes } from "./week-routes";
import { simulateWeek } from "./week-engine";
import { routeForOrder, plannedQuantity } from "./commitment";
import { bookingSteps } from "./week-bookings";
import type { FilmCampaign } from "./week-model";

function setup(
  mode: FilmCampaign["mode"] = "alternate",
  dailyM = 24000,
  filmM = 1000,
  batches = 1,
) {
  const study = baselineV7Study();
  const { site, plan } = study;
  const [order] = plan.orders;
  plan.orders = [order];
  order.batches = batches;
  delete order.target;
  delete order.tolerance;
  const base = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
  order.filmRolls = {
    dailyM,
    packMinutes: 5,
    labelMinutes: 2,
    directMinutes: 60,
  };
  order.filmCampaign = {
    mode,
    setSize: 4,
    minLeadMinutes: 45,
    crossBatch: batches > 1,
    rollChangeMinutes: 5,
  };
  order.filmM = filmM;
  const run = () => {
    const result = simulateWeek(site, plan, study.options);
    expect(result.issues).toEqual([]);
    return result;
  };
  return { study, order, base, run };
}

function trial(mode: FilmCampaign["mode"], at = 2100, paper = 6000) {
  const { study, order, run } = setup(mode);
  order.filmRolls!.directMinutes = 360;
  for (const m of study.site.materials ?? [])
    if (m.id.startsWith("paper")) m.quantity = paper;
  if (at)
    order.bookings = Array.from({ length: 4 }, (_, i) => ({
      assetId: "T2",
      batch: 1,
      step: "T" + (i + 1),
      at: at + i * 80,
    }));
  return { study, order, run };
}

describe("Film dispatch and individual tape rolls", () => {
  it.each([
    ["alternate", "OUOUOUOU", 7, 1924, 2100],
    ["fixed", "OOOOUUUU", 1, 2104, 2104],
    ["adaptive", "OOOUUUOU", 3, 2044, 2100],
  ] as const)(
    "compares %s with the same paper, resin, bookings and creel capacity",
    (mode, sequence, changes, ready, start) => {
      const { study, run } = trial(mode);
      const before = structuredClone(study);
      const result = run();
      const [lot] = result.lots;
      const runs = [...lot.filmRuns!].sort((a, b) => a.started! - b.started!);
      expect(study).toEqual(before);
      expect(run()).toEqual(result);
      expect(lot).toMatchObject({
        status: "complete",
        usedKg: 250,
        area: 4000,
      });
      expect(runs.map((r) => (r.stage === "upper" ? "O" : "U")).join("")).toBe(
        sequence,
      );
      expect(result.paperChanges).toBe(changes);
      expect(runs.filter((r) => r.roll!.campaign!.paperSwitch)).toHaveLength(
        changes,
      );
      expect(lot.tapeRuns![0]).toMatchObject({
        readyAt: ready,
        started: start,
        changes: 1,
        changeMinutes: 5,
      });
      for (const t of lot.tapeRuns!) {
        expect(t.started).toBeGreaterThanOrEqual(
          Math.max(t.creelAt, t.readyAt),
        );
        expect(t.wound).toHaveLength(2);
        expect(t.wound[1]).toBeLessThan(t.finished!);
        for (const [i, at] of t.wound.entries()) {
          const mother = lot.items.find(
            (row) => row.id === t.id + "." + (i + 1),
          )!;
          expect(mother).toMatchObject({ at, parents: t.parents });
          expect(mother.release).toBeGreaterThanOrEqual(at);
        }
        expect(
          t.parents.map((id) => lot.items.find((i) => i.id === id)!.consumed),
        ).toEqual([t.wound[1], t.wound[1]]);
        expect(t).toMatchObject({
          upperUsedM: 1000,
          lowerUsedM: 1000,
          fibreUsedM: 1000,
        });
      }
    },
  );

  it("uses a single pair with no lead, a full set with ample lead and rechecks after an outage", () => {
    const tight = trial("adaptive", 0);
    const early = trial("adaptive", 4100);
    const delayed = trial("adaptive");
    const first = (run: ReturnType<typeof trial>["run"]) =>
      run().lots[0].filmRuns![0].roll!.campaign!;
    expect(first(tight.run).size).toBe(1);
    expect(first(early.run).size).toBe(4);
    Object.assign(delayed.study.options, {
      outageAsset: "F2",
      outageStart: 1750,
      outageMinutes: 180,
    });
    const ordered = delayed
      .run()
      .lots[0].filmRuns!.sort((a, b) => a.started! - b.started!);
    expect(ordered[0].roll!.campaign!.size).toBe(3);
    expect(ordered[1].stage).toBe("lower");
    expect(ordered[1].roll!.campaign!.size).toBe(1);
  });

  it("distinguishes changing grades from exhausting the installed backing roll", () => {
    const { run } = trial("fixed", 2100, 1000);
    const { lots, paperChanges } = run();
    expect(paperChanges).toBe(7);
    expect(
      lots[0].filmRuns!.filter((f) => f.roll!.campaign!.paperSwitch),
    ).toHaveLength(1);
  });

  it("books two long films against two individual 250 kg batches and makes one tape order", () => {
    const { base, order, run } = setup("fixed", 12000, 2500, 2);
    const route = routeForOrder(base, order)!;
    expect(plannedQuantity(route, order)).toBe(2500);
    expect(bookingSteps(order, route, 2).map((s) => s.step)).toEqual([
      "mix",
      "U1",
    ]);
    expect(bookingSteps(order, route, 1).map((s) => s.step)).toEqual([
      "mix",
      "O1",
      "T1",
      ...Array.from({ length: 5 }, (_, i) => "T1." + (i + 1) + "-S"),
    ]);
    const { lots, plannedArea, area } = run();
    expect(area).toBe(2500);
    expect(lots.reduce((v, l) => v + l.usedKg, 0)).toBe(312.5);
    expect(plannedArea).toBe(area);
    expect(lots.map((l) => l.status)).toEqual(["complete", "complete"]);
    const [t] = lots[0].tapeRuns!;
    expect(t.parents).toEqual(["A01-1-O1", "A01-2-U1"]);
    expect(t.wound).toHaveLength(5);
    expect(t.changeMinutes).toBe(20);
    expect(lots[1].tapeRuns).toBeUndefined();
    expect(
      lots[0].items.find((i) => i.kind === "tape")?.expires,
    ).toBeLessThanOrEqual(Math.min(...lots.map((l) => l.items[0].expires)));
    expect(routeForOrder(base, { ...order, batches: 1 })).toBeUndefined();
    expect(
      routeForOrder(base, {
        ...order,
        filmCampaign: { ...order.filmCampaign!, crossBatch: false },
      }),
    ).toBeUndefined();
  });

  it("pauses all three material draws during a real technical stop and hands off tape before the next roll ends", () => {
    const { run, study } = trial("alternate");
    const before = run().lots[0].tapeRuns![0];
    const stop = before.draws[0].start + 12;
    Object.assign(study.options, {
      outageAsset: "T2",
      outageStart: stop,
      outageMinutes: 31,
    });
    const lot = run().lots[0];
    const [t] = lot.tapeRuns!;
    expect(t.wound[0]).toBe(before.wound[0] + 31);
    expect(t.fibreKg).toBeGreaterThan(0);
    expect(t.fibreUsedKg).toBe(t.fibreKg);
    expect(t.draws.reduce((sum, d) => sum + d.fibreKg!, 0)).toBeCloseTo(
      t.fibreKg!,
      8,
    );
    expect(t.draws[0].end).toBe(stop);
    expect(t.draws[1].start).toBe(stop + 31);
    expect(t.draws.some((d) => d.start < stop + 31 && d.end > stop)).toBe(
      false,
    );
    for (const k of ["metres", "upperM", "lowerM", "fibreM"] as const)
      expect(t.draws.reduce((sum, d) => sum + d[k], 0)).toBeCloseTo(1000, 8);
    expect(lot.items.find((i) => i.id === t.id + ".1")!.at).toBe(t.wound[0]);
    expect(t.wound[0]).toBeLessThan(t.draws.at(-1)!.start);
  });

  it("returns each usable remnant to a physical freezer slot and scraps undersized stock", () => {
    const { base, run } = setup("alternate", 24000, 1200);
    base.upperMaterial.minRest = 201;
    base.lowerMaterial.minRest = 200;
    const { lots, events, remainders } = run();
    const rolls = lots[0].tapeRuns!;
    expect(rolls).toHaveLength(3);
    for (const t of rolls) {
      const [top, bottom] = t.returns!;
      expect(top).toMatchObject({ status: "scrap", metres: 200 });
      expect(bottom).toMatchObject({ status: "frozen", metres: 200 });
      expect(bottom.frozen).toBeGreaterThan(t.wound[1]);
      expect(
        events.some((e) => e.itemId === bottom.id && e.kind === "move"),
      ).toBe(true);
      expect(
        events.some((e) => e.itemId === bottom.id && e.kind === "storage"),
      ).toBe(true);
      expect(events.some((e) => e.itemId === top.id)).toBe(false);
    }
    expect(
      remainders?.find((m) => m.materialId === base.upperMaterial.id)?.scrap,
    ).toBe(600);
    expect(
      remainders?.find((m) => m.materialId === base.lowerMaterial.id)?.kept,
    ).toBe(600);
  });

  it("waits for the reserved creel even with both films on time", () => {
    const { study, run } = trial("alternate", 0);
    const support = (study.site.support ??= defaultSupport());
    support.enabled = true;
    Object.assign(support.creel, { enabled: true, lead: 0, minutes: 480 });
    const { lots, support: services } = run();
    const [first] = lots[0].tapeRuns!;
    expect(services?.creelLoads).toBeGreaterThan(0);
    expect(first.creelAt).toBeGreaterThan(first.readyAt);
    expect(first.started).toBeGreaterThanOrEqual(first.creelAt);
  });
  it("keeps an approved route visible if each film but not the complete pair fits its source lot", () => {
    const { base, study, order } = setup("alternate", 0, 1000, 2);
    for (const side of [base.upper, base.lower]) {
      const recipe = storedRecipe(
        side.film,
        side.product.id,
        side.filmStep.id,
      )!;
      recipe.inputs.find((i) => i.materialId === side.material.id)!.amount =
        150;
    }
    const route = weekRoutes(study.site).routes.find(
      (r) => r.id === order.routeId,
    )!;
    expect(route).toBeDefined();
    expect(
      routeForOrder(route, {
        ...order,
        filmRolls: undefined,
        filmCampaign: undefined,
        filmM: undefined,
      }),
    ).toBeUndefined();
    const selected = routeForOrder(route, order)!;
    expect(plannedQuantity(selected, order)).toBe(1000);
  });
  it("rejects foreign resin, a different paper specification, missing lab release, a different destination or an opt-out before claiming stock", () => {
    const { base, run } = setup("alternate", 12000, 1000, 2);
    const { lots } = run();
    const pool = new FilmPool();
    let matches = 0;
    function input(batch: number, stage: "upper" | "lower"): ReleasedFilm {
      const lot = lots[batch];
      lot.status = "open";
      const film = lot.filmRuns!.find((f) => f.stage === stage)!;
      delete film.roll!.tapeId;
      const row = lot.items.find((i) => i.id === film.id)!;
      delete row.consumed;
      return {
        lot,
        run: film,
        row,
        slot: lot.id + "-T1",
        route: base,
        allowExchange: true,
        consumed: () => {},
        lost: () => {},
        accept: () => {
          matches++;
        },
      };
    }
    const a = input(0, "upper"),
      b = input(1, "lower");
    pool.offer(a);
    pool.offer({ ...b, route: { ...base, resin: "foreign" } });
    pool.offer({
      ...b,
      route: { ...base, lowerMaterial: { ...base.lowerMaterial, id: "other" } },
    });
    pool.offer({ ...b, route: { ...base, tape: { ...base.tape, id: "T9" } } });
    pool.offer({ ...b, row: { ...b.row, release: undefined } });
    pool.offer({ ...b, allowExchange: false });
    expect(matches).toBe(0);
    pool.offer(b);
    pool.offer(b);
    expect(matches).toBe(1);
  });
});
