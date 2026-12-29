import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { createAsset, emptySite } from "./example";
import {
  materialLinks,
  materialUses,
  releasePaperIssue,
  saveMaterial,
} from "./materials";
import type { Recipe } from "./model";
import { validRecipes } from "./recipes";

describe("material links", () => {
  it("finds linked outputs across shared film recipes without duplicating machine links", () => {
    const site = emptySite();
    const machine = createAsset("film", [], "line");
    const recipe: Recipe = {
      productId: "a",
      stepId: "upper",
      name: "Film A",
      inputs: [],
      phases: [],
      alsoFor: [
        { productId: "a", stepId: "lower" },
        { productId: "b", stepId: "lower" },
      ],
    };
    machine.recipes = [recipe];
    site.assets = [machine];
    site.products = ["a", "b"].map((id) => ({
      id,
      name: "Coating " + id,
      links: [],
      steps: ["upper", "lower"].map((side) => ({
        id: side,
        kind: "film" as const,
        name: "Coating " + id,
        inputs: [],
        phases: [],
        machines: [machine.id],
        rework: [],
        outputMaterialId: side,
      })),
    }));
    const links = materialLinks(site, "lower");
    expect(links.filter((u) => u.recipe)).toMatchObject([
      { recipe: { assetId: "line", productId: "a", stepId: "upper" } },
    ]);
    expect(links.filter((u) => u.base).map((u) => u.base?.name)).toEqual([
      "Coating a",
      "Coating b",
    ]);
    expect(materialUses(site, "lower")).toEqual([
      "Coating a · Coating a",
      "Coating b · Coating b",
    ]);
    machine.recipes[0].inputs = [
      { name: "Lower", materialId: "lower", amount: 1, unit: "m" },
    ];
    expect(materialLinks(site, "lower").filter((u) => u.recipe)).toHaveLength(
      1,
    );
    expect(materialUses(site, "lower")).toHaveLength(3);
  });

  it("requires metres only for the material linked as release paper", () => {
    const site = campusSite();
    const film = site.assets.find(
      (a) =>
        a.kind === "film" &&
        a.recipes?.some((r) => r.bottomPaperId === "paper-lower"),
    )!;
    const paper = site.materials!.find((m) => m.id === "paper-lower")!;
    expect(
      materialLinks(site, paper.id).some((u) => u.recipe?.assetId === film.id),
    ).toBe(true);
    for (const unit of ["kg", "L"]) {
      expect(releasePaperIssue(site, paper.id, unit)).toContain(film.name);
      expect(
        validRecipes(
          film.recipes,
          film,
          saveMaterial(site, { ...paper, unit }),
        ),
      ).toBe(false);
    }
    expect(releasePaperIssue(site, paper.id, " M ")).toBeUndefined();
    expect(releasePaperIssue(site, "paper", "kg")).toBeUndefined();
  });
});
