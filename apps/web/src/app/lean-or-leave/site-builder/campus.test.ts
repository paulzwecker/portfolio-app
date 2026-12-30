import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { contained } from "./geometry";
import { withExampleSources } from "./intake-provenance";
import { checkIntake } from "./intake-summary";
import { isMachine, type Asset, type Recipe } from "./model";
import { parseProject } from "./storage";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { weekRoutes } from "./week-routes";

function hours(recipe: Recipe) {
  return recipe.phases.reduce((n, p) => n + p.minutes, 0) / 60;
}

function overlaps(a: Asset, b: Asset) {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

describe("Prepreg campus", () => {
  it("round-trips an independent, fully staffed example with 10 separate buildings", () => {
    const site = withExampleSources(campusSite());
    const saved = JSON.stringify(site);
    expect(parseProject(saved)).toEqual(site);
    expect(checkIntake(site).findings).toEqual([]);
    const halls = site.assets.filter((a) => a.kind === "hall");
    const machines = site.assets.filter(isMachine);
    expect(halls).toHaveLength(10);
    expect(
      halls.map((h) =>
        machines.filter((m) => contained(m, h)).map((m) => m.id),
      ),
    ).toEqual([
      ["M3"],
      ["M1", "M2"],
      ["F1", "T1", "S1"],
      ["F2", "T2", "S2"],
      ["U1", "U2"],
      [],
      [],
      [],
      [],
      [],
    ]);
    for (const hall of halls)
      expect(
        site.assets.some(
          (a) =>
            a !== hall &&
            ["hall", "road"].includes(a.kind) &&
            overlaps(a, hall),
        ),
      ).toBe(false);

    const equipment = site.assets.filter(
      (a) => !["hall", "road"].includes(a.kind),
    );
    for (const a of equipment) {
      expect(halls.filter((h) => contained(a, h))).toHaveLength(1);
      expect(equipment.some((b) => a !== b && overlaps(a, b))).toBe(false);
    }
    for (const machine of machines) {
      const places = site.assets.filter(
        (a) => a.place?.machineId === machine.id,
      );
      expect(places.map((p) => p.kind).sort()).toEqual([
        "inbound",
        "kanban",
        "outbound",
      ]);
      expect(places.every((p) => p.place!.materialId && p.capacity > 0)).toBe(
        true,
      );
      const n = machine.id === "M3" ? 4 : 3;
      for (const people of [machine.crew, machine.crew + 1])
        expect(
          machine.changeovers?.filter((c) => c.people === people),
        ).toHaveLength(n * n);
    }
    machines[0].recipes![0].inputs[0].amount = 9999;
    expect(JSON.stringify(withExampleSources(campusSite()))).toBe(saved);
  });

  it("pairs two sides per film grade with either fibre and binds all 72 routes to one line", () => {
    const { routes, issues } = weekRoutes(campusSite());
    expect(issues).toEqual([]);
    expect(routes).toHaveLength(72);
    expect(new Set(routes.map((r) => r.id)).size).toBe(72);
    expect(new Set(routes.map((r) => r.slitMaterial.id)).size).toBe(12);
    expect(new Set(routes.map((r) => r.upperMaterial.id)).size).toBe(6);
    expect(new Set(routes.map((r) => r.lowerMaterial.id)).size).toBe(6);
    const lots: Record<string, number[][]> = {
      H1: [
        [200, 7],
        [250, 7],
        [1000, 13],
      ],
      H2: [
        [240, 8],
        [275, 8],
        [1000, 14],
      ],
      H3: [
        [280, 9],
        [300, 9],
        [1000, 16],
      ],
    };
    // Film 1, film 2, tape carbon, tape glass.
    const speeds: Record<string, number[]> = {
      "h1-a": [25, 24, 12, 11],
      "h1-b": [22, 23, 10, 12],
      "h2-a": [24, 22, 11, 10],
      "h2-b": [20, 21, 9, 11],
      "h3-a": [23, 20, 10, 9],
      "h3-b": [10, 10, 8, 9],
    };
    const seen = new Set<string>();
    for (const r of routes) {
      const { product, mixer, film, material, mixRecipe } = r.upper;
      const code = product.id.slice(0, 4);
      const fibre = product.id.slice(5);
      const line = film.id[1];
      seen.add(product.id + mixer.id + film.id);
      const [kg, time] = lots[r.resin][Number(mixer.id[1]) - 1];
      expect(r.upper.kg).toBeCloseTo(kg);
      expect(hours(mixRecipe)).toBeCloseTo(
        time + (mixer.id === "M3" ? 45 : 25) / 60,
      );
      expect(
        r.upper.filmRecipe.inputs.some((i) => i.materialId === "paper"),
      ).toBe(true);
      expect(
        r.lower.filmRecipe.inputs.some((i) => i.materialId === "paper-lower"),
      ).toBe(true);
      expect(mixRecipe.packaging).toBeUndefined();
      expect(material).toMatchObject({
        container: "Crate of moulds",
        quantity: 250,
      });
      expect(material.id).toBe(code.slice(0, 2));
      expect(r.lower.mixer).toBe(mixer);
      expect(r.lower.film).toBe(film);
      expect(r.tape.id).toBe("T" + line);
      expect(r.slitter.id).toBe("S" + line);
      expect(r.upperMaterial.id).toBe(code + "-upper");
      expect(r.lowerMaterial.id).toBe(code + "-lower");
      expect(["c", "g"]).toContain(fibre);
      expect(r.tapeRecipe.inputs.some((i) => i.materialId === fibre)).toBe(
        true,
      );
      expect(r.slitMaterial.id).toBe(product.id + "-slit");
      const rate = speeds[code][Number(line) - 1];
      expect(r.upper.filmRecipe.speedMPerMinute).toBe(rate);
      expect(r.lower.filmRecipe.speedMPerMinute).toBe(rate);
      expect(r.tapeRecipe.speedMPerMinute).toBe(
        speeds[code][fibre === "c" ? 2 : 3],
      );
      expect(r.slitRecipe.speedMPerMinute).toBeGreaterThanOrEqual(10);
      expect(r.slitRecipe.speedMPerMinute).toBeLessThanOrEqual(30);
      for (const recipe of [
        r.upper.filmRecipe,
        r.lower.filmRecipe,
        r.tapeRecipe,
        r.slitRecipe,
      ]) {
        const production = recipe.phases.find((p) => p.name === "Production")!;
        expect(production.minutes * recipe.speedMPerMinute!).toBeCloseTo(
          recipe === r.slitRecipe ? 500 : 1000,
        );
      }
    }
    expect(seen.size).toBe(72);
  });

  it("can finish each approved path in isolation at its nominal yield", () => {
    const site = campusSite();
    for (const r of weekRoutes(site).routes) {
      const order = {
        id: "Solo",
        routeId: r.id,
        batches: 1,
        release: 0,
        due: WEEK,
        priority: 1,
      };
      const result = simulateWeek(
        site,
        { campaign: 1, orders: [order] },
        standardWeek(),
      );
      const pairs = Math.floor(r.upper.kg / (r.upper.demand + r.lower.demand));
      expect(result.issues).toEqual([]);
      expect(result.lots[0].status, r.id).toBe("complete");
      expect(result.area).toBe(pairs * 1000);
    }
  });

  it("delivers H4 from M3 without diverting H1-H3 or counting resin as tape area", () => {
    const site = campusSite();
    const { routes, sales } = weekRoutes(site);
    expect(sales).toHaveLength(1);
    const [sale] = sales;
    expect(sale.upper.product.id).toBe("h4-sale");
    expect(sale.upper.material.id).toBe("h4");
    expect(sale.upper.mixer.id).toBe("M3");
    expect(sale.upper.mixRecipe.packaging).toBeUndefined();
    expect(sale.upper.material).toMatchObject({
      container: "Drum",
      quantity: 80,
      containersPerSlot: 2,
    });
    expect(hours(sale.upper.mixRecipe)).toBe(17.75);
    expect(sale.shipping.id).toBe("ship");
    const first = routes.find(
      (r) => r.upper.mixer.id === "M3" && r.upper.product.id === "h1-a-c",
    )!;
    const result = simulateWeek(
      site,
      {
        campaign: 1,
        orders: [sale, first].map((r, i) => ({
          id: "O" + i,
          routeId: r.id,
          batches: 1,
          release: 0,
          due: WEEK,
          priority: 1,
        })),
      },
      standardWeek(),
    );
    expect(result.issues).toEqual([]);
    expect(result.lots.map((l) => l.status)).toEqual(["complete", "complete"]);
    expect(result.saleKg).toBe(1000);
    expect(result.lots[0].units).toHaveLength(7);
    expect(result.lots[0].area).toBe(0);
    expect(result.lots[1].usedKg).toBe(960);
    expect(result.area).toBe(12000);
    expect(result.setup).toBeGreaterThan(0);
  });
});
