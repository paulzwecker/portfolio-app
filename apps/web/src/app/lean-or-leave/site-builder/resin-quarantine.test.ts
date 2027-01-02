import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { resinBalance, resinDecision } from "./resin-balance";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekOrder } from "./week-model";
import { weekRoutes } from "./week-routes";
import { parseStudy, serializeStudy, validPlan } from "./week-study";
import { comparisonOrders } from "./horizon";

function trial() {
  const site = campusSite();
  const sale = weekRoutes(site).sales[0];
  const { mixRecipe: recipe, freezer, outbound } = sale.upper;
  recipe.filling = { minutesPerContainer: 32, minutesPerSlot: 2 };
  const order: WeekOrder = {
    id: "H4",
    routeId: sale.id,
    batches: 1,
    release: 0,
    due: WEEK,
    priority: 1,
  };
  const plan = { orders: [order], campaign: 1 };
  const options = {
    ...standardWeek(),
    production24: true,
    logistics24: true,
    lab24: true,
  };
  const run = () => simulateWeek(site, plan, options);
  return { run, site, options, plan, order, recipe, freezer, outbound };
}

describe("Resin release, pallet dispatch and quarantine", () => {
  it("honours a negative process result even when the trial follows normal release", () => {
    const { site, order, plan, run, recipe } = trial();
    recipe.filling!.minutesPerContainer = 180;
    site.workflows = [
      {
        id: "inspection",
        name: "Inspection",
        graph: {
          groups: [],
          blocks: [
            {
              id: "test",
              name: "Inspection",
              kind: "activity",
              minutes: 120,
              people: 1,
              owner: "Lab",
              assetId: "lab",
            },
            {
              id: "check",
              name: "Check",
              kind: "decision",
              condition: "suspect",
            },
            { id: "release", name: "Release", kind: "event" },
            { id: "hold", name: "Hold", kind: "event" },
          ],
          edges: [
            { from: "test", to: "check" },
            { from: "check", to: "release", when: "yes" },
            { from: "check", to: "hold", when: "no" },
          ],
        },
      },
    ];
    plan.orders.push({ ...order, id: "B", priority: 2 });
    order.process = {
      stage: "resin",
      modelId: "inspection",
      releaseId: "release",
      seed: 1,
    };
    order.resinReview = { hold: false, delayMinutes: 600 };
    const result = run();
    expect(result.issues).toEqual([]);
    const [rejected, waiting] = result.lots;
    expect(rejected.filling!.heldAt).toBe(rejected.batchEnd! + 120);
    expect(rejected.labEnd).toBeUndefined();
    expect(rejected.units[0].pickup).toBeUndefined();
    expect(rejected.mixerFree).toBeUndefined();
    expect(waiting.start).toBeUndefined();
    order.resinReview.mixerScrapMinutes = 30;
    const [cleared, following] = run().lots;
    expect(cleared.status).toBe("blocked");
    expect(cleared.filling!.mixerClearedAt).toBe(cleared.batchEnd! + 150);
    expect(following.start).toBeGreaterThanOrEqual(cleared.mixerFree!);
    expect(following.status).toBe("complete");
  });

  it("measures early release, late release and a decision across four locations on the same batch", () => {
    const { order, run, freezer, outbound } = trial();
    const [early] = run().lots;
    expect(early.labEnd).toBeLessThan(early.units[0].pickup!);
    expect(early.units[0].pickup).toBe(early.units[0].fill!.ready);
    expect(early.units[0].pickup).toBeLessThan(early.units[1].fill!.ready!);
    expect(early.units[1].fill!.started).toBeLessThan(early.units[0].frozen!);
    expect(early.saleKg).toBe(1000);
    order.resinReview = { delayMinutes: 900, hold: false };
    const [late] = run().lots;
    expect(late.labEnd).toBe(early.labEnd! + 900);
    expect(late.mixerFree).toBe(early.mixerFree);
    expect(
      late.units.every(
        (u) => u.frozen! < late.labEnd! && u.exit! >= late.labEnd!,
      ),
    ).toBe(true);
    expect(late.saleKg).toBe(1000);

    order.resinReview = { delayMinutes: 220, hold: true };
    const result = run(),
      [held] = result.lots;
    expect(held.status).toBe("blocked");
    expect(held.labEnd).toBeUndefined();
    expect(held.mixerFree).toBeUndefined();
    expect(held.saleKg ?? 0).toBe(0);
    const at = held.filling!.heldAt!;
    expect(at).toBe(1260);
    expect(resinBalance(held, at)).toEqual({
      mixer: 360,
      pickup: 160,
      transit: 160,
      frozen: 320,
    });
    expect(held.units.map((u) => u.frozen)).toEqual([
      1121,
      1211,
      1301,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(
      held.units.every((u) => u.exit === undefined && u.usedKg === 0),
    ).toBe(true);
    expect(held.units[3].pickup).toBeUndefined();
    expect(result.events.filter((e) => e.kind === "loss")).toEqual([]);
    const storageAtEnd = (asset: string) =>
      result.events
        .filter(
          (e) => e.assetId === asset && e.kind === "storage" && e.end === WEEK,
        )
        .reduce((n, e) => n + e.units!, 0);
    expect(storageAtEnd(freezer.id)).toBe(3);
    expect(storageAtEnd(outbound.id)).toBe(2); // a packed and an in-progress load
  });

  it.each([false, true])(
    "never recalls a moving pallet or releases quarantined stock when the vehicle pool is dynamic=%s",
    (dynamic) => {
      const { order, options, run } = trial();
      if (dynamic) options.dynamicLogistics = true;
      const [reference] = run().lots;
      const [first] = reference.units;
      const at = first.pickup! + 4;
      order.resinReview = {
        delayMinutes: at - reference.labEnd!,
        hold: true,
        coldScrapMinutes: 10,
      };
      const result = run();
      const lot = result.lots[0];
      expect(lot.filling!.heldAt).toBe(at);
      expect(lot.units[0].frozen).toBe(first.frozen);
      expect(lot.filling!.coldClearedAt).toBe(first.frozen! + 10);
      expect(lot.units.slice(1).every((u) => u.pickup === undefined)).toBe(
        true,
      );
      expect(lot.mixerFree).toBeUndefined();
      expect(resinDecision(lot)?.scrapped).toBe(160);
      expect(
        result.events.filter((e) => e.scrapKg).map((e) => e.scrapKg),
      ).toEqual([160]);
      expect(lot.usedKg).toBe(0);
    },
  );

  it("clears the two stock locations independently and books actual cleaning before the next order", () => {
    const { plan, order, run, freezer, outbound } = trial();
    plan.orders.push({ ...order, id: "next", priority: 2 });
    order.resinReview = {
      hold: true,
      delayMinutes: 220,
      mixerScrapMinutes: 20,
    };
    const first = run();
    const [local, next] = first.lots;
    expect(local.filling!.mixerClearedAt).toBe(1280);
    expect(local.filling!.lastPickup).toBeUndefined();
    expect(local.mixerFree).toBe(1325);
    expect(next.start).toBe(1325);
    expect(resinDecision(local)?.scrapped).toBe(520);
    expect(local.filling!.coldClearedAt).toBeUndefined();
    const until = (id: string) =>
      Math.max(
        ...first.events
          .filter(
            (e) =>
              e.lotId === local.id && e.assetId === id && e.kind === "storage",
          )
          .map((e) => e.end),
      );
    expect(until(outbound.id)).toBe(1280);
    expect(until(freezer.id)).toBe(WEEK);
    order.resinReview.coldScrapMinutes = 50;
    const both = run();
    const [held, released] = both.lots;
    expect(released.saleKg).toBe(1000);
    expect(held.usedKg).toBe(0);
    expect(held.filling!.coldClearedAt).toBe(1351);
    expect(resinDecision(held)?.scrapped).toBe(1000);
    expect(both.events.filter((e) => e.scrapKg).map((e) => e.scrapKg)).toEqual([
      520, 480,
    ]);
    expect(
      both.events
        .filter((e) => e.lotId === held.id && e.kind === "storage")
        .every((e) => e.end <= 1351),
    ).toBe(true);
  });

  it("leaves clearance pending when the run ends while the vehicle is loaded", () => {
    const { order, run } = trial();
    order.release = WEEK - 1280;
    order.resinReview = {
      delayMinutes: 220,
      hold: true,
      mixerScrapMinutes: 40,
      coldScrapMinutes: 50,
    };
    const [lot] = run().lots;
    expect(lot.filling!.heldAt).toBe(WEEK - 20);
    expect(lot.units[2].pickup).toBeDefined();
    expect(lot.units[2].frozen).toBeUndefined();
    expect(lot.filling!.mixerClearedAt).toBeUndefined();
    expect(lot.filling!.coldClearedAt).toBeUndefined();
    expect(lot.mixerFree).toBeUndefined();
    expect(resinDecision(lot)?.scrapped).toBe(0);
  });

  it("co-loads only pallets actually ready for the returning vehicle", () => {
    const { recipe, run } = trial();
    recipe.filling!.minutesPerContainer = 4;
    const result = run(),
      [lot] = result.lots;
    expect(lot.units.map((u) => u.pickup)).toEqual([
      990, 1080, 1080, 1080, 1080, 1170, 1170,
    ]);
    const collected = result.events.filter(
      (e) => e.kind === "move" && e.from === "AB3" && e.units,
    );
    expect(collected.map((e) => e.units)).toEqual([1, 4, 2]);
    expect(collected.flatMap((e) => e.itemIds)).toEqual(
      lot.units.map((u) => u.id),
    );
  });

  it("keeps frozen resin out of thaw and film until the actual decision", () => {
    const site = campusSite();
    const r = weekRoutes(site).routes.find((r) => r.upper.mixer.id === "M1")!;
    r.upper.mixRecipe.filling = { minutesPerContainer: 4, minutesPerSlot: 2 };
    const order: WeekOrder = {
      routeId: r.id,
      id: "A",
      batches: 1,
      release: 0,
      due: WEEK,
      priority: 1,
      resinReview: { delayMinutes: 1400, hold: false },
    };
    const run = () =>
      simulateWeek(site, { orders: [order], campaign: 1 }, standardWeek());
    const [lot] = run().lots;
    expect(lot.labEnd).toBeGreaterThan(lot.units.at(-1)!.frozen!);
    expect(lot.units[0].exit).toBeGreaterThanOrEqual(lot.labEnd!);
    expect(lot.area).toBeGreaterThan(0);
    order.resinReview!.hold = true;
    const [held] = run().lots;
    expect(held.units.every((u) => u.exit === undefined)).toBe(true);
    expect(held.items).toHaveLength(0);
    expect(held.area).toBe(0);
    expect(held.mixerFree).toBe(lot.mixerFree);
  });

  it("rejects malformed or inactive trial data before starting a direct simulation", () => {
    const { order, recipe, run } = trial();
    order.resinReview = { hold: true, delayMinutes: 220, mixerScrapMinutes: 0 };
    expect(run().issues[0]).toContain("quality trial");
    order.resinReview.mixerScrapMinutes = 30;
    delete recipe.filling;
    expect(run().issues[0]).toContain("quality trial");
  });

  it("retains review decisions in exports, comparisons and repeated runs", () => {
    const { order, site, plan, options, run } = trial();
    const study = { site, plan, options };
    const baseline = parseStudy(serializeStudy(study));
    const old = JSON.parse(serializeStudy(study));
    old.engine = 15;
    expect(parseStudy(JSON.stringify(old)).plan).toEqual(plan);
    order.resinReview = {
      hold: true,
      delayMinutes: 220,
      mixerScrapMinutes: 30,
    };
    const saved = serializeStudy(study);
    const reopened = parseStudy(saved);
    expect(
      simulateWeek(reopened.site, reopened.plan, reopened.options).lots,
    ).toEqual(run().lots);
    expect(
      comparisonOrders({ baseline, variant: reopened }).orders[0].resinReview,
    ).toEqual(order.resinReview);
    expect(() =>
      parseStudy(JSON.stringify({ ...JSON.parse(saved), engine: 15 })),
    ).toThrow(/newer/);
    for (const bad of [
      { hold: 1 },
      { delayMinutes: -1 },
      { mixerScrapMinutes: 0 },
      { coldScrapMinutes: WEEK + 1 },
      { release: true },
    ]) {
      expect(
        validPlan({
          ...plan,
          orders: [{ ...order, resinReview: { ...order.resinReview, ...bad } }],
        }),
      ).toBe(false);
    }
  });
});
