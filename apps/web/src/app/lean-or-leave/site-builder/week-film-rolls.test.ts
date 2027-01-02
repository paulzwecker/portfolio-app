import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { routeForOrder } from "./commitment";
import { projectBom } from "./bom";
import { weekRoutes } from "./week-routes";
import { simulateWeek } from "./week-engine";
import { parseStudy, serializeStudy } from "./week-study";
import { storedRecipe } from "./recipe-scaling";
import { chainStudy } from "./week-resin-chain.fixture";
import { bindDraws } from "./event-draws";
import { speedKey } from "./distribution-keys";
import { isProductionPhase, isRoutineCleaning } from "./model";
import { trayKg } from "./film-rolls";

function setup(dailyM = 12000, filmM = 1000) {
  const study = baselineV7Study();
  const { site, plan } = study;
  const [order] = plan.orders;
  plan.orders = [order];
  order.batches = 1;
  delete order.target;
  delete order.tolerance;
  const route = weekRoutes(site).routes.find((r) =>
    filmM > 2000 ? r.upper.mixer.id === "M3" : r.id === order.routeId,
  )!;
  order.routeId = route.id;
  order.filmRolls = {
    dailyM,
    packMinutes: 5,
    labelMinutes: 2,
    directMinutes: 60,
  };
  order.filmM = filmM;
  // Extend the analysis beyond transfer on purpose. The material default
  // is a single test for the lot. The roll trial must test each roll.
  route.upperMaterial.inspection!.measurement = 150;
  route.lowerMaterial.inspection!.measurement = 120;
  const run = () => {
    const result = simulateWeek(site, plan, study.options);
    expect(result.issues).toEqual([]);
    return result;
  };
  return { study, order, route, run };
}

describe("Individual film rolls from tray crates", () => {
  it.each([
    [12000, 62.5, 120],
    [24000, 31.25, 60],
  ])(
    "models %i m per 24 productive hours without charging a fixed daily quota",
    (dailyM, kg, nominal) => {
      const { study, order, run } = setup(dailyM);
      order.batches = 3;
      const before = structuredClone(study);
      const { lots, events } = run();
      expect(study).toEqual(before);
      const films = lots.flatMap((l) => l.filmRuns!);
      expect(films.length).toBe(dailyM / 1000);
      expect(films.reduce((m, r) => m + r.roll!.lengthM, 0)).toBe(dailyM);
      expect(films.reduce((v, r) => v + r.usedKg, 0)).toBe(750);
      expect(
        lots.every((l) => l.status === "complete" && l.usedKg === 250),
      ).toBe(true);
      expect(lots.flatMap((l) => l.units)).toHaveLength(3);
      expect(films[0].finished! - films[0].started!).toBe(nominal);
      for (const [i, r] of films.entries()) {
        expect(r).toMatchObject({
          usedKg: kg,
          demandKg: kg,
          roll: { lengthM: 1000, crateKg: 250, wound: r.coatedAt },
        });
        expect(r.roll!.wrapped).toBeGreaterThanOrEqual(r.roll!.sampled! + 5);
        expect(r.roll!.labelled).toBeGreaterThanOrEqual(r.roll!.wrapped! + 2);
        expect(r.inputs.find((p) => p.materialId === "core")?.amount).toBe(1);
        expect(r.inputs.find((p) => p.materialId === "wrap")?.amount).toBe(1);
        expect(
          events.filter((e) => e.itemId === r.id && e.label === "Test · F2"),
        ).toHaveLength(1);
        expect(
          events
            .filter((e) => e.itemId === r.id && e.kind === "handling")
            .every((e) => e.crew?.length === 1),
        ).toBe(true);
        if (i)
          expect(r.started!).toBeGreaterThanOrEqual(films[i - 1].finished!);
      }
    },
  );
  it("allows the next winding, sampling and the transfer to overlap but waits for both lab decisions", () => {
    const { run } = setup();
    const {
      lots: [lot],
      events,
    } = run();
    const [first, second] = lot.filmRuns!;
    expect(first.roll).toMatchObject({
      wound: 1840,
      sampled: 1845,
      wrapped: 1850,
      labelled: 1852,
      destination: "tape",
    });
    const [upper, lower] = lot.items;
    expect(upper).toMatchObject({
      at: 1840,
      available: 1912,
      release: 2025,
      area: 1000,
    });
    expect(lower).toMatchObject({ available: 2044, release: 2145 });
    expect(second.started!).toBeLessThan(first.roll!.labelled!);
    expect(second.coatingAt!).toBeLessThan(upper.available!);
    expect(
      events.find((e) => e.itemId === upper.id && e.kind === "move"),
    ).toMatchObject({ start: 1852, end: 1912 });
    const tape = events.find(
      (e) => e.itemId === "A01-1-T1" && e.kind === "work",
    );
    expect(tape?.start).toBe(2145);
    expect(lot.items.find((i) => i.kind === "tape")?.parents).toEqual([
      upper.id,
      lower.id,
    ]);
  });
  it("freezes an untested pair on a long lead and waits for real thaw and arrival after the result", () => {
    const { study, order, run } = setup();
    order.bookings = [{ assetId: "T2", batch: 1, step: "T1", at: 4150 }];
    const {
      lots: [lot],
      events,
    } = run();
    expect(lot.filmRuns![0].roll).toMatchObject({
      destination: "freezer",
      demandAt: 4150,
    });
    const [first] = lot.items;
    expect(first).toMatchObject({
      frozen: 1912,
      exit: 2950,
      available: 4150,
      release: 2025,
    });
    expect(first.expires - lot.expires!).toBe(first.exit! - first.frozen!);
    expect(
      events.find((e) => e.itemId === "A01-1-T1" && e.kind === "work")?.start,
    ).toBe(4150);
    const saved = parseStudy(serializeStudy(study));
    expect(
      simulateWeek(saved.site, saved.plan, saved.options).lots[0].filmRuns,
    ).toEqual(lot.filmRuns);
  });
  it.each([
    [12000, 6],
    [24000, 12],
  ])(
    "counts single 2500 m rolls and partial last crates on M3 at %i m/day",
    (dailyM, n) => {
      const { run } = setup(dailyM, 2500);
      const {
        lots: [lot],
      } = run();
      expect(lot.filmRuns).toHaveLength(n);
      expect(lot.usedKg).toBe(937.5);
      expect(lot.units.map((u) => u.usedKg)).toEqual([
        250,
        250,
        250,
        expect.closeTo(187.5, 8),
      ]);
      expect(lot.filmRuns!.at(-1)!.draws.at(-1)?.leftKg).toBeCloseTo(62.5, 8);
      expect(lot.filmRuns!.every((f) => f.roll?.lengthM === 2500)).toBe(true);
      expect(lot.items.filter((i) => i.kind === "tape")).toHaveLength(
        (n / 2) * 5,
      );
    },
  );
  it("splits a two-roll reference using its own BOM when daily metres are zero", () => {
    const { route, run, study } = setup(0);
    const { film, filmStep, product } = route.upper;
    const original = storedRecipe(film, product.id, filmStep.id)!;
    Object.assign(
      original,
      projectBom(original, { ...original.web!, rolls: 2 }),
    );
    delete study.plan.orders[0].filmM;
    const {
      lots: [lot],
    } = run();
    expect(original.web!.rolls).toBe(2);
    expect(lot.filmRuns).toHaveLength(6);
    expect(
      lot.filmRuns!.every(
        (f) =>
          f.usedKg === 40 &&
          f.inputs.find((i) => i.materialId === "core")?.amount === 1,
      ),
    ).toBe(true);
    expect(lot.units[0].usedKg).toBe(240);
  });
  it("prorates the production time of a fixed two-roll reference and preserves cleaning", () => {
    const { route, order } = setup(0);
    const ref = route.upper.filmRecipe;
    const multi = projectBom(ref, { ...ref.web!, rolls: 2 });
    delete multi.speedMPerMinute;
    route.upper.filmRecipe = multi;
    const { upper } = routeForOrder(route, order)!;
    if (!("filmRecipe" in upper)) throw Error("Expected a film recipe");
    const effective = upper.filmRecipe;
    expect(effective.phases.find(isProductionPhase)?.minutes).toBe(
      multi.phases.find(isProductionPhase)!.minutes / 2,
    );
    expect(effective.phases.find(isRoutineCleaning)).toEqual(
      multi.phases.find(isRoutineCleaning),
    );
  });
  it.each([
    [12000, 120],
    [0, 52],
  ])(
    "uses a speed draw only in recipe mode (daily metres %i)",
    (dailyM, expected) => {
      const { study, run } = setup(dailyM);
      bindDraws(study.site, 1, {
        [speedKey("F2", "h1-a-c", "upper")]: {
          kind: "empirical",
          params: [24],
          origin: "assumption",
        },
      });
      const [first] = run().lots[0].filmRuns!;
      expect(first.finished! - first.started!).toBe(expected);
    },
  );
  it("finishes cleaning even when the roll expires during the cleaning cycle", () => {
    const { study, run, route } = setup();
    study.options.isolateExpiredRolls = true;
    route.upperMaterial.outtime = 1;
    const { film, filmStep, product } = route.upper;
    const original = storedRecipe(film, product.id, filmStep.id)!;
    original.phases.find(isRoutineCleaning)!.minutes = 65;
    const lot = run().lots[0];
    const [first] = lot.filmRuns!;
    expect(first.finished).toBe(first.roll!.wound! + 65);
    expect(lot.items[0].removedAt).toBe(first.roll!.wound! + 60);
    expect(
      lot.filmRuns!.find((r) => r.id.endsWith("-O2"))?.started,
    ).toBeGreaterThanOrEqual(first.finished!);
  });
  it("requires the actual selected output pack, an achievable cycle, sufficient resin and both sample plans", () => {
    const { site, plan, options } = chainStudy();
    plan.orders[0].filmRolls = {
      dailyM: 0,
      packMinutes: 0,
      labelMinutes: 0,
      directMinutes: 0,
    };
    const side = weekRoutes(site).routes[0].upper;
    expect(trayKg(side)).toBeUndefined();
    expect(simulateWeek(site, plan, options).issues.join(" ")).toContain(
      "tray crate",
    );
    const { route, order, study } = setup();
    for (const filmM of [999, 2500, 2501])
      expect(routeForOrder(route, { ...order, filmM })).toBeUndefined();
    expect(
      routeForOrder(route, {
        ...order,
        filmRolls: { ...order.filmRolls!, dailyM: 999999 },
      }),
    ).toBeUndefined();
    expect(
      simulateWeek(study.site, study.plan, {
        ...study.options,
        packaging: "drums",
      }).issues.join(" "),
    ).toContain("tray crate");
    delete route.lower.filmStep.sample;
    expect(
      simulateWeek(study.site, study.plan, study.options).issues.join(" "),
    ).toContain("production samples");
  });
  it("does not feed a held roll even after it has already arrived at tape", () => {
    const { study, order, run, route } = setup();
    const { site } = study;
    order.process = { stage: "film", modelId: "hold", releaseId: "approved" };
    site.workflows = [
      {
        id: "hold",
        name: "Film inspection",
        graph: {
          groups: [],
          blocks: [
            {
              id: "check",
              name: "Measure",
              kind: "activity",
              assetId: "lab",
              minutes: 150,
              people: 1,
            },
            {
              id: "gate",
              name: "Hold?",
              kind: "decision",
              condition: "product",
              value: route.upper.product.id,
            },
            { id: "approved", name: "Approved", kind: "event" },
            { id: "held", name: "Held", kind: "event", hold: true },
          ],
          edges: [
            { from: "check", to: "gate" },
            { from: "gate", to: "approved", when: "no" },
            { from: "gate", to: "held", when: "yes" },
          ],
        },
      },
    ];
    const {
      lots: [lot],
      events,
    } = run();
    expect(lot.filmRuns![0].roll!.heldAt).toBeGreaterThan(
      lot.items[0].available!,
    );
    expect(lot.items[0].release).toBeUndefined();
    expect(lot.items[0].consumed).toBeUndefined();
    expect(lot.area).toBe(0);
    expect(events.some((e) => e.label === "Impregnate")).toBe(false);
  });
  function firstFilmHeld() {
    const fixture = setup();
    const { study, order } = fixture;
    order.process = {
      stage: "film",
      modelId: "hold",
      releaseId: "approved",
      seed: 7,
    };
    study.site.workflows = [
      {
        id: "hold",
        name: "Film inspection",
        graph: {
          groups: [],
          blocks: [
            {
              id: "check",
              name: "Measure",
              kind: "activity",
              assetId: "lab",
              minutes: 150,
              people: 1,
              outcomes: [
                { id: "pass", name: "Pass", probability: 70 },
                { id: "fail", name: "Fail", probability: 30 },
              ],
            },
            { id: "gate", name: "Hold?", kind: "decision" },
            { id: "approved", name: "Approved", kind: "event" },
            { id: "held", name: "Held", kind: "event", hold: true },
          ],
          edges: [
            { from: "check", to: "gate" },
            { from: "gate", to: "approved", when: "pass" },
            { from: "gate", to: "held", when: "fail" },
          ],
        },
      },
    ];
    return fixture;
  }
  it.each([
    {
      hold: "before call-off",
      lead: 150,
      requested: undefined,
      start: 4350,
      arrived: 4875,
    },
    {
      hold: "while awaiting fibre",
      lead: 3000,
      requested: 1500,
      start: 4500,
      arrived: 5025,
    },
  ])(
    "keeps the creeler free for the next pair after a hold $hold",
    ({ lead, requested, start, arrived }) => {
      const { study, order, route, run } = firstFilmHeld();
      order.filmCampaign = {
        mode: "alternate",
        setSize: 2,
        minLeadMinutes: 45,
        crossBatch: false,
        rollChangeMinutes: 3,
      };
      order.bookings = ["T1", "T2"].map((step) => ({
        assetId: route.tape.id,
        batch: 1,
        step,
        at: 4500,
      }));
      const fibre = study.site.materials!.find((m) => m.id === "c")!;
      fibre.spoolLengthM = 1000;
      if (requested !== undefined) fibre.deliveryLeadDays = 0;
      Object.assign(study.site.support!.creel, { slots: 1, delay: 420, lead });
      const { lots, support } = run();
      const [held, next] = lots[0].tapeSupply!;
      expect(held.hold?.at).toBe(1990);
      expect(held.requested).toBe(requested);
      expect(held.fibreAt).toBeUndefined();
      expect(support!.creelJobs).toMatchObject([
        { slots: [next.id], start, queueMinutes: 0, arrived },
      ]);
      expect(next.working).toBe(arrived);
    },
  );
  it("isolates an adverse result from the next film pair", () => {
    const { run } = firstFilmHeld();
    const {
      lots: [lot],
    } = run();
    const [first, partner] = lot.items;
    expect(lot.filmRuns!.map((f) => f.roll!.heldAt)).toEqual([
      1990,
      undefined,
      undefined,
      undefined,
    ]);
    expect(first.available).toBeLessThan(1990);
    expect(first.release).toBeUndefined();
    expect(partner.release).toBeDefined();
    expect(lot.tapeSupply![0]).toMatchObject({
      hold: { side: "upper", id: first.id, at: 1990 },
      bottom: {
        id: partner.id,
        at: Math.max(partner.release!, partner.available!),
      },
    });
    expect(lot.tapeSupply![0].working).toBeUndefined();
    expect([first.consumed, partner.consumed]).toEqual([undefined, undefined]);
    const tape = lot.items.filter((i) => i.kind === "tape");
    expect(tape.map((i) => i.id)).toEqual(["A01-1-T2.1", "A01-1-T2.2"]);
    expect(tape.every((i) => i.parents.join(",") === "A01-1-O2,A01-1-U2")).toBe(
      true,
    );
  });
});
