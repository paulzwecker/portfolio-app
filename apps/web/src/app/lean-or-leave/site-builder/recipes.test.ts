import { describe, expect, it } from "vitest";
import { exampleSite } from "./example";
import { copyRecipe, recipeFor, validRecipes } from "./recipes";

describe("plant recipes", () => {
  it("copies mixer proportions per batch without mutating the process", () => {
    const site = exampleSite();
    const [product] = site.products;
    const step = product.steps[0];
    const m1 = site.assets.find((a) => a.id === "M1")!;
    const recipe = copyRecipe(m1, product.id, step);
    expect(recipe.inputs.map((i) => i.amount)).toEqual([202.5, 40, 7.5]);
    expect(recipe.inputs[0].materialId).toBe("base");
    recipe.inputs[0].amount = 204;
    recipe.phases[0].minutes = 23;
    expect(step.inputs[0].amount).toBe(405);
    expect(step.phases[0].minutes).toBe(30);
    expect(validRecipes([recipe], m1, site)).toBe(true);
    m1.capacity = 350;
    expect(recipe.inputs[0].amount).toBe(204);
  });

  it("keeps units and catalog links on copies and scopes shared step IDs by product", () => {
    const site = exampleSite();
    const f2 = site.assets.find((a) => a.id === "F2")!;
    const [a, b] = site.products.map((product) => {
      const step = product.steps.find((s) => s.id === "upper")!;
      const local = copyRecipe(f2, product.id, step);
      expect(local.inputs).toEqual(step.inputs);
      expect(local.inputs[0]).not.toBe(step.inputs[0]);
      return local;
    });
    f2.recipes = [a, b];
    expect(validRecipes(f2.recipes, f2, site)).toBe(true);
    expect(recipeFor(f2, b.productId, b.stepId)).toBe(b);
    expect(recipeFor(f2, b.productId, "lower")).toBeUndefined();
    expect(validRecipes([a, a], f2, site)).toBe(false);
    const f1 = site.assets.find((asset) => asset.id === "F1")!;
    expect(validRecipes([b], f1, site)).toBe(false);
  });

  it("rejects malformed, orphaned and invalid recipe data but allows drafts", () => {
    const site = exampleSite();
    const [product] = site.products;
    const step = product.steps[0];
    const m1 = site.assets.find((a) => a.id === "M1")!;
    const recipe = copyRecipe(m1, product.id, step);
    expect(
      validRecipes([{ ...recipe, phases: [], inputs: [] }], m1, site),
    ).toBe(true);
    for (const patch of [
      { name: " " },
      { productId: "unknown" },
      { stepId: "unknown" },
      { inputs: [{ name: "A", amount: 0, unit: "kg" }] },
      { inputs: [{ name: "A", amount: 1, unit: " " }] },
      { phases: [{ name: "A", minutes: Infinity }] },
      { phases: [null] },
      { phases: null },
    ])
      expect(validRecipes([{ ...recipe, ...patch }], m1, site)).toBe(false);
    expect(validRecipes([null], m1, site)).toBe(false);
    expect(validRecipes({}, m1, site)).toBe(false);
    step.machines = [];
    expect(validRecipes([recipe], m1, site)).toBe(false);
  });
});
