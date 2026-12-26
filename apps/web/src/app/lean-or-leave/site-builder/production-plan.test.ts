import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ColdChain } from "./planning-results";
import { baselineV7Study } from "./baseline-v7";
import {
  campaignTrial,
  coldMetrics,
  demoRoute,
  lotConstraints,
  moveOperations,
  planningReport,
  resinTiming,
  storageReport,
  withoutTargets,
} from "./production-plan";
import { planningRoutes } from "./week-defaults";
import { WEEK, isSale } from "./week-model";

const wednesday = 2 * 1440;
const weekThree = 2 * WEEK + wednesday;

function fixture() {
  const { site, options } = baselineV7Study();
  const route = demoRoute(planningRoutes(site).routes)!;
  const study = campaignTrial(site, route, options);
  const input = { ...study, weeks: 1, backlog: false };
  const report = planningReport(input);
  const film = report.operations.find((o) => o.assetId === "F2")!;
  const later = moveOperations(
    input.plan,
    report.operations,
    film,
    weekThree,
    "order",
  );
  return { ...report, input, site, route, film, later };
}

describe("Production plan comparison", () => {
  it("isolates two M2 batches and moves only F2 to Wednesday without changing the Friday deadline", () => {
    const { input, site, run, control, operations, issues } = fixture();
    expect(issues).toEqual([]);
    expect(input.plan.orders).toHaveLength(1);
    expect(input.plan.orders[0]).toMatchObject({ batches: 2, due: 4 * 1440 });
    expect(operations.filter((o) => o.booked)).toHaveLength(12);
    expect(
      operations
        .filter((o) => o.booked)
        .every((o) => o.assetId === "F2" && o.complete),
    ).toBe(true);
    for (const result of [run, control]) {
      expect(result).toMatchObject({
        area: 6000,
        onTime: 1,
        totalOrders: 1,
        setup: 172,
      });
      expect(result.lots.map((l) => l.start)).toEqual([0, 450]);
    }
    expect(control.lots.map((l) => l.filmStart)).toEqual([1725, 2207]);
    expect(run.lots.map((l) => l.filmStart)).toEqual([wednesday, 3274]);
    expect(coldMetrics(site, control)).toMatchObject({
      slotMinutes: 120,
      frozenKgMinutes: 0,
      transfers: 4,
      peak: 1,
    });
    expect(coldMetrics(site, run)).toMatchObject({
      slotMinutes: 2342,
      frozenKgMinutes: 250 * (1665 - 510 + (2037 - 970)),
      transfers: 4,
      peak: 2,
    });
    const direct = planningReport({
      ...input,
      plan: withoutTargets(input.plan),
    });
    expect(direct.run).toEqual(control);
    expect(direct.operations.some((o) => o.booked)).toBe(false);
  });

  it("counts a loaded trip once across a weekend shutdown", () => {
    const { input, site } = fixture();
    const order = {
      ...input.plan.orders[0],
      batches: 1,
      bookings: [{ batch: 1, step: "mix", assetId: "M2", at: 7680 }],
    };
    const { run } = planningReport({
      ...input,
      plan: { ...input.plan, orders: [order] },
      weeks: 2,
      options: { ...input.options, logistics24: false },
    });
    const sections = run.events.filter(
      (e) => e.kind === "move" && e.from === "AB2" && e.to === "TK" && e.units,
    );
    expect(sections.map((e) => [e.start, e.end])).toEqual([
      [8130, 8160],
      [9600, 9630],
    ]);
    expect(coldMetrics(site, run).transfers).toBe(2);
  });

  it("requires a film route for the isolated comparison", () => {
    const { site, options } = baselineV7Study();
    const sale = planningRoutes(site).routes.find(isSale)!;
    expect(demoRoute([sale])).toBeUndefined();
    expect(() => campaignTrial(site, sale, options)).toThrow(/film route/i);
  });

  it("does not display the expiry time of a direct sale as its actual handover", () => {
    const { site, options } = baselineV7Study();
    const { routes } = planningRoutes(site);
    const sale = routes.find(isSale)!;
    sale.upper.material.outtime = 0.1;
    const plan = {
      campaign: 1,
      orders: [
        {
          id: "D",
          routeId: sale.id,
          batches: 1,
          release: 0,
          due: WEEK,
          priority: 1,
        },
      ],
    };
    const report = planningReport({
      plan,
      site,
      options,
      weeks: 1,
      backlog: false,
    });
    expect(report.run.lots[0].status).toBe("expired");
    const html = renderToStaticMarkup(
      createElement(ColdChain, {
        site,
        options,
        routes,
        report,
        week: 1,
        frozen: true,
        change: () => {},
        view: {},
        setView: () => {},
        openOrder: () => {},
        open: () => {},
      }),
    );
    expect(html).toContain("No handover");
    expect(html).not.toContain("Handover ");
  });

  it("carries the same lots across week boundaries and counts week-three output as late", () => {
    const { input, site, later, route } = fixture();
    const short = planningReport({ ...input, plan: later });
    expect(short.run).toMatchObject({ area: 0, onTime: 0, totalOrders: 1 });
    expect(short.run.lots.map((l) => l.status)).toEqual(["open", "open"]);
    expect(short.run.lots.every((l) => l.usedKg === 0)).toBe(true);
    expect(coldMetrics(site, short.run).frozenKgMinutes).toBe(
      250 * (WEEK - 510 + (WEEK - 970)),
    );
    expect(
      storageReport(site, input.options, short.run, WEEK - 1)[0],
    ).toMatchObject({ stored: 2, kg: 500 });
    const { run, control, issues } = planningReport({
      ...input,
      plan: later,
      weeks: 3,
      backlog: true,
    });
    expect(issues).toEqual([]);
    expect(run).toMatchObject({ area: 6000, onTime: 0, totalOrders: 1 });
    expect(control).toMatchObject({ area: 6000, onTime: 1, totalOrders: 1 });
    expect(run.lots.map((l) => l.filmStart)).toEqual([
      weekThree,
      weekThree + 394,
    ]);
    expect(coldMetrics(site, run)).toMatchObject({
      slotMinutes: 42662,
      transfers: 4,
      peak: 2,
    });
    for (const t of [WEEK, 2 * WEEK]) {
      expect(storageReport(site, input.options, run, t)[0]).toMatchObject({
        stored: 2,
        kg: 500,
        reserved: new Set(["W1-A01-1", "W1-A01-2"]),
      });
      expect(resinTiming(run.lots[0], route, t)).toMatchObject({
        paused: true,
        remaining: 5935,
      });
    }
  });

  it("adds future demand to both scenarios only when the backlog is enabled", () => {
    const { input } = fixture();
    const plan = {
      ...input.plan,
      commitments: [
        {
          id: "B01",
          productId: "h1-a-c",
          week: 2,
          priority: 1,
          target: 3000,
          tolerance: 10,
          due: 4 * 1440,
        },
      ],
    };
    const horizon = { ...input, plan, weeks: 2 };
    expect(planningReport(horizon).run.totalOrders).toBe(1);
    const { run, control, operations, issues } = planningReport({
      ...horizon,
      backlog: true,
    });
    expect(issues).toEqual([]);
    expect(run.totalOrders).toBe(2);
    expect(control.totalOrders).toBe(2);
    const future = operations.find((o) => o.week === 2)!;
    expect(future.booked).toBe(false);
    expect(moveOperations(plan, operations, future, 0, "order")).toBe(plan);
  });
});

describe("Freezer stock and resin clock", () => {
  it("reserves capacity on pickup, counts physical kg on arrival and releases at exit", () => {
    const { input, site, route } = fixture();
    const options = { ...input.options, freezerOpening: 297 };
    const { run } = planningReport({ ...input, options });
    const lot = run.lots[0];
    const stock = (at: number) => storageReport(site, options, run, at)[0];
    expect(stock(449)).toMatchObject({
      opening: 297,
      booked: 0,
      free: 3,
      stored: 0,
    });
    expect(stock(450)).toMatchObject({
      booked: 1,
      free: 2,
      stored: 0,
      kg: 0,
      reserved: new Set([lot.id]),
    });
    expect(stock(510)).toMatchObject({
      booked: 1,
      free: 2,
      stored: 1,
      kg: 250,
    });
    expect(stock(970)).toMatchObject({
      booked: 2,
      free: 1,
      stored: 2,
      kg: 500,
      peak: 299,
    });
    expect(stock(1665)).toMatchObject({
      stored: 1,
      kg: 250,
      reserved: new Set([run.lots[1].id]),
    });
    expect(stock(2037)).toMatchObject({ booked: 0, free: 3, stored: 0, kg: 0 });
    expect(resinTiming(lot, route, 444)).toBeUndefined();
    expect(resinTiming(lot, route, 445)).toMatchObject({
      remaining: 6000,
      paused: false,
    });
    expect(resinTiming(lot, route, 510)).toMatchObject({
      remaining: 5935,
      paused: true,
    });
    expect(resinTiming(lot, route, 1665)).toMatchObject({
      remaining: 5935,
      paused: false,
    });
    expect(resinTiming(lot, route, 1725)).toMatchObject({
      remaining: 5875,
      paused: false,
    });
  });

  it("distinguishes a recoverable wait from expiry and rejects impossible opening stock", () => {
    const { input, later, route } = fixture();
    const options = { ...input.options, freezerOpening: 299 };
    const { run } = planningReport({ ...input, options });
    expect(run.area).toBe(6000);
    const constraints = lotConstraints(run);
    expect([...constraints.keys()]).toEqual(["A01-2"]);
    expect([...constraints.get("A01-2")!]).toContainEqual(
      expect.stringMatching(/No space available/),
    );
    const delayed = planningReport({
      ...input,
      plan: later,
      options,
      weeks: 3,
    }).run;
    expect(delayed.area).toBe(3000);
    const second = delayed.lots[1];
    expect(second.status).toBe("expired");
    const reasons = [...lotConstraints(delayed).get(second.id)!];
    expect(reasons).toContainEqual(expect.stringMatching(/No space available/));
    expect(reasons).toContainEqual(expect.stringMatching(/outtime/));
    expect(resinTiming(second, route, 2 * WEEK)?.remaining).toBe(0);
    const invalid = planningReport({
      ...input,
      options: { ...options, freezerOpening: 301 },
    });
    expect(invalid.issues.length).toBeGreaterThan(0);
    expect(invalid.operations).toEqual([]);
  });
});

describe("Moving machine operations", () => {
  it("changes one operation, one lot or the order on the selected machine without mutating its source", () => {
    const { input, operations, film } = fixture();
    const mix = operations.find((o) => o.assetId === "M2")!;
    const original = moveOperations(
      input.plan,
      operations,
      mix,
      60,
      "operation",
    );
    const plan = {
      ...original,
      orders: [...original.orders, { ...original.orders[0], id: "A02" }],
    };
    const before = structuredClone(plan);
    const next = moveOperations(plan, operations, film, 0, "operation");
    const bookings = next.orders[0].bookings!;
    expect(bookings).toHaveLength(13);
    expect(bookings.find((b) => b.at === 0)).toMatchObject({
      batch: 1,
      assetId: "F2",
      step: "O1",
    });
    expect(bookings.filter((b) => b.at >= wednesday)).toHaveLength(11);
    const partial = moveOperations(next, operations, film, undefined, "lot");
    expect(
      partial.orders[0]
        .bookings!.filter((b) => b.assetId === "F2")
        .map((b) => b.batch),
    ).toEqual([2, 2, 2, 2, 2, 2]);
    const reset = moveOperations(partial, operations, film, undefined, "order");
    expect(reset.orders[0].bookings).toEqual([
      { batch: 1, step: "mix", assetId: "M2", at: 60 },
    ]);
    expect(reset.orders[1]).toEqual(before.orders[1]);
    expect(
      moveOperations(reset, operations, mix, undefined, "order").orders[0],
    ).not.toHaveProperty("bookings");
    expect(withoutTargets(plan).orders.every((o) => !("bookings" in o))).toBe(
      true,
    );
    expect(plan).toEqual(before);
  });

  it("protects frozen and read-only operations and rejects a campaign spilling past week 52", () => {
    const {
      input: { plan },
      operations,
      film,
    } = fixture();
    const frozen = { ...plan, frozen: true };
    expect(moveOperations(frozen, operations, film, undefined, "order")).toBe(
      frozen,
    );
    expect(
      moveOperations(plan, operations, { ...film, editable: false }, 0, "lot"),
    ).toBe(plan);
    for (const at of [-1, 0.5, 52 * WEEK, 52 * WEEK - 1]) {
      expect(() => moveOperations(plan, operations, film, at, "order")).toThrow(
        /52-week/,
      );
    }
    expect(plan.orders[0].bookings![0].at).toBe(wednesday);
  });
});
