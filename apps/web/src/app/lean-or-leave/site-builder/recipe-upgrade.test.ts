import { describe, expect, it } from "vitest";
import { campusSite, legacyCampus } from "./campus";
import { upgradeSite } from "./recipe-upgrade";
import {
  attachRecipe,
  compatibleRecipes,
  qualificationGroups,
  recipeGroups,
  separateRecipe,
} from "./recipe-groups";
import { recipeFor } from "./recipes";
import { duplicateProduct } from "./process-helpers";
import { assignQualification } from "./machines";
import { setProducts, type Site } from "./model";
import { parseProject } from "./storage";
import { weekRoutes } from "./week-routes";
import { resolvedSample } from "./sample-plan";
import { batchRoutes } from "./batch-routes";

const get = (site: Site, id: string) => site.assets.find((a) => a.id === id)!;
describe("stage recipes and opt-in site upgrade", () => {
  it("only changes a new copy, with one definition for all consumers and a stable second load", () => {
    const source = legacyCampus();
    const snapshot = JSON.stringify(source);
    expect(parseProject(snapshot)).toEqual(source);
    const site = upgradeSite(source);
    expect(JSON.stringify(source)).toEqual(snapshot);
    expect(upgradeSite(site)).toEqual(site);
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    for (const [id, n] of Object.entries({
      M1: 3,
      M2: 3,
      M3: 4,
      F1: 6,
      F2: 6,
      T1: 12,
      T2: 12,
    })) {
      const machine = get(site, id);
      expect(machine.recipes).toHaveLength(n);
      expect(
        qualificationGroups(site, machine).filter((g) =>
          g.some(({ step }) => step.machines.includes(id)),
        ),
      ).toHaveLength(n);
      expect(recipeGroups(site, machine)).toHaveLength(n);
    }
    const mixer = get(site, "M1");
    const shared = recipeFor(mixer, "h1-a-c", "resin")!;
    expect(recipeFor(mixer, "h1-b-g", "resin")).toBe(shared);
    expect(shared.inputs).toHaveLength(7);
    shared.inputs[0].amount += 1;
    const film = get(site, "F1");
    film.recipes![0].speedMPerMinute = 20;
    const routes = weekRoutes(site).routes.filter(
      (r) =>
        r.upper.product.id === "h1-a-g" &&
        r.upper.mixer === mixer &&
        r.upper.film === film,
    );
    expect(routes[0].lower.kg).toBe(201);
    expect(routes[0].lower.filmRecipe.phases[1].minutes).toBe(50);
    expect(routes[0].upper.filmRecipe.phases[1].minutes).toBe(50);
    expect(get(site, "F2").recipes![0].speedMPerMinute).toBe(24);
  });
  it("retains differing legacy recipes, sample exceptions, and missing delivery approvals", () => {
    const source = legacyCampus();
    const m1 = get(source, "M1");
    m1.recipes![0].inputs[0].amount -= 5;
    const m3 = get(source, "M3");
    m3.recipes!.shift();
    source.products[1].steps[0].sample!.measurement = 87;
    const link = source.products[0].links[0];
    link.pairs = link.pairs.filter(([id]) => id !== "M3");
    const site = upgradeSite(source);
    expect(recipeFor(get(site, "M1"), "h1-a-c", "resin")!.inputs).toEqual(
      m1.recipes![0].inputs,
    );
    expect(get(site, "M1").recipes).toHaveLength(4);
    const machine = get(site, "M3");
    expect(machine.recipes).toHaveLength(4);
    expect(recipeFor(machine, "h1-a-c", "resin")).toBeUndefined();
    const group = recipeGroups(site, machine).find((g) => !g.recipe)!;
    const candidates = compatibleRecipes(site, machine, group);
    expect(candidates).toHaveLength(1);
    machine.recipes = attachRecipe(machine.recipes!, candidates[0], group);
    expect(recipeGroups(site, machine)).toHaveLength(4);
    expect(site.products[0].links[0].pairs).toEqual(link.pairs);
    expect(weekRoutes(site).routes.map((r) => r.id)).toEqual(
      weekRoutes(source).routes.map((r) => r.id),
    );
    site.materials!.find((m) => m.id === "h1")!.inspection!.measurement = 56;
    expect(resolvedSample(site, site.products[1].steps[0])!.measurement).toBe(
      87,
    );
    expect(
      batchRoutes(site, site.products[0]).routes[0].sample!.measurement,
    ).toBe(56);
  });
  it("rebinds on removing a primary reference, shares a copied product and permits a deliberate split", () => {
    const original = campusSite();
    const copy = duplicateProduct(original, original.products[1], "More tape");
    const product = copy.products.at(-1)!;
    const site = assignQualification(
      copy,
      "M1",
      "h1-a-c",
      "resin",
      "machines",
      false,
    );
    const mixer = get(site, "M1");
    const shared = recipeFor(mixer, "h1-a-g", "resin")!;
    expect(recipeFor(mixer, "h1-a-c", "resin")).toBeUndefined();
    expect(recipeFor(mixer, product.id, product.steps[0].id)).toBe(shared);
    mixer.recipes = separateRecipe(
      mixer.recipes!,
      shared,
      { productId: product.id, stepId: product.steps[0].id },
      "Abweichung",
    );
    expect(recipeFor(mixer, product.id, product.steps[0].id)?.name).toBe(
      "Abweichung",
    );
    expect(recipeFor(mixer, "h1-a-g", "resin")?.name).toBe(shared.name);
    const next = setProducts(
      site,
      site.products.filter((p) => p.id !== "h1-a-g"),
    );
    expect(recipeFor(get(next, "M1"), "h1-b-c", "resin")).toBeDefined();
    expect(parseProject(JSON.stringify(next))).toEqual(next);
  });
  it("rejects orphaned and duplicate references, implausible outputs and unsupported versions", () => {
    const site = campusSite();
    const mixer = get(site, "M2");
    const other = mixer.recipes![0].alsoFor![0];
    other.productId = "absent";
    expect(() => parseProject(JSON.stringify(site))).toThrow(
      /Equipment recipe/,
    );
    other.productId = "h1-a-c";
    expect(() => parseProject(JSON.stringify(site))).toThrow(
      /Equipment recipe/,
    );
    expect(() =>
      parseProject(JSON.stringify({ ...site, recipeVersion: 7 })),
    ).toThrow(/Recipe version/);
    const fresh = campusSite();
    fresh.products[0].steps[0].outputMaterialId = "h2";
    expect(batchRoutes(fresh, fresh.products[0]).routes).toHaveLength(0);
    get(fresh, "T1").recipes![1].web!.lengthM = 720;
    expect(
      weekRoutes(fresh).issues.some((v) => v.includes("master roll")),
    ).toBe(true);
  });
});
