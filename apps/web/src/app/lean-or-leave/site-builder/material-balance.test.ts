import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { standardWeek } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { WEEK, type WeekOrder } from "./week-model";
import { weekRoutes } from "./week-routes";
import { recordRest, type Remainder } from "./material-balance";

function example() {
  const site = campusSite();
  const route = weekRoutes(site).routes.find(
    (r) =>
      r.upper.product.id === "h1-a-c" &&
      r.upper.mixer.id === "M3" &&
      r.upper.film.id === "F1",
  )!;
  const order: WeekOrder = {
    id: "A1",
    routeId: route.id,
    batches: 1,
    release: 0,
    due: WEEK,
    priority: 1,
  };
  const plan = { campaign: 1, orders: [order] };
  const run = () => simulateWeek(site, plan, standardWeek());
  return { site, route, order, plan, run };
}

describe("Customer length, samples and material balance", () => {
  it("uses the same mass fractions at every batch size and keeps the raw material defaults editable", () => {
    const { site } = example();
    for (const i of [0, 1, 2]) {
      const compositions = site.assets
        .filter((a) => a.kind === "mixer")
        .map((a) => {
          const inputs = a.recipes![i].inputs;
          expect(inputs).toHaveLength(7);
          expect(
            inputs.filter(
              (x) =>
                site.materials!.find((m) => m.id === x.materialId)!.warm === 8,
            ),
          ).toHaveLength(1);
          const kg = inputs.reduce((s, item) => s + item.amount, 0);
          return inputs.map((item) => [
            item.materialId,
            Number((item.amount / kg).toFixed(7)),
          ]);
        });
      expect(compositions[1]).toEqual(compositions[0]);
      expect(compositions[2]).toEqual(compositions[0]);
    }
  });
  it("releases once per lot, machine and output material, or once per roll if requested", () => {
    const { route, run } = example();
    const tests = () =>
      run().events.filter(
        (e) =>
          e.kind === "lab" &&
          e.lotId === "A1-1" &&
          e.label.startsWith("Prüfen"),
      );
    expect(tests()).toHaveLength(5);
    route.slitMaterial.inspection!.frequency = "roll";
    expect(tests()).toHaveLength(4 + 24);
  });
  it("only consumes the pairs required by the customer and tests the delivered metres against tolerance", () => {
    const { order, run } = example();
    order.target = 2100;
    const result = run();
    expect(result.lots[0]).toMatchObject({
      lengthM: 2000,
      usedKg: 160,
      status: "complete",
    });
    expect(result.paperChanges).toBe(3);
    expect(result.remainders).toContainEqual({
      materialId: "h1",
      unit: "kg",
      kept: 840,
      scrap: 0,
    });
    expect(result.onTime).toBe(1);
    order.tolerance = 2;
    expect(run().onTime).toBe(0);
  });
  it("counts rests per piece, keeping exactly the minimum and discarding smaller pieces", () => {
    const { site, order, route, run } = example();
    const paper = site.materials!.find((m) => m.id === "paper")!;
    const rows: Remainder[] = [];
    for (const q of [999, 1, 1000]) recordRest(rows, paper, q);
    expect(rows[0]).toMatchObject({ scrap: 1000, kept: 1000 });
    paper.quantity = 2050;
    order.filmM = 1050;
    order.tapeM = 500;
    order.target = 1000;
    const output = run();
    expect(output.remainders).toContainEqual({
      materialId: paper.id,
      unit: "m",
      kept: 1000,
      scrap: 0,
    });
    for (const material of [route.upperMaterial, route.lowerMaterial]) {
      expect(output.remainders).toContainEqual({
        materialId: material.id,
        unit: "m",
        kept: 0,
        scrap: 50,
      });
      material.minRest = 50;
    }
    expect(run().remainders).toContainEqual({
      materialId: route.lowerMaterial.id,
      unit: "m",
      kept: 50,
      scrap: 0,
    });
  });
  it("carries late starts past Monday without resetting WIP or counting them on time", () => {
    const { order, plan, site, run } = example();
    order.release = WEEK - 60;
    const before = structuredClone(plan);
    expect(run().lots[0].status).toBe("open");
    const result = simulatePeriod(
      site,
      [plan, { ...plan, orders: [] }],
      standardWeek(),
    );
    expect(result.lots[0]).toMatchObject({
      orderId: "W1-A1",
      status: "complete",
      lengthM: 12000,
    });
    expect(result.lots[0].end).toBeGreaterThan(WEEK);
    expect(result.onTime).toBe(0);
    expect(
      result.events.every((e) => e.end <= 2 * WEEK && e.end > e.start),
    ).toBe(true);
    expect(plan).toEqual(before);
  });
});
