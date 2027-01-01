import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { routeForOrder } from "./commitment";
import { materialFlow } from "./material-flow";
import { bookingSteps } from "./week-bookings";
import { emptyPlan } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { filmInputs } from "./week-film-inputs";
import { isSale, WEEK } from "./week-model";
import { inspectProcess } from "./week-process";
import { chainStudy } from "./week-resin-chain.fixture";
import { weekRoutes } from "./week-routes";

function oneBatch() {
  const study = baselineV7Study();
  const [order] = study.plan.orders;
  order.batches = 1;
  delete order.target;
  order.filmTrial = { stagingMinutes: 9, changeMinutes: 0 };
  study.plan.orders = [order];
  return study;
}

describe("Film input staging", () => {
  it("uses the ordered length and side-specific paper without inventing supplies", () => {
    const { site, plan } = oneBatch();
    const [order] = plan.orders;
    const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
    const adapted = routeForOrder(route, { ...order, filmM: 1600 });
    if (!adapted || isSale(adapted)) throw Error("Missing film route");
    for (const [part, paper] of [
      [adapted.upper, "paper"],
      [adapted.lower, "paper-lower"],
    ] as const) {
      expect(filmInputs(part)).toMatchObject([
        { materialId: paper, amount: 1600, unit: "m" },
        { materialId: "core", amount: 1, unit: "pcs" },
        { materialId: "wrap", amount: 1, unit: "pcs" },
      ]);
    }
    const { site: example } = chainStudy();
    expect(
      filmInputs(weekRoutes(example).routes[0].upper).map(
        (row) => row.materialId,
      ),
    ).toEqual(["paper", "core"]);
  });

  it("waits for the late paper, then stages the kit once before the start", () => {
    const { site, plan, options } = chainStudy();
    site.materials!.find((m) => m.id === "paper")!.deliveryLeadDays = 0;
    options.receiptDelayHours = 50;
    plan.orders[0].filmTrial = { stagingMinutes: 13, changeMinutes: 0 };
    const week = simulateWeek(site, plan, options);
    expect(week.issues).toEqual([]);
    const [lot] = week.lots;
    const first = lot.filmRuns![0];
    expect(lot.ready!).toBeLessThan(3000);
    expect(first).toMatchObject({
      stagingAt: 3000,
      stagedAt: 3013,
      started: 3013,
    });
    expect(
      week.events.filter((e) => e.itemId === first.id && e.kind === "wait"),
    ).toMatchObject([
      { label: "Inbound · Backing paper", start: lot.ready, end: 3000 },
      {
        label: expect.stringMatching(/^Stage film inputs/),
        start: 3000,
        end: 3013,
      },
    ]);
    expect(lot.status).toBe("complete");
    expect(lot.usedKg).toBeCloseTo(480, 8);
  });

  it("forecasts the remaining barrel changes for the next frozen lot without drawing ahead", () => {
    const { site, plan, options } = chainStudy();
    const [order] = plan.orders;
    weekRoutes(site).routes[0].upper.material.thaw = 2;
    delete order.process;
    plan.orders.push({ ...order, id: "B", release: 800 });
    order.filmTrial = { stagingMinutes: 0, changeMinutes: 100 };
    options.followMachine = true;
    options.freezerSlots = 60;

    const week = simulateWeek(site, plan, options);
    expect(week.issues).toEqual([]);
    const [first, next] = week.lots;
    const runs = first.filmRuns!;
    // The second lot is cold while the first 80 kg barrel is in use.
    // Each two 40 kg films share one barrel, including the queued films.
    expect(next.supply!.coldReady!).toBeGreaterThan(runs[1].coatingAt!);
    expect(next.supply!.coldReady!).toBeLessThan(runs[1].coatedAt!);
    expect(runs.reduce((sum, r) => sum + r.changeMinutes, 0)).toBe(500);
    expect(first.usedKg).toBe(480);
    const release = runs.at(-1)!.finished!;
    expect(
      week.events.find((e) => e.lotId === next.id && e.machineHold),
    ).toMatchObject({
      start: next.supply!.coldReady,
      plannedAt: release,
      end: next.supply!.requested,
    });
    expect(next.supply!.requested!).toBeLessThan(release);
  });

  it("respects Kanban stock at dispatch and consumes each covered input once", () => {
    const { site, plan, options } = oneBatch();
    const bin = site.assets.find((a) => a.id === "KBF2")!.place!;
    bin.replenishment = { unitsPerSlot: 1000, leadMinutes: 20 };
    bin.occupied = 0;
    const week = simulateWeek(site, plan, options);
    expect(week.issues).toEqual([]);
    const [lot] = week.lots;
    const covered = lot.filmRuns!.filter((run) =>
      run.inputs.some((input) => input.materialId === "paper"),
    );
    expect(covered).toHaveLength(3);
    expect(
      week.kanban!.events.filter((e) => e.kind === "consume"),
    ).toMatchObject(
      covered.map((run) => ({
        itemId: run.id,
        start: week.events.find(
          (e) => e.itemId === run.id && e.kind === "work",
        )!.start,
        quantity: 1000,
      })),
    );
    expect(week.kanban!.locations[0].consumed).toBe(3000);

    // Less than a roll fits in the entire bin. The nominal staging time
    // must not bypass the stock check or start the resin draw.
    bin.replenishment.unitsPerSlot = 200;
    const blocked = simulateWeek(site, plan, options);
    expect(blocked.issues).toEqual([]);
    expect(blocked.kanban!.stockouts).toBeGreaterThan(0);
    expect(blocked.kanban!.locations[0].consumed).toBe(0);
    expect(blocked.lots[0].usedKg).toBe(0);
    expect(blocked.lots[0].filmStart).toBeUndefined();
  });

  it("starts staging only after the actual packaging issue and keeps its stock balance", () => {
    const { site, plan, options } = oneBatch();
    const graph = materialFlow(site, site.products[0]);
    const stock = graph.blocks.find((b) => b.flowRole === "inventory")!;
    stock.materialId = "wrap";
    stock.to = "stock";
    site.workflows!.push({ id: "goods", name: "Film wrap supply", graph });
    const binding = {
      stage: "receiving" as const,
      modelId: "goods",
      groupId: "receiving",
      releaseId: "",
    };
    const inspection = inspectProcess(site, binding);
    site.inventory = [
      {
        ...binding,
        releaseId: inspection.exits.find((e) => !e.hold)!.id,
        inventoryId: stock.id,
        materialId: "wrap",
        locationId: "stock",
        opening: 50,
      },
    ];
    const week = simulateWeek(site, plan, options);
    expect(week.issues).toEqual([]);
    const [lot] = week.lots;
    expect(lot.filmRuns).toHaveLength(6);
    for (const run of lot.filmRuns!) {
      const issues = lot.stockUses!.filter((u) => u.operation === run.id);
      expect(issues).toHaveLength(1);
      expect(issues[0].amount).toBe(1);
      expect(run.stagingAt).toBe(issues[0].issuedAt);
      expect(run.stagedAt).toBe(issues[0].issuedAt! + 9);
      expect(run.started!).toBeGreaterThanOrEqual(run.stagedAt!);
    }
    // Six individual sheets at coating and two per tape pair.
    expect(week.inventory).toMatchObject([
      { materialId: "wrap", issued: 12, remaining: 38 },
    ]);

    // Expired packaging must never be treated as present merely because
    // the warehouse held enough at the beginning of the week.
    site.inventory[0].shelfLifeHours = 1;
    const rejected = simulateWeek(site, plan, options);
    expect(rejected.issues).toEqual([]);
    expect(rejected.inventory).toMatchObject([
      { materialId: "wrap", status: "expired", issued: 0 },
    ]);
    const [blocked] = rejected.lots;
    expect(blocked.status).toBe("blocked");
    expect(blocked.reason).toMatch(/Shelf life expired/);
    expect(blocked.filmStart).toBeUndefined();
    expect(blocked.usedKg).toBe(0);
  });

  it("clips a pending kit at expiry and never queues its roll", () => {
    const { site, plan, options } = chainStudy();
    weekRoutes(site).routes[0].upper.material.outtime = 25;
    plan.orders[0].filmTrial = { stagingMinutes: 1000, changeMinutes: 0 };
    const week = simulateWeek(site, plan, options);
    expect(week.issues).toEqual([]);
    const [lot] = week.lots;
    expect(lot).toMatchObject({ status: "expired", usedKg: 0 });
    const first = lot.filmRuns![0];
    expect(first.stagingAt).toBe(lot.ready);
    expect(first.stagedAt).toBeUndefined();
    expect(first.started).toBeUndefined();
    expect(
      week.events.find(
        (e) => e.itemId === first.id && e.label.startsWith("Stage film inputs"),
      ),
    ).toMatchObject({ start: lot.ready, end: lot.end });
  });

  it("stages against the actual booking and carries the outstanding wait into week two", () => {
    const { site, plan, options } = chainStudy();
    const [route] = weekRoutes(site).routes;
    const [order] = plan.orders;
    order.bookings = bookingSteps(order, route, 1)
      .filter((s) => s.assetId === route.upper.film.id)
      .map(({ assetId, step }) => ({ assetId, step, batch: 1, at: WEEK - 10 }));
    order.filmTrial = { stagingMinutes: 20, changeMinutes: 0 };
    const first = simulateWeek(site, plan, options);
    expect(first.issues).toEqual([]);
    const [lot] = first.lots;
    const run = lot.filmRuns![0];
    expect(run.stagingAt).toBe(WEEK - 10);
    expect(run.stagedAt).toBeUndefined();
    expect(
      first.events.find(
        (e) => e.itemId === run.id && e.label.startsWith("Stage film inputs"),
      ),
    ).toMatchObject({ start: WEEK - 10, end: WEEK });
    const both = simulatePeriod(site, [plan, emptyPlan()], options);
    expect(both.issues).toEqual([]);
    expect(both.lots[0].filmRuns![0]).toMatchObject({
      stagingAt: WEEK - 10,
      stagedAt: WEEK + 10,
      started: WEEK + 10,
    });
  });
});
