import { WeekCalendar } from "./week-calendar";
import { FilmStock, type FrozenFilm } from "./film-reuse";
import { routeForOrder } from "./commitment";
import { storedRecipe } from "./recipe-scaling";
import { describe, expect, it } from "vitest";
import { filmReuseStudy } from "./week-reuse.fixture";
import { simulateWeek, simulatePeriod } from "./week-engine";
import { weekRoutes } from "./week-routes";
import type { WeekRoute } from "./week-model";

function example() {
  const { site, plan, options } = filmReuseStudy();
  const [first, next] = plan.orders;
  next.filmReuse = { mode: "prefer", changeMinutes: 7 };
  const base = weekRoutes(site).routes.find((r) => r.id === first.routeId)!;
  const top = site.materials!.find((m) => m.id === base.upperMaterial.id)!;
  const bottom = site.materials!.find((m) => m.id === base.lowerMaterial.id)!;
  const run = () => {
    const result = simulateWeek(site, plan, options);
    expect(result.issues).toEqual([]);
    return result;
  };
  return { site, plan, options, first, next, top, bottom, base, run };
}

describe("Film returns in the production calendar", () => {
  function withScrap() {
    const data = example();
    const { base, first } = data;
    const recipe = storedRecipe(
      base.tape,
      base.upper.product.id,
      base.tapeStep.id,
    )!;
    recipe.startupScrapM = 20;
    recipe.changeoverScrapM = 30;
    first.filmM = 1650;
    return data;
  }
  it("keeps the input on the tape line through the tail and applies each material minimum to the true remainder", () => {
    const { top, bottom, run } = withScrap();
    top.minRest = 50;
    bottom.minRest = 51;
    const [a, b] = run().lots;
    const t = b.tapeRuns![0];
    expect(a.tapeRuns![0].returns!.map((r) => r.metres)).toEqual([700, 700]);
    expect(t).toMatchObject({
      startupScrapM: 20,
      changeoverScrapM: 30,
      upperStockM: 700,
      upperUsedM: 650,
      lowerUsedM: 650,
      fibreUsedM: 650,
      returns: [
        { metres: 50, status: "frozen" },
        { metres: 50, status: "scrap" },
      ],
    });
    const done = t.draws.at(-1)!.end;
    expect(t.wound[0]).toBeLessThan(done);
    for (const film of b.filmRuns!) {
      expect(film.reuse!).toMatchObject({
        replacesFilm: true,
        usedM: 650,
        finished: done,
      });
      expect(b.items.find((i) => i.id === film.id)?.consumed).toBe(done);
    }
    expect(b.area).toBe(600);
  });
  it("charges startup to returned film and the tail to fresh film after a single change per side", () => {
    const { next, run } = withScrap();
    Object.assign(next, { filmM: 1150, tapeM: 500, target: 1000 });
    const b = run().lots[1];
    const tape = b.tapeRuns![0];
    for (const film of b.filmRuns!) {
      expect(film.reuse!).toMatchObject({
        rolls: 1,
        replacesFilm: false,
        usedM: 520,
        finished: tape.wound[0],
      });
      expect(b.items.find((i) => i.id === film.id)?.consumed).toBe(
        tape.draws.at(-1)!.end,
      );
    }
    expect(tape.upperUsedM).toBeCloseTo(1050);
    expect(tape.returns!.map((r) => Math.round(r.metres))).toEqual([
      180, 180, 620, 620,
    ]);
    expect(b.area).toBe(1000);
  });
  it("does not reserve a short film that only covers the good roll", () => {
    const { first, run } = withScrap();
    first.filmM = 1599;
    const [a, b] = run().lots;
    for (const rest of a.tapeRuns![0].returns!) {
      expect(rest.metres).toBeCloseTo(649);
      expect(rest.status).toBe("frozen");
    }
    for (const film of b.filmRuns!) {
      expect(film.reuse?.reason).toContain("Too short");
      expect(film.reuse?.reserved).toBeUndefined();
    }
  });
  it("uses each released roll once, preserves cold time and draws only fresh resin", () => {
    const { site, plan, options, run, top, bottom, next } = example();
    const before = structuredClone({ site, plan, options });
    const result = run();
    expect(run()).toEqual(result);
    expect({ site, plan, options }).toEqual(before);
    const [a, b] = result.lots;
    expect(b).toMatchObject({ status: "complete", usedKg: 0, area: 600 });
    const t = b.tapeRuns![0];
    expect(t).toMatchObject({
      upperStockM: 700,
      lowerStockM: 700,
      upperUsedM: 600,
      lowerUsedM: 600,
      fibreUsedM: 600,
      remnantMinutes: 14,
      changes: 0,
    });
    for (const [i, m] of [top, bottom].entries()) {
      const f = b.filmRuns![i],
        use = f.reuse!;
      const prev = a.tapeRuns![0].returns![i];
      const row = b.items.find((j) => j.id === f.id)!;
      expect(prev).toMatchObject({ metres: 700, status: "used", target: t.id });
      expect(use).toMatchObject({
        metres: 700,
        sourceId: prev.id,
        sourceLot: a.id,
        usedM: 600,
        replacesFilm: true,
        finished: t.wound[0],
      });
      expect(use.picked).toBeGreaterThan(a.end!);
      expect(use.arrived! - use.picked!).toBeGreaterThanOrEqual(18 * 60);
      expect(row.parents).toEqual([prev.id]);
      expect(row.expires).toBe(a.items[i].expires + use.picked! - prev.frozen!);
      expect(row.release).toBe(a.items[i].release);
      expect(row.consumed).toBe(t.wound[0]);
      expect(f.started).toBeUndefined();
      expect(f.roll?.sampled).toBeUndefined();
      expect(f.inputs).toEqual([]);
      expect(
        result.remainders!.find((r) => r.materialId === m.id),
      ).toMatchObject({ kept: 100, scrap: 0 });
      expect(
        result.events.find((e) => e.itemId === prev.id && e.kind === "storage")
          ?.end,
      ).toBe(use.picked);
    }
    expect(
      result.events
        .filter((e) => e.label.includes("Remnant change"))
        .reduce((v, e) => v + e.end - e.start, 0),
    ).toBe(14);
    delete next.filmReuse;
    const fresh = run();
    expect(fresh.lots[1].usedKg).toBe(62.5);
    expect(fresh.lots[1].tapeRuns![0].started).toBeLessThan(t.started!);
    expect(fresh.lots[0].tapeRuns![0].returns!.map((r) => r.status)).toEqual([
      "frozen",
      "frozen",
    ]);
  });
  it("respects exact minimum, one metre short and the repeat return independently", () => {
    const { top, bottom, run } = example();
    top.minRest = 700;
    bottom.minRest = 701;
    const {
      lots: [a, b],
      remainders,
    } = run();
    expect(a.tapeRuns![0].returns!.map((r) => r.status)).toEqual([
      "used",
      "scrap",
    ]);
    expect(b.tapeRuns![0]).toMatchObject({
      remnantMinutes: 7,
      upperStockM: 700,
      lowerStockM: 1000,
    });
    expect(b.usedKg).toBe(31.25);
    expect(b.filmRuns![1].roll!.sampled).toBeDefined();
    expect(remainders!.find((m) => m.materialId === top.id)).toMatchObject({
      kept: 0,
      scrap: 100,
    });
    expect(remainders!.find((m) => m.materialId === bottom.id)).toMatchObject({
      kept: 0,
      scrap: 1100,
    });
  });
  it("converts the material editor limit in kg with the nominal roll mass", () => {
    const { top, bottom, run } = example();
    for (const m of [top, bottom])
      Object.assign(m, {
        massKg: 100,
        minRestUnit: "kg",
        minRest: m === top ? 70 : 70.1,
      });
    expect(run().lots[0].tapeRuns![0].returns!.map((r) => r.status)).toEqual([
      "used",
      "scrap",
    ]);
  });
  it("changes between complete master rolls and separates returned metres from fresh input", () => {
    const { next, run, top } = example();
    Object.assign(next, { tapeM: 500, target: 1000 });
    const result = run();
    const b = result.lots[1],
      t = b.tapeRuns![0];
    expect(t).toMatchObject({
      rolls: 2,
      changes: 1,
      changeMinutes: 5,
      remnantMinutes: 14,
      upperStockM: 1700,
      upperUsedM: 1000,
    });
    expect(
      b.items.filter((i) => i.kind === "tape").map((i) => i.parents),
    ).toEqual([
      ["B01-1-O1-R", "B01-1-U1-R"],
      ["B01-1-O1", "B01-1-U1"],
    ]);
    for (const run of b.filmRuns!) {
      expect(run.reuse).toMatchObject({
        usedM: 500,
        rolls: 1,
        replacesFilm: false,
        finished: t.wound[0],
      });
      expect(run.started).toBeDefined();
      expect(b.items.find((i) => i.id === run.id)?.consumed).toBe(t.wound[1]);
    }
    expect(t.returns!.map((r) => r.metres)).toEqual([200, 200, 500, 500]);
    expect(
      result.remainders!.find((m) => m.materialId === top.id),
    ).toMatchObject({ kept: 700, scrap: 0 });
    const changes = result.events.filter((e) =>
      e.label.includes("Remnant change"),
    );
    expect(changes[0].start).toBeGreaterThanOrEqual(t.wound[0]);
    expect(changes.at(-1)!.end).toBeLessThan(t.wound[1]);
  });
  it("waits for the last returned input even with a direct fresh roll", () => {
    const { next, run, options } = example();
    Object.assign(next, { tapeM: 500, target: 1000 });
    next.filmRolls!.directMinutes = 2000;
    for (const dynamicLogistics of [false, true]) {
      options.dynamicLogistics = dynamicLogistics;
      const b = run().lots[1];
      expect(b.status).toBe("complete");
      const tape = b.tapeRuns![0];
      const last = Math.max(...b.filmRuns!.map((f) => f.reuse!.arrived!));
      expect(tape.readyAt).toBe(last);
      expect(tape.started).toBeGreaterThanOrEqual(last);
      expect(b.items.find((i) => i.id === "B01-1-O1")!.available).toBeLessThan(
        last,
      );
    }
  });
  it("keeps a short but usable roll for another order, without splicing or double allocation", () => {
    const { plan, next, run } = example();
    const third = { ...next, id: "C01", release: 4700, target: 1200 };
    Object.assign(next, { tapeM: 800, target: 800 });
    plan.orders.push(third);
    const [a, b, c] = run().lots;
    expect(b.filmRuns![0].reuse).toMatchObject({
      reason: "Too short for one complete tape roll",
      rolls: 0,
    });
    expect(
      c.filmRuns!.filter((f) => f.reuse?.reserved !== undefined),
    ).toHaveLength(2);
    expect(a.tapeRuns![0].returns!.map((r) => r.target)).toEqual([
      "C01-1-T1",
      "C01-1-T1",
    ]);
    expect(c.status).toBe("complete");
  });
  it("can require one batch for the whole pair, including full reuse", () => {
    const { next, bottom, run } = example();
    next.filmCampaign!.crossBatch = false;
    expect(run().lots[1].usedKg).toBe(0);
    bottom.minRest = 701;
    const [a, b] = run().lots;
    expect(a.tapeRuns![0].returns![0].status).toBe("frozen");
    expect(b.usedKg).toBe(62.5);
    expect(b.filmRuns![0].reuse?.reason).toContain("same resin batch");
  });
  it("prices cold retrieval and staffed changes against a known tape booking", () => {
    const { next, run } = example();
    next.filmReuse!.mode = "economic";
    expect(run().lots[1].usedKg).toBe(62.5);
    next.bookings = [{ batch: 1, step: "T1", assetId: "T2", at: 6500 }];
    const [a, b] = run().lots;
    expect(b.usedKg).toBe(0);
    expect(b.tapeRuns![0].started).toBeGreaterThanOrEqual(6500);
    const use = b.filmRuns![0].reuse!;
    expect(use.picked).toBeGreaterThan(use.reserved!);
    expect(a.tapeRuns![0].returns![0].target).toBe("B01-1-T1");
    next.filmReuse!.changeMinutes = 300;
    expect(run().lots[1].usedKg).toBe(62.5);
  });
  it("leaves a frozen film with insufficient exposure budget undisturbed", () => {
    const { top, run } = example();
    top.outtime = 23;
    const [a, b] = run().lots;
    expect(a.tapeRuns![0].returns![0].status).toBe("frozen");
    expect(b.filmRuns![0].reuse?.reason).toContain("outtime");
    expect(b.filmRuns![1].reuse!.usedM).toBe(600);
  });
  it("reserves only after freezer receipt and never looks ahead to a later return", () => {
    const { first, next, run } = example();
    first.bookings = [{ batch: 1, step: "T1", assetId: "T2", at: 2750 }];
    next.release = 0;
    const [, b] = run().lots;
    expect(b.filmRuns![0].reuse).toBeUndefined();
    expect(b.usedKg).toBe(62.5);
  });
  it("shares one stock across weeks, isolated from other simulations", () => {
    const { first, next, site, plan, options, run } = example();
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
    plan.orders = [next];
    expect(run().lots[0].usedKg).toBe(62.5);
  });
});

describe("Selection from released stock", () => {
  function inventory() {
    const { site, plan, options, next, run } = example();
    const result = run();
    const cal = new WeekCalendar(site, options, result, 1);
    const route = routeForOrder(
      weekRoutes(site).routes.find((r) => r.id === next.routeId)!,
      next,
    ) as WeekRoute;
    const pool = new FilmStock();
    const put = (
      id: string,
      life: number,
      side: "upper" | "lower" = "upper",
      batch = id,
    ) => {
      const stock: FrozenFilm = {
        route: structuredClone(route),
        source: result.lots[0],
        job: result.lots[0],
        batch,
        filmId: id,
        part: {
          id: id + "-rest",
          side,
          metres: 700,
          status: "frozen",
          frozen: 0,
        },
        row: {
          id: id + "-rest",
          at: 0,
          frozen: 0,
          expires: life,
          release: 0,
          parents: [id],
          area: 700,
          assetId: route.tape.id,
          kind: side,
        },
      };
      pool.put(stock);
      return stock;
    };
    return {
      next,
      plan,
      put,
      select: (id = "B01-1-T1") => pool.plan(cal, next, route, id),
    };
  }
  it("ranks pairs by the first expiring side, including lower films", () => {
    const { next, put, select } = inventory();
    next.filmCampaign!.crossBatch = false;
    put("A1", 2700);
    put("A1-b", 2800, "lower", "A1");
    put("A2", 3000);
    put("A2-b", 2200, "lower", "A2");
    const { upper, lower } = select();
    expect([upper?.stock.batch, lower?.stock.batch]).toEqual(["A2", "A2"]);
  });
  it("does not commit to a pair that expires during the second mounting", () => {
    const { next, top, bottom, run } = example();
    top.outtime = 1750 / 60;
    bottom.outtime = 1630 / 60;
    next.filmReuse!.changeMinutes = 100;
    const [a, b] = run().lots;
    expect(b.status).toBe("complete");
    expect(a.tapeRuns![0].returns!.every((r) => r.status === "frozen")).toBe(
      true,
    );
    expect(b.tapeRuns![0].remnantMinutes).toBeUndefined();
    next.filmCampaign!.crossBatch = false;
    expect(run().lots[1].usedKg).toBe(62.5);
  });
  it("considers the cold arrival of a remnant when routing the fresh opposite film", () => {
    const { top, run } = example();
    top.minRest = 701;
    top.thaw = 0;
    top.outtime = 750 / 60;
    const b = run().lots[1];
    expect(b.filmRuns![0].roll?.destination).toBe("freezer");
    expect(b.filmRuns![1].reuse?.usedM).toBe(600);
    expect(b.status).toBe("complete");
  });
  it("holds the faster film cold while its slower partner thaws", () => {
    const { top, run } = example();
    top.thaw = 0;
    top.outtime = 1100 / 60;
    const b = run().lots[1];
    const [upper, lower] = b.filmRuns!.map((f) => f.reuse!);
    expect(upper.picked! - lower.picked!).toBe(18 * 60);
    expect(upper.arrived).toBe(lower.arrived);
    expect(b.status).toBe("complete");
  });
  it("uses the shortest viable remaining exposure, keeping the other stock free", () => {
    const { put, select } = inventory();
    const later = put("A1", 4200);
    const soon = put("A2", 2500);
    const short = put("A3", 100);
    expect(select().upper?.stock).toBe(soon);
    expect(soon.part.status).toBe("reserved");
    expect(later.part.status).toBe("frozen");
    expect(select("C01-1-T1").upper?.stock).toBe(later);
    expect(short.part.status).toBe("frozen");
  });
  it("rejects unavailable, held, used or incompatible stock even if it would expire first", () => {
    const { put, select } = inventory();
    delete put("QC", 2100).row.release;
    put("QC2", 2110).row.release = 50;
    put("scrap", 2120).part.status = "scrap";
    put("expired", 2130).row.removedAt = 0;
    put("other", 2140).route.resin = "another system";
    put("grade", 2150).route.upperMaterial.id = "other grade";
    put("width", 2160).route.upper.filmRecipe.web!.widthM = 3;
    put("used", 2170).row.consumed = 0;
    put("store", 2180).route.upper.freezer.id = "other freezer";
    const eligible = put("OK", 2350);
    expect(select().upper?.stock).toBe(eligible);
    expect(select().upper).toBeUndefined();
  });
  it("matches the original batch after intermediate orders when swapping is disabled", () => {
    const { next, put, select } = inventory();
    next.filmCampaign!.crossBatch = false;
    const first = put("A1", 3000);
    const second = put("A2", 4000);
    const lower = put("A3", 3000, "lower", "A2");
    const { upper } = select();
    expect(upper?.stock).toBe(second);
    expect(lower.part.status).toBe("reserved");
    expect(first.part.status).toBe("frozen");
  });
});
