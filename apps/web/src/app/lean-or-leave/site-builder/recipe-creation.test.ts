import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { createAsset } from "./example";
import { qualifyGroup, assignQualification, positionMachine } from "./machines";
import { blankMaterial, saveMaterial } from "./materials";
import { recipeUses, type Site } from "./model";
import {
  createRecipe,
  inputFromMaterial,
  qualifyRecipe,
  transferableRecipes,
} from "./recipe-creation";
import { qualificationGroups } from "./recipe-groups";
import { fillingMaterial, fillingPlan } from "./resin-filling";
import { mixerCycle, withMixerCycle } from "./recipe-scaling";
import { procedureMinutes, procedureRows } from "./mixing-editor";
import { storedRecipe } from "./recipes";
import { parseProject } from "./storage";

const machine = (site: Site, id: string) =>
  site.assets.find((a) => a.id === id)!;
describe("Creating and qualifying equipment recipes", () => {
  it("times the selected output pack on each machine without counting the old filling phase twice", () => {
    const site = campusSite();
    const material = site.materials!.find((m) => m.id === "base")!;
    const start = createRecipe(site, machine(site, "M1"), {
      name: "Timed resin",
      outputId: "h1",
      inputs: [{ ...inputFromMaterial(material), amount: 200 }],
      phases: [
        { name: "Production", minutes: 60 },
        { name: "Fill containers", minutes: 20 },
        { name: "Cleaning", minutes: 10 },
      ],
      filling: { container: "Drum", minutesPerContainer: 4, minutesPerSlot: 3 },
    });
    const output = fillingMaterial(
      start.site,
      machine(start.site, "M1"),
      start.recipe,
    )!;
    const plan = fillingPlan(start.recipe, output, 200)!;
    expect(plan).toMatchObject({
      containers: 3,
      slots: 2,
      lastKg: 40,
      minutes: 18,
    });
    expect(mixerCycle(start.recipe)).toEqual({ minutes: 60, fixed: 0 });
    expect(
      withMixerCycle(start.recipe, 75).phases.map((p) => p.minutes),
    ).toEqual([75, 20, 10]);
    expect(procedureRows(start.recipe, plan).map((p) => p.minutes)).toEqual([
      60, 18, 10,
    ]);
    expect(procedureMinutes(start.recipe, plan)).toBe(88);
    expect(mixerCycle({ ...start.recipe, filling: undefined })?.minutes).toBe(
      80,
    );
    const copy = qualifyRecipe(
      start.site,
      machine(start.site, "M2"),
      machine(start.site, "M1"),
      start.recipe,
    );
    expect(fillingPlan(copy.recipe, output, 300)).toMatchObject({
      containers: 4,
      slots: 2,
      lastKg: 60,
      minutes: 22,
    });
    expect(copy.recipe.filling).not.toBe(start.recipe.filling);
    expect(parseProject(JSON.stringify(copy.site))).toEqual(copy.site);
  });
  it("keeps the fixed batch shortfall on installation and scales it once on qualification", () => {
    const site = campusSite();
    const material = site.materials!.find((m) => m.id === "base")!;
    const start = createRecipe(site, machine(site, "M1"), {
      name: "Small batch",
      outputId: "h1",
      inputs: [{ ...inputFromMaterial(material), amount: 100 }],
      phases: [
        { name: "Feed", minutes: 5, charge: material.id, attendance: "manual" },
        {
          name: "Check",
          minutes: 2,
          attendance: "manual",
          check: { materialId: material.id, shortfall: 1.5, topUpMinutes: 4 },
        },
      ],
    });
    expect(start.recipe.phases[1].check!.shortfall).toBe(1.5);
    const copy = qualifyRecipe(
      start.site,
      machine(start.site, "M2"),
      machine(start.site, "M1"),
      start.recipe,
    );
    expect(copy.recipe.phases[1].check!.shortfall).toBe(4.5);
    expect(start.recipe.phases[1].check!.shortfall).toBe(1.5);
    expect(parseProject(JSON.stringify(copy.site))).toEqual(copy.site);
  });
  it("adds a material and product operation and scales a local copy without changing the source", () => {
    const site = campusSite();
    const raw = {
      ...blankMaterial(),
      name: "Fresh input",
      container: "Box",
      materialType: "raw" as const,
    };
    const output = {
      ...blankMaterial(),
      name: "Custom resin",
      container: "Drum",
      materialType: "wip" as const,
    };
    const draft = saveMaterial(saveMaterial(site, raw), output);
    const m1 = machine(draft, "M1");
    const start = createRecipe(draft, m1, {
      name: "Test blend",
      outputId: output.id,
      minutes: 80,
      inputs: [
        {
          ...inputFromMaterial(site.materials!.find((m) => m.id === "base")!),
          amount: 96,
        },
        { ...inputFromMaterial(raw), amount: 4 },
      ],
    });
    const product = start.site.products.at(-1)!;
    expect(product.steps[0]).toMatchObject({
      outputMaterialId: output.id,
      machines: ["M1"],
    });
    expect(product.links).toEqual([]);
    expect(start.site.materials).toHaveLength(site.materials!.length + 2);
    const moved = qualifyRecipe(
      start.site,
      machine(start.site, "M2"),
      machine(start.site, "M1"),
      start.recipe,
    );
    expect(moved.recipe.inputs.map((i) => i.amount)).toEqual([288, 12]);
    expect(moved.recipe.phases).toEqual(start.recipe.phases);
    expect(moved.site.products.at(-1)!.steps[0].machines).toEqual(["M1", "M2"]);
    expect(
      transferableRecipes(moved.site, machine(moved.site, "M2")).some(
        (t) => t.recipe === start.recipe,
      ),
    ).toBe(false);
    expect(parseProject(JSON.stringify(moved.site))).toEqual(moved.site);
    moved.recipe.inputs[0].amount = 1;
    expect(start.recipe.inputs[0].amount).toBe(96);
  });
  it("allows a new local recipe for an existing operation without material route privileges", () => {
    const site = campusSite();
    const mixer = machine(site, "M1");
    const draft = {
      name: "H4 laboratory trial",
      operation: { productId: "h4-sale", stepId: "resin" },
    };
    const built = createRecipe(site, mixer, draft);
    expect(built.site.products.length).toBe(site.products.length);
    expect(built.recipe.inputs.reduce((n, i) => n + i.amount, 0)).toBeCloseTo(
      mixer.capacity,
    );
    expect(built.site.products.find((p) => p.id === "h4-sale")!.links).toEqual(
      site.products.find((p) => p.id === "h4-sale")!.links,
    );
    expect(() =>
      createRecipe(built.site, machine(built.site, "M1"), draft),
    ).toThrow(/without a recipe/);
    expect(parseProject(JSON.stringify(built.site))).toEqual(built.site);
  });
  it("keeps all newly qualified operations sharing a single copy and scales only web production time", () => {
    const site = campusSite();
    const third = positionMachine(site, {
      ...createAsset("film", site.assets, "F3"),
      capacity: 18,
    })!;
    const expanded = { ...site, assets: [...site.assets, third] };
    const group = qualificationGroups(expanded, third)[0];
    const next = qualifyGroup(expanded, third, group, true);
    const copied = machine(next, "F3").recipes!;
    expect(copied).toHaveLength(1);
    expect(recipeUses(copied[0])).toHaveLength(group.length);
    const src = machine(site, group[0].step.machines[0]);
    const recipe = storedRecipe(src, group[0].product.id, group[0].step.id)!;
    expect(copied[0].inputs).toEqual(recipe.inputs);
    expect(copied[0].web).toEqual(recipe.web);
    expect(copied[0].speedMPerMinute).toBeCloseTo(
      Math.min(1, recipe.speedMPerMinute! / src.capacity) * 18,
    );
    const web = copied[0].web!;
    expect(
      copied[0].phases.find((p) => p.name === "Production")!.minutes,
    ).toBeCloseTo((web.rolls * web.lengthM) / copied[0].speedMPerMinute!);
    expect(copied[0].phases[0]).toEqual(recipe.phases[0]);
    expect(next.products.flatMap((p) => p.links)).toEqual(
      expanded.products.flatMap((p) => p.links),
    );
    expect(parseProject(JSON.stringify(next))).toEqual(next);
  });
  it("preserves individual operation approvals and avoids scaling unknown mass units", () => {
    const site = campusSite();
    const source = machine(site, "M3");
    const original = storedRecipe(source, "h4-sale", "resin")!;
    original.inputs[0].unit = "L";
    const next = assignQualification(
      site,
      "M1",
      "h4-sale",
      "resin",
      "machines",
      true,
    );
    expect(
      storedRecipe(machine(next, "M1"), "h4-sale", "resin")!.inputs,
    ).toEqual(original.inputs);
    expect(parseProject(JSON.stringify(next))).toEqual(next);
  });
});
