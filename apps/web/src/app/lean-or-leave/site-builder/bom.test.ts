import { describe, expect, it } from "vitest";
import { basisSize, projectBom, upgradeBoms, validBom, withBom } from "./bom";
import { campusSite, legacyCampus } from "./campus";
import { evidence } from "./intake-provenance";
import type { Recipe, Site } from "./model";
import { timedRecipe, webLength } from "./recipes";
import { parseProject } from "./storage";
import { weekRoutes } from "./week-routes";

function machine(site: Site, id: string) {
  return site.assets.find((a) => a.id === id)!;
}
function firstRecipe(site: Site, id: string) {
  return machine(site, id).recipes![0];
}
function quantities(recipe: Recipe) {
  return Object.fromEntries(recipe.inputs.map((i) => [i.materialId, i.amount]));
}

describe("machine bills of material", () => {
  it("preserves batch mass and every route while adding only example supplies", () => {
    const source = legacyCampus();
    const snapshot = JSON.stringify(source);
    const site = upgradeBoms(source);
    expect(JSON.stringify(source)).toBe(snapshot);
    expect(upgradeBoms(site)).toEqual(site);
    expect(
      parseProject(JSON.stringify({ ...site, recipeVersion: 6 })),
    ).toMatchObject(site);
    for (const id of ["M1", "M2", "M3"]) {
      const after = machine(site, id);
      machine(source, id).recipes!.forEach((r, i) => {
        const batch = after.recipes![i];
        const kg = (r: Recipe) =>
          r.inputs.reduce((sum, item) => sum + item.amount, 0);
        expect(kg(batch)).toBeCloseTo(kg(r));
        expect(batch.inputs).toHaveLength(7);
        const supplies = batch.inputs.map((item) =>
          site.materials!.find((m) => m.id === item.materialId)!,
        );
        expect(supplies.filter((m) => m.warm > 0).map((m) => m.warm)).toEqual([
          8,
        ]);
      });
    }
    const oven = site.materials!.find((m) => m.id === "base-b")!;
    expect(evidence(oven, "warm").status).toBe("example");
    expect(
      site.materials!.filter((m) => m.spoolLengthM === 3500).map((m) => m.id),
    ).toEqual(["c", "g"]);
    expect(weekRoutes(site).routes).toHaveLength(72);
  });

  it("adds the final clean to unmodified mixer cycles exactly once", () => {
    const source = legacyCampus();
    const upgraded = campusSite();
    const duration = (r: Recipe) => r.phases.reduce((n, p) => n + p.minutes, 0);
    for (const id of ["M1", "M2", "M3"]) {
      const delta = id === "M3" ? 45 : 25;
      expect(duration(firstRecipe(upgraded, id))).toBe(
        duration(firstRecipe(source, id)) + delta,
      );
    }
    const edited = firstRecipe(source, "M1");
    edited.phases[1].minutes += 15;
    expect(firstRecipe(upgradeBoms(source), "M1").phases).toEqual(
      edited.phases,
    );
  });

  it("keeps local edits and never repurposes an unrelated material with the same name or id", () => {
    const source = legacyCampus();
    firstRecipe(source, "M1").inputs[0].amount = 146;
    firstRecipe(source, "F1").inputs[1].amount = 1200;
    source.products[0].steps[0].inputs[0].amount = 152;
    source.materials!.find((m) => m.id === "c")!.spoolLengthM = 2500;
    source.materials!.push({
      ...source.materials![0],
      id: "modifier",
      name: "Verpackungsfolie",
    });
    const site = upgradeBoms(source);
    expect(firstRecipe(site, "M1").inputs).toEqual(
      firstRecipe(source, "M1").inputs,
    );
    expect(site.products[0].steps[0].inputs).toEqual(
      source.products[0].steps[0].inputs,
    );
    expect(quantities(firstRecipe(site, "F1"))).toEqual(
      quantities(firstRecipe(source, "F1")),
    );
    expect(site.materials!.find((m) => m.id === "c")!.spoolLengthM).toBe(2500);
    expect(quantities(firstRecipe(site, "M2"))).toHaveProperty("modifier-2");
    expect(quantities(firstRecipe(site, "F2"))).toHaveProperty("wrap-2");
  });

  it("projects resin by area, paper by length and core plus wrapping by roll without altering the reference", () => {
    const site = upgradeBoms(legacyCampus());
    const film = firstRecipe(site, "F1");
    const projected = projectBom(film, {
      ...film.web!,
      lengthM: 1600,
      widthM: 1.25,
      rolls: 2,
    });
    expect(quantities(projected)).toEqual({
      h1: 160,
      paper: 3200,
      core: 2,
      wrap: 2,
    });
    expect(quantities(film)).toEqual({ h1: 40, paper: 1000, core: 1, wrap: 1 });
    expect(
      projected.inputs.map(
        (i) => i.amount / basisSize(projected.web!, i.basis!),
      ),
    ).toEqual([0.04, 1, 1, 1]);
    expect(webLength(projected)).toBe(3200);
    expect(
      timedRecipe(projected).phases.find((p) => p.name === "Produktion")!
        .minutes,
    ).toBe(128);
  });

  it("consumes both films once in parallel for a tape roll and does not double the running time", () => {
    const tape = firstRecipe(upgradeBoms(legacyCampus()), "T1");
    expect(tape.web).toEqual({
      lengthM: 500,
      widthM: 1,
      minM: 400,
      maxM: 1000,
      rolls: 2,
    });
    const trial = projectBom(tape, { ...tape.web!, lengthM: 800, rolls: 1 });
    expect(quantities(trial)).toEqual({
      "h1-a-upper": 800,
      "h1-a-lower": 800,
      c: 128,
      core: 1,
      wrap: 1,
    });
    expect(webLength(trial)).toBe(800);
    expect(webLength(tape)).toBe(1000);
  });

  it("allows custom recipes and rejects malformed dimensions or ambiguous bases", () => {
    const site = legacyCampus();
    const film = machine(site, "F1");
    const old = firstRecipe(site, "F1");
    expect(validBom(old, film)).toBe(true);
    const recipe = withBom(old, film);
    expect(validBom(recipe, film)).toBe(true);
    expect(validBom(recipe, machine(site, "M1"))).toBe(false);
    expect(validBom({ ...recipe, web: undefined }, film)).toBe(false);
    expect(validBom({ ...recipe, inputs: old.inputs }, film)).toBe(false);
    for (const invalid of [
      { widthM: NaN },
      { widthM: 0 },
      { minM: 1200 },
      { maxM: 800 },
      { rolls: 0.5 },
    ]) {
      expect(
        validBom({ ...recipe, web: { ...recipe.web!, ...invalid } }, film),
      ).toBe(false);
    }
  });
});
