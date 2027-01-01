import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { assistantTargets, applyAssistant } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  remainingProposals,
  reviewProposals,
  sharedTargets,
} from "./assistant-review";
import { editProposal } from "./assistant-input";
import { directLookup } from "./assistant-lookup";
import { draftRows } from "./assistant-lookup-draft";
import type { ObjectChange } from "./assistant-types";
import { readCell, writeCell, matrixAxes } from "./changeovers";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import type { Site } from "./model";
import { createRecipe, inputFromMaterial } from "./recipe-creation";
import { parseProject } from "./storage";
import { werkSite } from "./werk-v7";

const edit = (
  fields: Record<string, string>,
  id = "equipment:M1",
): ObjectChange => ({
  id,
  fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
  reason: "Review selected operation",
  assumption: false,
});
const initial = (): Site => ({
  ...emptySite(),
  assets: [
    createAsset("mixer", [], "M1"),
    { ...createAsset("mixer", [], "M2"), x: 80, name: "M2" },
  ],
  materials: ["Base", "Product", "Additive"].map((name) => ({
    ...blankMaterial(name),
    name,
    unit: "kg",
    container: "Drum",
    quantity: 25,
  })),
});
const recipe = edit({
  recipe: "new",
  recipeName: "Blend",
  recipeOutput: "material:Product",
  ingredient: "material:Base",
  amount: "25",
  phaseMinutes: "90",
});
function review(site: Site, ...changes: ObjectChange[]) {
  const targets = assistantTargets(site);
  const validated = assistantReply(
    { reply: "Review", questions: [], changes },
    targets,
  );
  return previewChanges(site, targets, validated.changes);
}
function apply(site: Site, ...changes: ObjectChange[]) {
  const before = JSON.stringify(site);
  const proposals = review(site, ...changes);
  expect(proposals).toHaveLength(changes.length);
  const result = acceptChanges(site, proposals);
  expect(JSON.stringify(site)).toEqual(before);
  return parseProject(JSON.stringify(result));
}

describe("Equipment · nested assistant operations", () => {
  it("reviews filling against the output material and protects the preview until acceptance", () => {
    const site = apply(initial(), recipe);
    const output = site.materials!.find((m) => m.id === "Product")!;
    output.packVariants = [
      { container: "Small drum", quantity: 10, containersPerSlot: 2 },
    ];
    const stored = site.assets[0].recipes![0];
    stored.packaging = { kind: "moulds", kgPerBox: 15 };
    stored.phases.push(
      { name: "Fill containers", minutes: 58 },
      { name: "Cleaning", minutes: 5 },
    );
    const configure = edit({
      recipe: "Blend",
      fillPack: "Small drum",
      minutesPerContainer: "3",
      minutesPerSlot: "2",
    });
    const [proposal] = review(site, configure);
    expect(proposal.review.after).toContain(
      "3 containers on 2 slots · last 5 kg · 13 min filling",
    );
    expect(proposal.review.after).toContain(
      "5 min cleaning after final pickup",
    );
    expect(proposal.review.after).not.toContain("58 min");
    expect(proposal.references.map((r) => r.id)).toContain("material:Product");
    const linked = review(
      site,
      configure,
      edit({ pack: "P2", quantity: "20" }, "material:Product"),
    );
    expect(linked[0].review.after).toContain(
      "2 containers on 1 slot · last 5 kg · 8 min filling",
    );
    expect(() => acceptChanges(site, [linked[0]])).toThrow(/preview changed/);
    expect(
      acceptChanges(site, linked).materials![1].packVariants![0].quantity,
    ).toBe(20);
    const concurrent = structuredClone(site);
    concurrent.materials![1].packVariants![0].quantity = 20;
    expect(
      reviewProposals(assistantTargets(concurrent), [proposal])[0].conflict,
    ).toBeTruthy();
    const adjusted = editProposal(
      site,
      assistantTargets(site),
      [proposal],
      configure.id,
      { minutesPerContainer: "4", minutesPerSlot: "0", fillPack: undefined },
    );
    expect(adjusted[0].review.after).toContain("Material default");
    const changed = acceptChanges(site, adjusted);
    expect(changed.assets[0].recipes![0].filling).toEqual({
      minutesPerContainer: 4,
      minutesPerSlot: 0,
    });
    const saved = apply(site, configure);
    expect(saved.assets[0].recipes![0].filling).toEqual({
      container: "Small drum",
      minutesPerContainer: 3,
      minutesPerSlot: 2,
    });
    expect(saved.assets[0].recipes![0].packaging).toBeUndefined();
    expect(saved.materials).toEqual(site.materials);
    const shared = sharedTargets(
      assistantTargets(saved),
      [],
      "M1",
      undefined,
      undefined,
      "Ändere die Abfüllung für Blend",
      "Equipment",
    );
    expect(shared.find((t) => t.id === "equipment:M1")?.current).toContain(
      "13 min filling",
    );
    expect(shared.find((t) => t.id === "material:Product")?.current).toContain(
      "Small drum",
    );
    expect(draftRows(saved, directLookup("Show recipes")!)[0]).toContain(
      "Fill containers timed by pack",
    );
    for (const [field, value] of Object.entries({
      phaseMinutes: "5",
      phaseName: "Pour",
      removePhase: "yes",
    }))
      expect(() =>
        review(
          saved,
          edit({ recipe: "Blend", phase: "Fill containers", [field]: value }),
        ),
      ).toThrow(/timed Fill phase/);
    expect(() =>
      review(
        saved,
        edit({ pack: "P2", packRemove: "yes" }, "material:Product"),
      ),
    ).toThrow();
    const off = apply(saved, edit({ recipe: "Blend", removeFilling: "yes" }));
    expect(off.assets[0].recipes![0].filling).toBeUndefined();
    expect(off.assets[0].recipes![0].phases).toEqual(stored.phases);
  });
  it("rejects ambiguous packs, guessed removals and incomplete filling instructions", () => {
    const site = apply(initial(), recipe);
    site.materials![1].packVariants = [{ container: "Drum", quantity: 15 }];
    const times = {
      recipe: "Blend",
      minutesPerSlot: "1",
      minutesPerContainer: "3",
    };
    for (const change of [
      edit({ ...times, fillPack: "Missing" }),
      edit({ ...times, fillPack: "Drum" }),
      edit({ ...times, minutesPerSlot: "-2" }),
      edit({ ...times, minutesPerSlot: "1.5" }),
      edit({ ...times, minutesPerContainer: "0" }),
      edit({ ...times, minutesPerContainer: "10081" }),
      edit({ ...times, phase: "Production", phaseMinutes: "4" }),
      edit({ recipe: "Blend", fillPack: "Drum" }),
      edit({ recipe: "Blend", minutesPerContainer: "2" }),
    ])
      expect(() => review(site, change)).toThrow();
    const enabled = apply(site, edit(times));
    expect(() =>
      review(enabled, {
        ...edit({ recipe: "Blend", removeFilling: "yes" }),
        assumption: true,
      }),
    ).toThrow();
  });
  it("binds every quantity to its ingredient and rejects incomplete or duplicate BOMs", () => {
    const site = initial();
    const create = (ingredient: string, amount: string) =>
      edit({
        recipe: "new",
        recipeName: "Complete",
        recipeOutput: "material:Product",
        ingredient,
        amount,
        phaseMinutes: "90",
      });
    const inputs = "material:Base, material:Additive";
    const saved = apply(site, create(inputs, "25; 1,5"));
    expect(saved.assets[0].recipes![0].inputs).toMatchObject([
      { materialId: "Base", amount: 25 },
      { materialId: "Additive", amount: 1.5 },
    ]);
    for (const change of [
      create(inputs, "25"),
      create(inputs, "25;-2"),
      create("material:Base,material:Base", "12;13"),
      create(inputs + ",material:Product", "25;3;2"),
    ])
      expect(() => review(site, change)).toThrow();
  });
  it("uses the manual recipe workflow, preserves local IDs, and leaves library and machine copies independent", () => {
    const site = initial();
    const [proposal] = review(site, recipe);
    expect(proposal.review.after).toContain("Output Product");
    const approved = acceptChanges(site, [proposal]);
    const manual = createRecipe(site, site.assets[0], {
      name: "Blend",
      outputId: "Product",
      inputs: [{ ...inputFromMaterial(site.materials![0]), amount: 25 }],
      minutes: 90,
    });
    const actual = approved.assets[0].recipes![0];
    expect(actual).toEqual(proposal.previewAsset!.recipes![0]);
    expect(actual).toEqual({
      ...manual.recipe,
      productId: actual.productId,
      stepId: actual.stepId,
    });
    const site2 = apply(
      approved,
      edit({
        recipe: "Blend",
        ingredient: "material:Additive",
        amount: "2.5",
        phase: "new",
        phaseName: "Charge",
        phaseMinutes: "10",
        phaseMode: "manual",
        phasePeople: "2",
      }),
    );
    expect(site2.assets[0].recipes![0]).toMatchObject({
      inputs: [{ amount: 25 }, { amount: 2.5 }],
      phases: [
        { minutes: 90 },
        { name: "Charge", minutes: 10, people: 2, attendance: "manual" },
      ],
    });
    expect(site2.products[0].steps[0].phases).toHaveLength(1);
    const copied = apply(
      site2,
      edit({ recipe: "Blend", recipeSource: "equipment:M1" }, "equipment:M2"),
    );
    expect(copied.products[0].steps[0].machines).toEqual(["M1", "M2"]);
    const trimmed = apply(
      apply(
        copied,
        edit({
          recipe: "Blend",
          ingredient: "material:Additive",
          removeInput: "yes",
        }),
      ),
      edit({ recipe: "Blend", phase: "Charge", removePhase: "yes" }),
    );
    expect(trimmed.assets[0].recipes![0].inputs).toHaveLength(1);
    expect(trimmed.assets[1].recipes![0].inputs).toHaveLength(2);
    const removed = apply(
      trimmed,
      edit({ recipe: "Blend", removeRecipe: "yes" }),
    );
    expect(removed.assets[0].recipes).toHaveLength(0);
    expect(removed.products[0].steps[0].machines).toEqual(["M2"]);
    expect(removed.assets[1].recipes).toEqual(trimmed.assets[1].recipes);
  });
  it("adds a weighed ingredient before automatic mixing and checks it without changing the BOM", () => {
    const site = apply(initial(), recipe);
    const auto = apply(
      site,
      edit({ recipe: "Blend", phase: "Production", phaseMode: "automatic" }),
    );
    const charged = apply(
      auto,
      edit({
        recipe: "Blend",
        phase: "new",
        phaseName: "Pour",
        phaseMinutes: "4",
        phaseCharge: "material:Base",
        phasePosition: "1",
      }),
    );
    const verify = edit({
      recipe: "Blend",
      phase: "new",
      phaseName: "Confirm",
      phaseMinutes: "2",
      phaseCheck: "material:Base",
      shortfall: "0,25",
      topUpMinutes: "3",
      phaseMode: "continuous",
    });
    const [proposal] = review(charged, verify);
    expect(proposal.review.after).toContain("Charge Base");
    expect(proposal.review.after).toContain(
      "Check Base · 0.25 kg shortfall · 3 min top-up if short · 2 min recheck",
    );
    const saved = apply(charged, verify);
    const stored = saved.assets[0].recipes![0];
    expect(stored.inputs).toEqual(site.assets[0].recipes![0].inputs);
    expect(stored.phases).toMatchObject([
      { name: "Pour", attendance: "manual", charge: "Base" },
      { name: "Production", attendance: "automatic", people: 0 },
      {
        name: "Confirm",
        attendance: "continuous",
        check: { materialId: "Base", shortfall: 0.25, topUpMinutes: 3 },
      },
    ]);
    const result = draftRows(saved, directLookup("Show recipes")!);
    expect(result[0]).toContain("Check Base · 0.25 kg shortfall");
    const shared = sharedTargets(
      assistantTargets(saved),
      [],
      saved.assets[0].id,
      undefined,
      undefined,
      "Ändere die Nachdosierung für Rezept Blend",
      "Equipment",
    );
    expect(shared.find((t) => t.id === "equipment:M1")?.current).toContain(
      "3 min top-up if short",
    );
    expect(shared.some((t) => t.id === "material:Base")).toBe(true);
    const updated = editProposal(
      charged,
      assistantTargets(charged),
      [proposal],
      verify.id,
      { shortfall: "0", phasePosition: "2" },
    );
    const passed = acceptChanges(charged, updated);
    expect(passed.assets[0].recipes![0].phases[1].check?.shortfall).toBe(0);
    expect(updated[0].review.after).not.toContain("min recheck");
    const noCheck = apply(
      saved,
      edit({ recipe: "Blend", phase: "Confirm", phaseCheck: "none" }),
    );
    const removed = apply(
      noCheck,
      edit({
        recipe: "Blend",
        phase: "Pour",
        phaseCharge: "none",
        phasePosition: "3",
      }),
    );
    expect(removed.assets[0].recipes![0].phases.map((p) => p.name)).toEqual([
      "Production",
      "Confirm",
      "Pour",
    ]);
    expect(
      removed.assets[0].recipes![0].phases.some((p) => p.charge || p.check),
    ).toBe(false);
  });

  it("rejects unsafe, incomplete and out-of-order mixer changes", () => {
    const site = apply(initial(), recipe);
    const step = (phase: string, fields: Record<string, string>) =>
      edit({ recipe: "Blend", phase, ...fields });
    const dose = "material:Base";
    const charged = apply(site, step("Production", { phaseCharge: dose }));
    const check = {
      phaseName: "Confirm",
      phaseMinutes: "2",
      phaseCheck: dose,
      shortfall: "1",
      topUpMinutes: "2",
    };
    for (const change of [
      step("new", { ...check, phasePosition: "1" }),
      step("new", { ...check, phaseMode: "automatic" }),
      step("new", { ...check, phaseCharge: dose }),
      step("new", { ...check, topUpMinutes: "0" }),
      step("new", { ...check, shortfall: "25" }),
      step("new", { ...check, phaseCheck: "material:Additive" }),
      step("Production", { phasePosition: "2" }),
      step("Production", { phasePeople: "0" }),
      step("Production", { phaseCharge: "equipment:M2" }),
      step("Production", { phaseCharge: "material:Additive" }),
      step("Production", { shortfall: "1" }),
      step("Production", { phaseCheck: dose }),
      step("new", {
        phaseName: "Duplicate",
        phaseMinutes: "1",
        phaseCharge: dose,
      }),
      { ...step("Production", { phaseCharge: "none" }), assumption: true },
      edit({ recipe: "Blend", ingredient: dose, removeInput: "yes" }),
    ])
      expect(() => review(charged, change)).toThrow();
    const verified = apply(charged, step("new", check));
    expect(() =>
      review(verified, step("Production", { phasePosition: "2" })),
    ).toThrow();
    expect(() =>
      review(verified, step("Production", { phaseCharge: "none" })),
    ).toThrow();
    const concurrent = structuredClone(charged);
    const [proposal] = review(charged, step("new", check));
    concurrent.assets[0].recipes![0].inputs[0].amount = 0.5;
    expect(() => acceptChanges(concurrent, [proposal])).toThrow();
  });
  it("can accept the new material first without changing the recipe identity", () => {
    const site = initial();
    const [blend, added] = review(
      site,
      {
        ...recipe,
        fields: recipe.fields.map((f) =>
          f.key === "ingredient" ? { ...f, value: "create:material:1" } : f,
        ),
      },
      edit(
        { name: "Filler", unit: "kg", quantity: "50", container: "Box" },
        "create:material:1",
      ),
    );
    expect(() => acceptChanges(site, [blend])).toThrow();
    const updated = acceptChanges(site, [added]);
    const rest = remainingProposals([blend, added], [added], updated, site);
    expect(
      reviewProposals(assistantTargets(updated), rest)[0].conflict,
    ).toBeUndefined();
    const final = acceptChanges(updated, rest);
    expect(final.assets[0].recipes).toEqual(blend.previewAsset!.recipes);
  });
  it("corrects a preview and catches a concurrent change to an individual phase", () => {
    const site = apply(initial(), recipe);
    const cat = assistantTargets(site);
    const change = edit({
      recipe: "Blend",
      phase: "Production",
      phaseMinutes: "85",
    });
    const proposals = review(site, change);
    const corrected = editProposal(site, cat, proposals, change.id, {
      phaseMinutes: "80",
    });
    expect(
      acceptChanges(site, corrected).assets[0].recipes![0].phases[0].minutes,
    ).toBe(80);
    const concurrent = structuredClone(site);
    concurrent.assets[0].recipes![0].phases[0].minutes = 110;
    expect(() => acceptChanges(concurrent, corrected)).toThrow(/changed/);
    const resin = apply(site, edit({ resinSystem: "H9" }, "material:Product"));
    expect(resin.materials![1].resinSystem).toBe("H9");
    expect(() =>
      review(site, edit({ resinSystem: "H9" }, "material:Base")),
    ).toThrow();
  });
  it("preserves direction, paired times, explicit zero and missing cells in the changeover matrix", () => {
    const site = werkSite();
    const a = site.assets.find((a) => a.id === "M1")!;
    const [from, to] = matrixAxes(site, a, "cleaning");
    const direction = { from, to, people: a.crew };
    const matrix = {
      changeFrom: from,
      changeTo: to,
      changePeople: String(a.crew),
      activity: "cleaning",
    };
    const proposed = edit({ ...matrix, changeMinutes: "0" });
    const [p] = review(site, proposed);
    expect(p.review.after).toContain(from + " → " + to);
    expect(p.review.after).toContain("0 min");
    const manual = { ...a, ...writeCell(a, "cleaning", direction, 0) };
    const roundtrip = apply(site, proposed);
    const actual = roundtrip.assets.find((a) => a.id === "M1")!;
    expect(actual.changeovers).toEqual(manual.changeovers);
    expect(actual.changeEvents).toEqual(manual.changeEvents);
    const missing = apply(
      roundtrip,
      edit({ ...matrix, changeMinutes: "none" }),
    );
    const machine = missing.assets.find((a) => a.id === "M1")!;
    expect(readCell(machine, "cleaning", direction)).toBeUndefined();
    expect(readCell(machine, "setup", direction)).toBe(
      readCell(a, "setup", direction),
    );
    expect(() => acceptChanges(missing, [p])).toThrow();
  });
  it("resolves fibre cells by the same unique axis labels shown in Equipment", () => {
    const site = werkSite();
    const tape = site.assets.find((a) => a.id === "T1")!;
    const direction = { from: "c", to: "g", people: tape.crew };
    const reverse = { ...direction, from: "g", to: "c" };
    const change = edit(
      {
        activity: "fibre",
        changeFrom: "Carbon fibre",
        changeTo: "Glass fibre",
        changePeople: String(tape.crew),
        changeMinutes: "17.5",
      },
      "equipment:T1",
    );
    const [proposal] = review(site, change);
    expect(proposal.review.after).toContain("Carbon fibre → Glass fibre");
    expect(proposal.review.after).toContain("17.5 min");
    const updated = apply(site, change).assets.find((a) => a.id === "T1")!;
    expect(readCell(updated, "fibre", direction)).toBe(17.5);
    expect(readCell(updated, "fibre", reverse)).toBe(
      readCell(tape, "fibre", reverse),
    );
    tape.changeEvents!.times.push({
      activity: "fibre",
      ...direction,
      from: "Carbon fibre",
      minutes: 25,
    });
    expect(() => review(site, change)).toThrow(/unique/);
  });
  it("checks the selected resin crew against the completed batch, in either order", () => {
    const site = werkSite();
    const crew = {
      id: "resinCleaningCrew:M2",
      values: [3],
      reason: "Confirm crew",
      assumption: false,
    };
    const cell = {
      activity: "cleaning",
      changeFrom: "H1",
      changeTo: "H2",
      changePeople: "3",
    };
    const remove = edit({ ...cell, changeMinutes: "none" }, "equipment:M2");
    for (const changes of [
      [crew, remove],
      [remove, crew],
    ])
      expect(() => applyAssistant(site, changes)).toThrow(/cleaning times/);
    const update = edit({ ...cell, changeMinutes: "40" }, "equipment:M2");
    const incomplete = applyAssistant(site, [remove]);
    expect(() => applyAssistant(incomplete, [crew])).toThrow(/cleaning times/);
    const result = applyAssistant(incomplete, [crew, update]);
    const machine = result.assets.find((a) => a.id === "M2")!;
    expect(machine.changeEvents?.resinCleaningCrew).toBe(3);
    expect(
      readCell(machine, "cleaning", { from: "H1", to: "H2", people: 3 }),
    ).toBe(40);
  });
  it("recalculates the film reference run and timing without mutating other recipes", () => {
    const site = werkSite();
    const before = site.assets.find((a) => a.id === "F1")!.recipes![0];
    const web = before.web!;
    const next = apply(
      site,
      edit(
        { recipe: before.name, rolls: String(web.rolls + 1), webSpeed: "10" },
        "equipment:F1",
      ),
    );
    const after = next.assets.find((a) => a.id === "F1")!.recipes![0];
    expect(after.web!.rolls).toEqual(web.rolls + 1);
    expect(after.inputs[0].amount).toBeCloseTo(
      (before.inputs[0].amount * (web.rolls + 1)) / web.rolls,
    );
    expect(after.speedMPerMinute).toBe(10);
    expect(next.assets.find((a) => a.id === "F2")!.recipes).toEqual(
      site.assets.find((a) => a.id === "F2")!.recipes,
    );
  });
  it("rejects incomplete or ambiguous nested edits, unapproved removals and oversize batches", () => {
    const site = apply(initial(), recipe);
    for (const change of [
      edit({ recipe: "unknown", recipeName: "New label" }),
      edit({
        recipe: "Blend",
        phase: "new",
        phaseName: "new",
        phaseMinutes: "2",
      }),
      edit({ recipe: "Blend", phase: "Production", removePhase: "yes" }),
      edit({ recipe: "Blend", ingredient: "material:Base", amount: "999999" }),
      edit({ recipe: "Blend", phase: "Production", phaseMinutes: "-10" }),
      edit({ recipe: "Blend", ingredient: "equipment:M2", amount: "5" }),
      edit({ recipe: "Blend", phase: "Production", crew: "5" }),
      { ...edit({ recipe: "Blend", removeRecipe: "yes" }), assumption: true },
      edit({ activity: "fibre", timing: "extra" }),
      edit({
        changeFrom: "invented",
        changeTo: "H2",
        activity: "setup",
        changePeople: "1",
        changeMinutes: "3",
      }),
    ])
      expect(() => applyAssistant(site, [change])).toThrow();
  });
});
