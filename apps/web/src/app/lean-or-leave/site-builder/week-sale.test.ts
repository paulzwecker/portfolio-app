import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekOrder } from "./week-model";
import { WeekPlanner } from "./week-planner";
import { weekRoutes } from "./week-routes";
import { WeekTrace } from "./week-trace";

function fixture() {
  const site = campusSite();
  const { sales, routes } = weekRoutes(site);
  const sale = sales[0];
  const order: WeekOrder = {
    id: "D",
    routeId: sale.id,
    batches: 1,
    release: 0,
    due: WEEK,
    priority: 2,
  };
  const options = standardWeek();
  const run = (orders = [order]) =>
    simulateWeek(site, { orders, campaign: 1 }, options);
  return { site, sale, order, options, routes, run };
}

describe("direct resin sales in the weekly plant schedule", () => {
  it("only resolves a qualified mixer and a continuous kg path to the specified shipping area", () => {
    const { site, routes, sale } = fixture();
    expect(weekRoutes(site).sales).toHaveLength(1);
    expect(routes.every((r) => r.resin !== "H4")).toBe(true);
    expect(sale).toMatchObject({
      kind: "sale",
      resin: "H4",
      upper: {
        product: { id: "h4-sale" },
        mixer: { id: "M3" },
        outbound: { id: "AB3" },
        freezer: { id: "TK" },
        material: { id: "h4" },
        kg: 1000,
      },
      shipping: { id: "ship" },
    });

    const { product, mixStep, outbound } = sale.upper;
    mixStep.machines = [];
    expect(weekRoutes(site).sales).toEqual([]);
    mixStep.machines = ["M3"];
    product.shippingId = "RT";
    expect(weekRoutes(site).sales).toEqual([]);
    delete product.shippingId;
    expect(weekRoutes(site).sales).toEqual([]);
    product.shippingId = "ship";
    expect(weekRoutes(site).sales).toHaveLength(1);
    const flow = product.flows!.find(
      (f) => "assetId" in f.to && f.to.assetId === "ship",
    )!;
    if (flow.kind !== "material") throw Error("No shipping leg");
    flow.materialId = "h3";
    expect(weekRoutes(site).sales).toEqual([]);
    flow.materialId = "h4";
    outbound.place!.materialIds = ["h1", "h2", "h3"];
    expect(weekRoutes(site).sales).toEqual([]);
  });

  it("holds the frozen lot for the lab and credits kg only after the last pallet arrives", () => {
    const { sale, run, options, order } = fixture();
    sale.upper.material.inspection!.measurement = 480;
    options.thawSlots = 1;
    const run1 = run();
    expect(run1).toMatchObject({
      issues: [],
      area: 0,
      plannedArea: 0,
      saleKg: 1000,
      plannedSaleKg: 1000,
      onTime: 1,
      totalOrders: 1,
      peak: { TK: 7, ship: 7 },
    });
    const [lot] = run1.lots;
    expect(lot).toMatchObject({
      status: "complete",
      usedKg: 1000,
      saleKg: 1000,
      items: [],
      batchEnd: lot.start! + 17 * 60 + 45,
    });
    expect(lot.filmStart).toBeUndefined();
    expect(run1.events.some((e) => e.kind === "thaw")).toBe(false);
    expect(lot.units.map((u) => u.kg)).toEqual([
      160, 160, 160, 160, 160, 160, 40,
    ]);
    expect(lot.ready!).toBeLessThan(lot.labEnd!);
    expect(lot.units.every((u) => u.exit! >= lot.labEnd!)).toBe(true);
    expect(lot.end).toBe(Math.max(...lot.units.map((u) => u.arrived!)));
    expect(lot.units.every((u) => u.consumed === lot.end)).toBe(true);
    const trips = run1.events.filter((e) => e.from === "TK" && e.to === "ship");
    expect(trips.map((e) => e.units)).toEqual([4, 3]);
    expect(trips[0].start).toBeGreaterThanOrEqual(lot.labEnd!);
    if (trips[0].start > lot.labEnd!)
      expect(
        run1.events.some(
          (e) =>
            e.assetId === "TK" &&
            e.kind === "wait" &&
            e.start === lot.labEnd &&
            e.end === trips[0].start,
        ),
      ).toBe(true);
    expect(trips[1].end).toBe(lot.end);

    order.due = trips[0].end;
    expect(run()).toMatchObject({ onTime: 0, saleKg: 1000 });
    options.coldMinutes = WEEK;
    expect(run()).toMatchObject({ onTime: 0, saleKg: 0, plannedSaleKg: 1000 });
  });

  it("shows a direct sales order in both planning and trace without fictitious film output", () => {
    const { site, run, order, sale } = fixture();
    const props = {
      site,
      run: run(),
      routes: [sale],
      plan: { orders: [order], campaign: 1 },
    };
    const plan = renderToStaticMarkup(
      createElement(WeekPlanner, {
        ...props,
        onChange: () => {},
        inspect: () => {},
      }),
    );
    const history = renderToStaticMarkup(
      createElement(WeekTrace, {
        ...props,
        lotId: props.run.lots[0].id,
        select: () => {},
        jump: () => {},
        experiment: () => {},
      }),
    );
    for (const html of [plan, history]) {
      expect(html).toContain("M3 → Freezer → Shipping");
      expect(html).not.toMatch(/m²|Thawing area|kein Film/);
    }
    expect(history).toContain("1,000 kg handed over");
    expect(history).toContain("Lab release");
  });

  it("shares M3, changeovers and the freezer with internal production", () => {
    const { run, order, routes, options } = fixture();
    const internal = routes.find((r) => r.upper.mixer.id === "M3")!;
    const second = { ...order, id: "L", routeId: internal.id };
    options.freezerSlots = 7;
    options.coldMinutes = 1800;
    const result = run([order, second]);
    const [direct, slit] = result.lots;
    expect(result.issues).toEqual([]);
    expect(direct.status).toBe("complete");
    expect(slit.start).toBeGreaterThanOrEqual(direct.mixerFree!);
    expect(
      result.events.some(
        (e) =>
          e.lotId === slit.id && e.kind === "setup" && e.label.includes("H4"),
      ),
    ).toBe(true);
    expect(
      result.events.some(
        (e) => e.lotId === slit.id && e.kind === "wait" && e.assetId === "TK",
      ),
    ).toBe(true);
    expect(result.area).toBeGreaterThan(0);
    expect(result.area).toBe(slit.area);
    expect(result.saleKg).toBe(1000);
  });

  it("blocks insufficient shipping space and expires a lot delayed in transport", () => {
    const { run, sale } = fixture();
    sale.shipping.capacity = 6;
    expect(run().lots[0]).toMatchObject({ status: "blocked", saleKg: 0 });
    sale.shipping.capacity = 7;
    sale.upper.material.outtime = 4;
    const result = run();
    expect(result.lots[0]).toMatchObject({ status: "expired", saleKg: 0 });
    expect(result.onTime).toBe(0);
    expect(
      result.events.some((e) => e.kind === "loss" && e.assetId === "ship"),
    ).toBe(true);
  });
});
