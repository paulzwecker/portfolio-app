import { projectBom } from "./bom";
import { describe, expect, it } from "vitest";
import { campusSite, legacyCampus } from "./campus";
import { withExampleSources } from "./intake-provenance";
import { materialUses } from "./materials";
import { withoutAsset } from "./model";
import { duplicateProduct } from "./process-helpers";
import { compatible, normalizeDocument } from "./project-model";
import { parseProject } from "./storage";
import { planningRoutes, weekPlan, standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { weekRoutes } from "./week-routes";
import { serializeStudy, parseStudy } from "./week-study";

function fixture(template = campusSite) {
  const site = withExampleSources(template());
  const { routes } = planningRoutes(site);
  const study = { plan: weekPlan(routes), options: standardWeek() };
  return { site, study };
}

describe("Prepreg demonstration week", () => {
  it("keeps all 13 products and the sale schedule across project and study round trips", () => {
    const { site, study } = fixture(legacyCampus);
    const doc = normalizeDocument({ site, study });
    expect(compatible(doc.site, doc.study!)).toBe(true);
    const copy = parseStudy(serializeStudy({ site, ...study }));
    expect(copy.plan).toEqual(study.plan);
    const run = simulateWeek(copy.site, copy.plan, copy.options);
    expect(run.issues).toEqual([]);
    expect(
      run.lots.some((l) => l.status === "blocked" || l.status === "expired"),
    ).toBe(false);
    expect(run.lots).toHaveLength(32);
    expect(new Set(run.lots.map((l) => l.product)).size).toBe(13);
    expect(run).toMatchObject({
      totalOrders: 15,
      plannedArea: 81000,
      plannedSaleKg: 3000,
      saleKg: 3000,
      onTime: 8,
      area: 61500,
    });
    expect(compatible(withoutAsset(site, "F1"), study)).toBe(false);
    expect(compatible(withoutAsset(site, "ship"), study)).toBe(false);
  });
  it("separates slitting and release at the cutoff and isolates the weekend lab effect", () => {
    const {
      site,
      study: { plan, options },
    } = fixture(legacyCampus);
    function result(
      production24: boolean,
      lab24: boolean,
      logistics24: boolean,
    ) {
      const run = simulateWeek(site, plan, {
        ...options,
        production24,
        lab24,
        logistics24,
      });
      const slit = run.lots.flatMap((l) =>
        l.items.filter((i) => i.kind === "slit"),
      );
      expect(run.area).toBe(
        slit.reduce((n, i) => n + (i.release === undefined ? 0 : i.area), 0),
      );
      expect(run.saleKg).toBe(3000);
      return [
        slit.length,
        slit.filter((i) => i.release === undefined).length,
        run.area,
        run.onTime,
      ];
    }
    expect(result(false, false, false)).toEqual([126, 3, 61500, 8]);
    expect(result(true, false, false)).toEqual([128, 12, 58000, 8]);
    expect(result(true, false, true)[2]).toBe(58000);
    expect(result(true, true, false)[2]).toBe(79000);
    expect(result(true, true, true).slice(2)).toEqual([79000, 10]);
  });
  it("recalculates only the production phase from line speed and metres", () => {
    const {
      site,
      study: { plan, options },
    } = fixture();
    const line = site.assets.find((a) => a.id === "F1")!;
    const recipe = line.recipes!.find(
      (r) => r.productId === "h3-b-c" && r.stepId === "upper",
    )!;
    const resolved = () =>
      weekRoutes(site).routes.find(
        (r) => r.upper.film.id === "F1" && r.upper.product.id === "h3-b-c",
      )!.upper.filmRecipe;
    expect(resolved().phases.map((p) => p.minutes)).toEqual([5, 100, 5]);
    recipe.speedMPerMinute = 20;
    expect(resolved().phases.map((p) => p.minutes)).toEqual([5, 50, 5]);
    for (const a of site.assets.filter((a) => a.kind === "film"))
      for (const r of a.recipes!)
        if (r.speedMPerMinute === 10) r.speedMPerMinute = 20;
    expect(
      simulateWeek(site, plan, options).events.some(
        (e) => e.kind === "work" && e.assetId === "F1",
      ),
    ).toBe(true);
    recipe.inputs.find((i) => i.unit === "m")!.amount = 800;
    expect(resolved().phases.map((p) => p.minutes)).toEqual([5, 50, 5]);
    Object.assign(
      recipe,
      projectBom(recipe, { ...recipe.web!, lengthM: 1200 }),
    );
    expect(resolved().phases.map((p) => p.minutes)).toEqual([5, 60, 5]);
    recipe.speedMPerMinute = 0;
    expect(() => parseProject(JSON.stringify(site))).toThrow(
      /Equipment recipe/,
    );
  });
  it("checks alternative materials and keeps the explicit shipping route when copying H4", () => {
    const { site } = fixture();
    const sale = site.products.find((p) => p.id === "h4-sale")!;
    expect(materialUses(site, "h4")).toContain("AB3 · Material location");
    const next = duplicateProduct(site, sale, "Weitere Kundencharge");
    expect(weekRoutes(next).sales).toHaveLength(2);
    const outbound = site.assets.find((a) => a.id === "AB3")!;
    outbound.place!.materialIds!.push("unknown");
    expect(() => parseProject(JSON.stringify(site))).toThrow(
      /Material location/,
    );
  });
});
