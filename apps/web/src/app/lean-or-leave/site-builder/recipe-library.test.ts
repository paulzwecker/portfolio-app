import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { blankMaterial, saveMaterial } from "./materials";
import { checkIntake } from "./intake-summary";
import { basesFor, groupBases, saveBase } from "./recipe-library";
import { createRecipe, inputFromMaterial } from "./recipe-creation";
import { parseProject } from "./storage";
import { storedRecipe } from "./recipes";
import { recipeUses } from "./model";
import { emptySite } from "./example";

const raw = {
  ...blankMaterial("raw"),
  name: "Input A",
  container: "Drum",
  minTemperatureC: 0,
};
const output = {
  ...blankMaterial("output"),
  name: "Compound",
  container: "IBC",
};
const formula = {
  name: "Compound A",
  outputId: output.id,
  inputs: [{ ...inputFromMaterial(raw), amount: 90 }],
  phases: [
    { name: "Load oven", minutes: 60 },
    { name: "Mix", minutes: 20, attendance: "manual" as const },
  ],
};
describe("Recipe library", () => {
  it("preserves mixer links by catalog ID and refuses orphan or premature checks", () => {
    const site = { ...emptySite(), materials: [raw, output] };
    const charge = {
      name: "Feed",
      minutes: 3,
      attendance: "manual" as const,
      charge: raw.id,
    };
    const check = {
      name: "Test",
      minutes: 2,
      attendance: "manual" as const,
      check: { materialId: raw.id, shortfall: 1, topUpMinutes: 4 },
    };
    const program = { ...formula, phases: [charge, check] };
    const saved = saveBase(site, "mixer", program);
    const reopened = parseProject(JSON.stringify(saved.site));
    expect(reopened.products[0].steps[0].phases).toEqual(program.phases);
    expect(() =>
      saveBase(site, "mixer", { ...program, phases: [check, charge] }),
    ).toThrow(/before/);
    expect(() => saveBase(site, "mixer", { ...program, inputs: [] })).toThrow(
      /input/,
    );
    expect(() => saveBase(site, "film", program)).toThrow(/mixer/);
  });
  it("round trips a typed base with no machines or demand and recognizes zero as a temperature bound", () => {
    const { site } = saveBase(
      { ...emptySite(), materials: [raw, output] },
      "mixer",
      formula,
    );
    expect(site.products[0].steps[0].machines).toEqual([]);
    expect(basesFor(site, "film")).toEqual([]);
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    expect(
      checkIntake(site).findings.some(
        (f) => f.materialId === raw.id && f.field === "storage",
      ),
    ).toBe(false);
  });
  it("keeps local versions independent while following material IDs and only approving one operation", () => {
    const start = saveBase(
      saveMaterial(saveMaterial(campusSite(), raw), output),
      "mixer",
      formula,
    );
    const assign = (id: string) => start.site.assets.find((a) => a.id === id)!;
    const draft = {
      name: formula.name,
      operation: start.operation,
      scale: false,
    };
    expect(() => createRecipe(start.site, assign("F1"), draft)).toThrow();
    const first = createRecipe(start.site, assign("M1"), draft);
    const second = createRecipe(first.site, assign("M2"), draft);
    first.recipe.inputs[0].amount = 60;
    second.recipe.phases[0].minutes = 150;
    const base = basesFor(second.site, "mixer").at(-1)!;
    expect(base.step).toMatchObject({
      inputs: formula.inputs,
      phases: formula.phases,
      machines: ["M1", "M2"],
    });
    const edited = saveBase(
      second.site,
      "mixer",
      { ...formula, inputs: [{ ...formula.inputs[0], amount: 25 }] },
      base,
    );
    const site = saveMaterial(edited.site, { ...raw, name: "Renamed" });
    const stored = parseProject(JSON.stringify(site));
    expect(basesFor(stored, "mixer").at(-1)!.step.inputs[0]).toMatchObject({
      name: "Renamed",
      amount: 25,
    });
    const { productId, stepId } = start.operation;
    const copy = (id: string) =>
      storedRecipe(
        stored.assets.find((a) => a.id === id)!,
        productId,
        stepId,
      )!;
    expect(copy("M1").inputs[0]).toMatchObject({ name: "Renamed", amount: 60 });
    expect(copy("M2").inputs[0].amount).toBe(90);
    expect(copy("M1").phases[0].minutes).toBe(60);
    expect(copy("M2").phases[0].minutes).toBe(150);
    expect(() => saveBase(edited.site, "mixer", formula, base)).toThrow(
      /changed/,
    );
  });
  it("requires a valid base, keeps scale explicit and never silently replaces inherited settings", () => {
    const site = saveMaterial(saveMaterial(campusSite(), raw), output);
    const mixer = site.assets.find((a) => a.id === "M1")!;
    expect(() => saveBase(site, "mixer", { ...formula, phases: [] })).toThrow(
      /Procedure/,
    );
    const start = saveBase(site, "mixer", {
      ...formula,
      inputs: [{ ...formula.inputs[0], amount: 400 }],
    });
    const draft = { operation: start.operation, name: "A" };
    expect(() =>
      createRecipe(start.site, mixer, { ...draft, scale: false }),
    ).toThrow(/exceeds/);
    expect(
      createRecipe(start.site, mixer, { ...draft, scale: true }).recipe
        .inputs[0].amount,
    ).toBe(mixer.capacity);
    const mixed = saveBase(site, "mixer", {
      ...formula,
      inputs: [
        { ...formula.inputs[0], amount: 400 },
        { name: "Liquid", amount: 5, unit: "L" },
      ],
    });
    expect(() =>
      createRecipe(mixed.site, mixer, {
        ...draft,
        operation: mixed.operation,
        scale: false,
      }),
    ).toThrow(/exceeds/);
    const base = basesFor(start.site, "mixer").at(-1)!;
    base.step.machines.push("M1");
    expect(() => saveBase(start.site, "mixer", formula, base)).toThrow(
      /local recipe/,
    );
  });
  it("keeps the same output on every route when editing and installing a grouped base", () => {
    const site = campusSite();
    const group = groupBases(basesFor(site, "mixer")).find(
      ([row]) => row.step.outputMaterialId === "h1",
    )!;
    const [first, ...others] = group;
    const phases = [
      { name: "Test", minutes: 25, people: 2, attendance: "manual" as const },
    ];
    const draft = {
      name: first.step.name,
      outputId: "h1",
      inputs: first.step.inputs,
      phases,
    };
    const updated = structuredClone(
      saveBase(site, "mixer", draft, first, others).site,
    );
    const machine = updated.assets.find((a) => a.id === "M1")!;
    const original = machine.recipes![0];
    expect(original.phases).not.toEqual(phases);
    machine.recipes = machine.recipes!.filter((r) => r !== original);
    const links = updated.products.map((p) => p.links);
    const copy = createRecipe(updated, machine, {
      operation: original,
      name: draft.name,
      shared: true,
      scale: false,
    });
    expect(copy.recipe.phases).toEqual(phases);
    expect(recipeUses(copy.recipe)).toHaveLength(4);
    expect(copy.site.products.map((p) => p.links)).toEqual(links);
    expect(parseProject(JSON.stringify(copy.site))).toEqual(copy.site);
    const changed = structuredClone(site);
    changed.products.find((p) => p.id === others[0].product.id)!.steps[0].name =
      "Other";
    expect(() => saveBase(changed, "mixer", draft, first, others)).toThrow(
      /changed/,
    );
  });
  it("rejects fractional, out-of-range and contradictory crew sizes", () => {
    const site = saveMaterial(saveMaterial(campusSite(), raw), output);
    for (const people of [-1, 1.5, 31, 0]) {
      expect(() =>
        saveBase(site, "mixer", {
          ...formula,
          phases: [{ ...formula.phases[1], people }],
        }),
      ).toThrow(/Procedure/);
    }
    const phase = site.assets.find((a) => a.kind === "mixer")!.recipes![0]
      .phases[0];
    Object.assign(phase, { attendance: "automatic", people: 1 });
    expect(() => parseProject(JSON.stringify(site))).toThrow();
  });
  it("summarises repeated routes but preserves each operation identity", () => {
    const all = basesFor(campusSite(), "mixer");
    const groups = groupBases(all);
    expect(groups.length).toBeLessThan(all.length);
    expect(
      groups
        .flat()
        .map((r) => r.key)
        .sort(),
    ).toEqual(all.map((r) => r.key).sort());
  });
});
