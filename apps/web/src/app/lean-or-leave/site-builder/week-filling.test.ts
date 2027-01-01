import { forecastOperations } from "./week-capacity";
import { baselineV7Study } from "./baseline-v7";
import { nominalDuration } from "./nominal-mixer";
import { trialTimings } from "./process-week";
import { parseStudy, serializeStudy } from "./week-study";
import { WeekTrace } from "./week-trace";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { campusSite } from "./campus";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { weekRoutes } from "./week-routes";
import { WEEK } from "./week-model";
import { parseProject } from "./storage";
import { saveMaterial } from "./materials";
import { fillingIssue, fillingPlan } from "./resin-filling";

function example() {
  const site = campusSite();
  const sale = weekRoutes(site).sales[0];
  const { mixRecipe: recipe, material, mixer, outbound } = sale.upper;
  recipe.filling = { minutesPerContainer: 4, minutesPerSlot: 2 };
  const options = {
    ...standardWeek(),
    production24: true,
    logistics24: true,
    lab24: true,
  };
  const order = {
    id: "H4",
    routeId: sale.id,
    batches: 1,
    release: 0,
    due: WEEK,
    priority: 1,
  };
  const plan = { orders: [order], campaign: 1 };
  const run = () => simulateWeek(site, plan, options);
  return { site, recipe, material, mixer, outbound, options, order, plan, run };
}

describe("Filling from the resin master", () => {
  it.each([
    ["Drum", 8, 1046, 1110, 1155],
    ["Drum", 1, 1446, 1530, 1575],
    ["Crate of moulds", 8, 1004, 1004, 1049],
    ["Crate of moulds", 1, 1172, 1256, 1301],
  ] as const)(
    "benchmarks %s with %i free slots and one warehouse vehicle",
    (pack, slots, filledAt, lastPickup, freeAt) => {
      const { recipe, outbound, order, run } = example();
      order.batches = 2;
      recipe.filling!.container = pack;
      outbound.place!.occupied = outbound.capacity - slots;
      const [first, second] = run().lots;
      expect(first).toMatchObject({
        batchEnd: 975,
        filling: { filledAt, lastPickup },
        mixerFree: freeAt,
        usedKg: 1000,
      });
      expect(second.start).toBe(freeAt);
    },
  );
  it("does not deadlock two mixers behind one shared pickup slot and one batch of freezer capacity", () => {
    const site = campusSite();
    const product = site.products.find((p) => p.id === "h1-a-c")!;
    const shared = site.assets.find((a) => a.id === "AB1")!;
    delete shared.place!.machineId;
    shared.capacity = 1;
    const link = product.flows!.find(
      (f) =>
        f.kind === "material" &&
        "assetId" in f.from &&
        f.from.assetId === "M2" &&
        "assetId" in f.to &&
        f.to.assetId === "AB2",
    )!;
    link.to = { assetId: shared.id };
    const routes = weekRoutes(site).routes.filter(
      (r) => r.upper.product.id === product.id && r.upper.film.id === "F1",
    );
    const orders = ["M1", "M2"].map((id, i) => {
      const route = routes.find((r) => r.upper.mixer.id === id)!;
      expect(route.upper.outbound.id).toBe(shared.id);
      route.upper.mixRecipe.filling = {
        container: "Drum",
        minutesPerContainer: 6,
        minutesPerSlot: 2,
      };
      return {
        id,
        routeId: route.id,
        batches: 1,
        release: 0,
        due: WEEK,
        priority: i + 1,
      };
    });
    const run = simulateWeek(
      site,
      { orders, campaign: 1 },
      {
        ...standardWeek(),
        freezerSlots: 2,
        crewBonus: 4,
        production24: true,
        logistics24: true,
        lab24: true,
      },
    );
    expect(run.issues).toEqual([]);
    expect(run.peak[shared.id]).toBe(1);
    expect(run.peak.TK).toBe(2);
    expect(run.lots.map((l) => l.status)).toEqual(["complete", "complete"]);
    const byPickup = run.lots.toSorted((a, b) => a.mixerFree! - b.mixerFree!);
    expect(byPickup[1].units[0].fill!.started!).toBeGreaterThanOrEqual(
      byPickup[0].filling!.lastPickup!,
    );
    expect(
      run.events.some(
        (e) =>
          e.label.startsWith("Waiting for freezer space") &&
          e.kind === "blocked",
      ),
    ).toBe(true);
  });
  it("excludes the legacy canvas filling and cleaning time from a mixing experiment", () => {
    const { site, plan } = baselineV7Study();
    const model = site.workflows![0];
    const route = () =>
      weekRoutes(site).routes.find((r) => r.id === model.routeId)!.upper;
    const { mixRecipe } = route();
    mixRecipe.filling = {
      minutesPerContainer: 4,
      minutesPerSlot: 3,
      container: "Drum",
    };
    const before = trialTimings(site, model, plan)!;
    expect(before.changes).toEqual([]);
    const phase = model.graph.blocks.find((b) => b.id === "mix")!.states![1];
    phase.minutes += 60;
    expect(trialTimings(site, model, plan)!.trial.work.mix).toBe(520);
    const current = route();
    expect(
      nominalDuration(current.mixRecipe, current.mixer.id, {
        ...standardWeek(),
        fasterAsset: current.mixer.id,
      }),
    ).toBe(414 + 4 * 4 + 2 * 3 + 25);
  });
  it("keeps a stranded batch on its mixer when outtime expires during filling", () => {
    const { run, material, order } = example();
    material.outtime = 0.25;
    order.batches = 2;
    const result = run();
    const [first, second] = result.lots;
    expect(first.status).toBe("expired");
    expect(first.end).toBe(first.batchEnd! + 15);
    expect(first.mixerFree).toBeUndefined();
    expect(first.units.some((u) => u.pickup !== undefined)).toBe(false);
    expect(second.start).toBeUndefined();
  });
  it("pauses a load on a technical stop and resumes without double issue", () => {
    const { run, mixer, options } = example();
    const base = run().lots[0];
    options.outageAsset = mixer.id;
    options.outageStart = base.units[0].fill!.started! + 2;
    options.outageMinutes = 7;
    const resumed = run().lots[0];
    expect(resumed.units[0].fill!.ready).toBe(base.units[0].fill!.ready! + 7);
    expect(resumed.filling!.filledAt).toBe(base.filling!.filledAt! + 7);
    expect(resumed.units.reduce((n, u) => n + u.kg, 0)).toBe(1000);
    expect(resumed.usedKg).toBe(1000);
  });
  it("round-trips the recipe and release log, and guards earlier study engines", () => {
    const { site, recipe, plan, options, run } = example();
    const data = serializeStudy({ site, plan, options });
    const loaded = parseStudy(data);
    const observed = run();
    expect(simulateWeek(loaded.site, loaded.plan, loaded.options).lots).toEqual(
      observed.lots,
    );
    const view = renderToStaticMarkup(
      createElement(WeekTrace, {
        site,
        run: observed,
        plan,
        routes: weekRoutes(site).sales,
        lotId: observed.lots[0].id,
        select: () => {},
        jump: () => {},
        experiment: () => {},
      }),
    );
    expect(view).toContain("Filling and release");
    expect(view).toContain("Last container 40 kg");
    expect(view).toContain("Mixer free");
    expect(() =>
      parseStudy(JSON.stringify({ ...JSON.parse(data), engine: 14 })),
    ).toThrow(/Timed resin filling/);
    delete recipe.filling;
    const old = JSON.parse(serializeStudy({ site, plan, options }));
    expect(parseStudy(JSON.stringify({ ...old, engine: 14 })).plan).toEqual(
      plan,
    );
  });
  it("uses the current output variant and charges a full handling cycle for the last partial container", () => {
    const { site, recipe, material } = example();
    expect(fillingPlan(recipe, material, 1000)).toMatchObject({
      container: "Drum",
      quantity: 80,
      perSlot: 2,
      containers: 13,
      slots: 7,
      lastKg: 40,
      minutes: 66,
      cleanMinutes: 45,
    });
    recipe.filling!.container = "Crate of moulds";
    const loaded = parseProject(JSON.stringify(site));
    expect(weekRoutes(loaded).sales[0].upper.mixRecipe.filling).toEqual(
      recipe.filling,
    );
    const updated = saveMaterial(loaded, {
      ...material,
      packVariants: [
        { container: "Crate of moulds", quantity: 240, containersPerSlot: 1 },
      ],
    });
    const route = weekRoutes(updated).sales[0].upper;
    const result = fillingPlan(route.mixRecipe, route.material, route.kg)!;
    expect(result).toMatchObject({
      quantity: 240,
      containers: 5,
      lastKg: 40,
      slots: 5,
      minutes: 30,
    });
    expect(result.loads.map((u) => u.kg)).toEqual([240, 240, 240, 240, 40]);
    expect(() =>
      saveMaterial(loaded, { ...material, packVariants: [] }),
    ).toThrow(/unique container/);
    expect(() =>
      saveMaterial(loaded, {
        ...material,
        packVariants: [...material.packVariants!, ...material.packVariants!],
      }),
    ).toThrow(/unique container/);
    expect(() => saveMaterial(loaded, { ...material, unit: "m" })).toThrow(
      /kg/,
    );
  });
  it("keeps a missing pack, invalid timing and out-of-order recipes out of the schedule", () => {
    const { site, recipe, material } = example();
    recipe.filling!.container = "Missing";
    expect(weekRoutes(site).sales).toHaveLength(0);
    expect(() => parseProject(JSON.stringify(site))).toThrow();
    delete recipe.filling!.container;
    recipe.filling!.minutesPerContainer = 0;
    expect(fillingIssue(recipe, material)).toContain("whole minutes");
    recipe.filling!.minutesPerContainer = 1;
    recipe.phases.push({ name: "Extra blend", minutes: 1 });
    expect(fillingIssue(recipe, material)).toContain("Keep one Fill");
  });
  it("keeps one qualified mixer busy until the last pickup and subsequent routine clean", () => {
    const { run, order, mixer } = example();
    order.batches = 2;
    const result = run();
    expect(result.issues).toEqual([]);
    const [first, second] = result.lots;
    const work = result.events.filter(
      (e) =>
        e.assetId === mixer.id && e.lotId === first.id && e.kind === "work",
    );
    expect(first.status).toBe("complete");
    expect(first.units.map((u) => u.kg)).toEqual([
      160, 160, 160, 160, 160, 160, 40,
    ]);
    expect(
      first.units.every(
        (u) =>
          u.fill!.started! < u.fill!.ready! &&
          u.fill!.ready! <= u.pickup! &&
          u.pickup! < u.frozen!,
      ),
    ).toBe(true);
    const pickup = Math.max(...first.units.map((u) => u.pickup!));
    expect(first.filling!.lastPickup).toBe(pickup);
    expect(first.mixerFree).toBe(pickup + 45);
    expect(second.start).toBeGreaterThanOrEqual(first.mixerFree!);
    const filling = work.filter(
      (e) => e.start >= first.batchEnd! && e.end <= pickup,
    );
    expect(filling.every((e) => e.crew!.length === mixer.crew)).toBe(true);
    expect(filling.reduce((n, e) => n + e.end - e.start, 0)).toBe(66);
    expect(first.mixerFree! - first.batchEnd!).toBe(
      66 + 45 + first.filling!.blockedMinutes,
    );
    expect(first.usedKg).toBe(1000);
  });
  it("lets a full pickup point stop the next fill until the warehouse departs", () => {
    const { run, options, outbound, recipe, order } = example();
    order.batches = 2;
    outbound.place!.occupied = outbound.capacity - 1;
    options.vehicleSlots = 4;
    const limited = run();
    const [lot, next] = limited.lots;
    expect(limited.peak[outbound.id]).toBe(outbound.capacity);
    expect(
      lot.units
        .slice(1)
        .every((u, i) => u.fill!.started! >= lot.units[i].pickup!),
    ).toBe(true);
    const waits = limited.events.filter(
      (e) =>
        e.kind === "blocked" &&
        e.lotId === lot.id &&
        e.label.includes("pickup space"),
    );
    expect(waits.length).toBeGreaterThan(0);
    expect(waits.every((e) => !e.crew?.length)).toBe(true);
    options.vehicles = 4;
    const faster = run();
    expect(faster.lots[1].start!).toBeLessThan(next.start!);
    recipe.filling!.container = "Crate of moulds";
    options.packaging = "drums";
    const boxes = run().lots[0];
    expect(boxes.units.map((u) => u.kg)).toEqual([250, 250, 250, 250]);
    expect(boxes.filling!.minutes).toBe(24);
    expect(boxes.batchEnd).toBe(lot.batchEnd);
    expect(boxes.mixerFree!).toBeLessThan(lot.mixerFree!);
  });
  it("does not grant a pickup or clean release for an unfinished load at the horizon", () => {
    const { run, recipe, order, site, plan, options } = example();
    recipe.filling!.minutesPerContainer = WEEK;
    order.release = WEEK - 2000;
    const result = run();
    const [lot] = result.lots;
    expect(
      forecastOperations(site, [plan], options, result).find(
        (op) => op.step === "mix",
      )?.complete,
    ).toBe(false);
    expect(lot.batchEnd).toBeDefined();
    expect(lot.units[0].fill!.started).toBeDefined();
    expect(lot.units[0].fill!.ready).toBeUndefined();
    expect(lot.units[0].pickup).toBeUndefined();
    expect(lot.mixerFree).toBeUndefined();
    expect(lot.usedKg).toBe(0);
  });
});
