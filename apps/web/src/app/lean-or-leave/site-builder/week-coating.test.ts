import { describe, expect, it } from "vitest";
import { simulateWeek } from "./week-engine";
import { chainStudy } from "./week-resin-chain.fixture";
import { weekRoutes } from "./week-routes";

function scenario(outageMinutes = 0, outageStart = 2280) {
  const { site, plan, options } = chainStudy();
  plan.orders[0].filmTrial = { stagingMinutes: 28, changeMinutes: 7 };
  const week = simulateWeek(
    site,
    plan,
    outageMinutes
      ? { ...options, outageAsset: "F1", outageStart, outageMinutes }
      : options,
  );
  expect(week.issues).toEqual([]);
  return week;
}

describe("Coating and interruption of the first film roll", () => {
  it("draws only on running time, preserves the barrel balance and delays the first roll and release", () => {
    const [normal, paused] = [scenario(), scenario(20)].map((w) => w.lots[0]);
    const reference = normal.filmRuns![0];
    const [first, bottom, next] = paused.filmRuns!;
    expect(reference).toMatchObject({
      started: 2250,
      coatingAt: 2265,
      coatedAt: 2295,
      finished: 2305,
      draws: [{ start: 2265, end: 2295, kg: 40, leftKg: 40 }],
    });
    expect(first).toMatchObject({
      started: 2250,
      coatingAt: 2265,
      coatedAt: 2315,
      finished: 2325,
      setupMinutes: 15,
      cleanMinutes: 10,
      coatingMinutes: 30,
      changes: 0,
      usedKg: 40,
      demandKg: 40,
      draws: [
        {
          unitId: "A-1-LE1",
          first: 1,
          start: 2265,
          end: 2280,
          kg: 20,
          leftKg: 60,
        },
        {
          unitId: "A-1-LE1",
          first: 1,
          start: 2300,
          end: 2315,
          kg: 20,
          leftKg: 40,
        },
      ],
    });
    expect(paused.items[0]).toMatchObject({
      id: first.id,
      parents: ["A-1-LE1"],
      area: 1000,
      at: 2325,
      release: 2325,
    });
    expect(paused.expires! - first.finished!).toBe(
      normal.expires! - reference.finished! - 20,
    );
    expect(bottom.draws).toMatchObject([{ first: 1, kg: 40, leftKg: 0 }]);
    expect(next).toMatchObject({
      changes: 1,
      changeMinutes: 7,
      draws: [{ first: 2, kg: 40, leftKg: 40 }],
    });
    expect(next.coatingAt! - next.started!).toBe(next.setupMinutes + 7);
    for (const lot of [normal, paused]) {
      expect(lot.filmRuns!.reduce((sum, r) => sum + r.changes, 0)).toBe(5);
      expect(lot.units.map((u) => u.usedKg)).toEqual([160, 160, 160, 0]);
      expect(lot.lastDraw).toBe(lot.filmRuns!.at(-1)!.coatedAt);
      expect(lot.usedKg).toBe(480);
    }
  });
  it.each([
    [2255, 0],
    [2280, 20],
  ])(
    "retains only the mass used before a stop at %i that extends past expiry",
    (start, kg) => {
      const {
        lots: [lot],
        remainders,
      } = scenario(6000, start);
      expect(lot).toMatchObject({
        status: "expired",
        end: lot.expires,
        usedKg: kg,
        items: [],
      });
      expect(lot.units[0].usedKg).toBe(kg);
      expect(lot.units.every((u) => u.consumed === undefined)).toBe(true);
      expect(lot.filmRuns![0].draws).toHaveLength(kg ? 1 : 0);
      expect(
        lot.filmRuns!.every(
          (r) => r.finished === undefined && r.coatedAt === undefined,
        ),
      ).toBe(true);
      expect(lot.lastDraw).toBeUndefined();
      expect(remainders?.some((r) => r.materialId === "h1")).toBeFalsy();
    },
  );
  it.each(["upper", "lower"] as const)(
    "blocks a setup and cleaning only recipe for %s",
    (side) => {
      const { site, plan } = chainStudy();
      const { film, filmRecipe } = weekRoutes(site).routes[0][side];
      film.recipes = [
        {
          ...filmRecipe,
          phases: [
            { name: "Setup", minutes: 15 },
            { name: "Cleaning", minutes: 10 },
          ],
        },
      ];
      const { routes, issues } = weekRoutes(site);
      expect(routes.map((r) => r.id)).not.toContain(plan.orders[0].routeId);
      expect(issues.join(" ")).toContain("Add a Production phase");
    },
  );
  it.each([
    [22.49, 0.4],
    [22.54, 3.4],
  ])(
    "keeps a fractional outtime expiry of %f hours within the coating interval",
    (hours, elapsed) => {
      const { site, plan, options } = chainStudy();
      weekRoutes(site).routes[0].upper.material.outtime = hours;
      const [lot] = simulateWeek(site, plan, options).lots;
      const first = lot.filmRuns![0];
      expect(lot.status).toBe("expired");
      expect(first.draws[0].start).toBe(first.coatingAt);
      expect(first.draws[0].end).toBe(lot.expires);
      expect(first.draws[0].kg).toBeCloseTo((40 * elapsed) / 30, 8);
    },
  );
  it("counts completed container changes even if the group is interrupted by expiry", () => {
    const { site, plan, options } = chainStudy();
    const { film, filmRecipe, material } = weekRoutes(site).routes[0].upper;
    material.outtime = 29;
    material.packVariants = [
      { container: "Barrel", quantity: 5, containersPerSlot: 32 },
    ];
    film.recipes = [
      { ...filmRecipe, phases: [{ name: "Production", minutes: 1 }] },
    ];
    plan.orders[0].filmTrial = { stagingMinutes: 0, changeMinutes: 10 };
    const lot = simulateWeek(site, plan, options).lots[0];
    const last = lot.filmRuns!.find(
      (r) => r.started !== undefined && r.finished === undefined,
    );
    expect(lot.status).toBe("expired");
    expect(last).toMatchObject({ changes: 2, changeMinutes: 26, usedKg: 0 });
  });
  it("keeps a productive minute even for a fractional phase", () => {
    const { site, plan, options } = chainStudy();
    const { film, filmRecipe } = weekRoutes(site).routes[0].upper;
    film.recipes = [
      {
        ...filmRecipe,
        phases: [
          { name: "Setup", minutes: 15 },
          { name: "Production", minutes: 0.1 },
          { name: "Cleaning", minutes: 10 },
        ],
      },
    ];
    const run = simulateWeek(site, plan, options).lots[0].filmRuns![0];
    expect(run).toMatchObject({ coatingMinutes: 1, usedKg: 40 });
    expect(run.draws[0].end - run.draws[0].start).toBe(1);
  });
});
