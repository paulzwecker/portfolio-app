import { setupGaps } from "./assistant-gaps";
import { checkIntake } from "./intake-summary";
import { describe, expect, it } from "vitest";
import { previewReply } from "./assistant-local";
import { conversationStarters } from "./assistant-starters";
import { matchExisting } from "./assistant-master-data";
import { assistantTargets } from "./assistant-model";
import { editProposal } from "./assistant-input";
import {
  acceptChanges,
  remainingProposals,
  reviewProposals,
  reviseProposals,
  sharedTargets,
} from "./assistant-review";
import { sketchExample } from "./assistant-sketch-example";
import { targetId, type ObjectChange } from "./assistant-types";
import { createAsset, emptySite } from "./example";
import { evidence } from "./intake-provenance";
import type { Site } from "./model";
import { parseProject } from "./storage";
import { werkSite } from "./werk-v7";

const targets = (site: Site) => sharedTargets(assistantTargets(site), []);
const suggestions = (site: Site, id?: string) =>
  conversationStarters(site, targets(site), id, true);
const choose = (site: Site, kind: string) =>
  previewReply({
    message: suggestions(site).find((s) => s.kind === kind)!.message,
    targets: targets(site),
    context: "Plant map",
    history: [],
  });
function preview(site: Site, changes: ObjectChange[]) {
  return reviseProposals(
    site,
    assistantTargets(site),
    [],
    matchExisting(site, targets(site), changes),
  );
}
function sketch() {
  const site = emptySite();
  const response = sketchExample(
    "60 m",
    "How wide is the mixing hall in metres?",
  )!;
  return acceptChanges(site, preview(site, response.changes));
}
const object = (id: string, fields: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
  reason: "Recorded package label",
  assumption: false,
});

describe("Contextual assistant prompts", () => {
  it("uses the first machine, not a hall or store, to switch to setup questions", () => {
    const site = emptySite();
    expect(suggestions(site).map((s) => s.title)).toEqual([
      "Add first machine",
      "Sketch a mixing hall",
    ]);
    site.assets.push(createAsset("hall", [], "hall"));
    expect(suggestions(site).map((s) => s.title)).toEqual([
      "Add first machine",
      "Plan a room",
    ]);
    const next = reviseProposals(
      site,
      assistantTargets(site),
      [],
      choose(site, "add").changes,
    );
    expect(next[0].review.note).toMatch(/capacity and crew/);
    const added = acceptChanges(site, next);
    expect(suggestions(added).map((s) => s.title)).toEqual([
      "Add another machine",
      "Check equipment details",
      "Set up a recipe",
      "Set up changeovers",
    ]);
    expect(choose(added, "details").reply).toContain("M1");
    expect(choose(added, "recipe").reply).toContain("Recipes & BOM");
    expect(choose(added, "matrix").reply).toContain("Changeover matrix");
    expect(suggestions(added)[0].message).toContain("M2");
    expect(suggestions(site)[0].message).toContain("M1");
  });
  it.each(["Lab mixer", "Goods receipt mixer"])(
    "keeps the equipment prompt scoped to %s",
    (name) => {
      const site = sketch();
      site.assets.find((a) => a.kind === "mixer")!.name = name;
      const result = choose(site, "details");
      expect(result.reply).toContain(name);
      expect(result.simulation).toBeUndefined();
    },
  );

  it("respects the selected machine, setup state and consent in a connected plant", () => {
    const site = werkSite();
    const mixer = site.assets.find((a) => a.id === "M2")!;
    mixer.name = "Private station";
    const local = suggestions(site, mixer.id);
    expect(local.find((s) => s.kind === "recipe")?.title).toBe(
      "Review recipes",
    );
    expect(local.find((s) => s.kind === "matrix")?.title).toBe(
      "Review changeovers",
    );
    expect(local.find((s) => s.kind === "details")?.message).toContain(
      mixer.name,
    );
    const owner = conversationStarters(site, targets(site), mixer.id);
    expect(owner.map((s) => s.message).join(" ")).not.toContain(mixer.name);
    expect(owner.find((s) => s.kind === "details")?.message).toContain(
      "selected machine",
    );
    expect(
      targets(werkSite()).some(
        (t) =>
          t.id.startsWith("cycle:M2:") && t.label.includes(" · Resin H1 · "),
      ),
    ).toBe(true);
  });
});

describe("Master data proposals", () => {
  it("reuses exact visible objects, rewrites dependent links and refuses hidden or incompatible matches", () => {
    const site = sketch();
    const m = site.assets.find((a) => a.kind === "mixer")!;
    const existing = targetId("equipment", m.id);
    const duplicate = object("create:equipment:1", {
      kind: "mixer",
      name: " m1 ",
      capacity: "250",
    });
    const batch = [
      object("create:operator:1", { shift: "late", skills: duplicate.id }),
      duplicate,
    ];
    const proposals = preview(site, batch);
    expect(proposals[1].source.id).toBe(existing);
    expect(proposals[1].review.reason).toMatch(/Matched existing/);
    const next = acceptChanges(site, proposals);
    expect(next.assets).toHaveLength(6);
    expect(next.assets.find((a) => a.id === m.id)).toMatchObject({
      name: "M1",
      capacity: 250,
    });
    expect(next.people[0].skills).toEqual([m.id]);
    expect(() =>
      matchExisting(
        site,
        targets(site).filter((t) => t.id !== existing),
        batch,
      ),
    ).toThrow(/existing entry/);
    expect(() =>
      preview(site, [object(duplicate.id, { kind: "film", name: "M1" })]),
    ).toThrow(/type/);
  });
  it("matches the same named delivery without changing its role or creating another buffer", () => {
    const site = sketch();
    const delivery = site.assets.find((a) => a.storage?.mode === "inbound")!;
    const duplicate = (kind: string) =>
      object("create:location:1", { kind, name: delivery.name, capacity: "9" });
    const changes = preview(site, [duplicate("inbound")]);
    expect(changes[0].source.id).toBe(targetId("location", delivery.id));
    const updated = acceptChanges(site, changes);
    expect(updated.assets).toHaveLength(site.assets.length);
    expect(updated.assets.find((a) => a.id === delivery.id)).toMatchObject({
      kind: "buffer",
      storage: { mode: "inbound" },
      capacity: 9,
      place: delivery.place,
    });
    expect(() => preview(site, [duplicate("outbound")])).toThrow(/type/);
  });
  it("stages two inputs, resin and links, holds kg conflicts for correction and supports partial acceptance", () => {
    const site = sketch();
    const catalogue = assistantTargets(site);
    const example = choose(site, "materials");
    expect(example.changes).toHaveLength(5);
    const changes = example.changes as ObjectChange[];
    changes[1].fields.find((f) => f.key === "unit")!.value = "L";
    const initial = preview(site, changes);
    expect(initial[0].review.assumption).toBe(true);
    expect(initial[1].review.inputError).toContain("requires kg");
    expect(
      initial.find((p) => p.previewAsset?.storage?.mode === "inbound")?.review
        .inputError,
    ).toContain("requires kg");
    expect(() => acceptChanges(site, [initial[1]])).toThrow(/Correct/);
    expect(() => acceptChanges(site, initial)).toThrow(/Correct/);
    const invalid = editProposal(
      site,
      catalogue,
      initial,
      initial[1].source.id,
      { quantity: "30" },
    );
    expect(reviewProposals(catalogue, invalid)[1].inputError).toContain(
      "requires kg",
    );
    const corrected = editProposal(
      site,
      catalogue,
      invalid,
      initial[1].source.id,
      { unit: "kg" },
    );
    const first = acceptChanges(site, [corrected[0]]);
    const rest = remainingProposals(corrected, [corrected[0]], first, site);
    const approved = parseProject(JSON.stringify(acceptChanges(first, rest)));
    expect(approved.materials).toHaveLength(3);
    const [base, hardener, resin] = approved.materials!;
    expect(hardener).toMatchObject({ unit: "kg", quantity: 30 });
    expect(evidence(base, "quantity").status).toBe("estimated");
    expect(
      approved.assets.find((a) => a.kind === "room")?.place,
    ).toBeUndefined();
    const delivery = approved.assets.find(
      (a) => a.storage?.mode === "inbound",
    )!;
    expect(delivery.place?.materialIds).toEqual([base.id, hardener.id]);
    expect(
      approved.assets.find((a) => a.storage?.mode === "outbound")?.place
        ?.materialId,
    ).toBe(resin.id);
    expect(suggestions(approved).some((s) => s.kind === "materials")).toBe(
      false,
    );
    const deliveryId = targetId("location", delivery.id);
    const replace = preview(approved, [
      object(deliveryId, { material: targetId("material", base.id) }),
    ]);
    expect(replace[0].review.note).toContain(
      "removes Hardener from M1 delivery",
    );
    expect(approved.products).toEqual([]);
    expect(site.materials).toBeUndefined();
  });
  it("rechecks remaining links after deciding existing entries individually", () => {
    const site = sketch();
    const [base] = choose(site, "materials").changes as ObjectChange[];
    const withBase = acceptChanges(site, preview(site, [base]));
    const delivery = targetId(
      "location",
      withBase.assets.find((a) => a.storage?.mode === "inbound")!.id,
    );
    const material = targetId("material", withBase.materials![0].id);
    const links = object(delivery, { material });
    const invalid = preview(withBase, [object(material, { unit: "L" }), links]);
    expect(invalid[0].review.inputError).toContain("requires kg");
    const free = remainingProposals(invalid, [invalid[1]], undefined, withBase);
    expect(free[0].review.inputError).toBeUndefined();
    const correction = preview(withBase, [
      object(material, { quantity: "55" }),
      links,
    ]);
    const first = acceptChanges(withBase, [correction[0]]);
    const rest = remainingProposals(
      correction,
      [correction[0]],
      first,
      withBase,
    );
    const final = acceptChanges(first, rest);
    expect(final.materials![0].quantity).toBe(55);
    expect(
      final.assets.find((a) => a.storage?.mode === "inbound")?.place
        ?.materialId,
    ).toBe(final.materials![0].id);
  });
  it("rejects duplicate material links, invalid store machines and shared Kanban assignments", () => {
    const site = sketch();
    const [base, hardener] = choose(site, "materials")
      .changes as ObjectChange[];
    const placeId = targetId(
      "location",
      site.assets.find((a) => a.kind === "room")!.id,
    );
    const machine = targetId(
      "equipment",
      site.assets.find((a) => a.kind === "mixer")!.id,
    );
    const delivery = site.assets.find((a) => a.storage?.mode === "inbound")!;
    expect(() =>
      preview(site, [base, object(placeId, { material: base.id })]),
    ).toThrow(/room conditions/);
    expect(() =>
      preview(site, [
        base,
        object(targetId("location", delivery.id), {
          material: base.id + "," + base.id,
        }),
      ]),
    ).toThrow();
    expect(() => preview(site, [object(placeId, { machine })])).toThrow();
    expect(() =>
      preview(site, [
        base,
        hardener,
        object("create:location:1", {
          name: "Bin",
          kind: "kanban",
          material: base.id + "," + hardener.id,
        }),
      ]),
    ).toThrow(/one material/);
  });
});

describe("Current editor and local setup gaps", () => {
  it("uses the current machine, tab and catalogue without pre-filling private text", () => {
    const site = werkSite();
    const mixer = createAsset("mixer", site.assets, "new-mixer");
    mixer.name = "Confidential line";
    site.assets.push(mixer);
    const selection = targets(site);
    const forTab = (tab: string) =>
      conversationStarters(site, selection, mixer.id, false, "Equipment", tab);
    expect(forTab("Recipes & BOM")[0]).toMatchObject({
      kind: "recipe",
      detail: mixer.name,
    });
    expect(forTab("Changeover matrix")[0]).toMatchObject({
      kind: "matrix",
      detail: mixer.name,
    });
    expect(forTab("Add equipment")[0].title).toBe("Define equipment");
    expect(
      forTab("Recipes & BOM")
        .map((p) => p.message)
        .join(" "),
    ).not.toContain(mixer.name);
    expect(
      conversationStarters(site, selection, undefined, false, "Plant map").map(
        (p) => p.kind,
      ),
    ).toContain("add");
    expect(
      conversationStarters(site, selection, undefined, false, "Plant map").map(
        (p) => p.kind,
      ),
    ).not.toContain("recipe");
    const findings = checkIntake(site).findings;
    const gaps = setupGaps(site, findings, "Plant map");
    expect(
      gaps.find((g) => g.field === "recipe" && g.asset?.id === mixer.id),
    ).toMatchObject({ label: mixer.name, tab: 3 });
    expect(setupGaps(site, findings, "Equipment", mixer.id)[0]).toMatchObject({
      field: "recipe",
      label: mixer.name,
    });
    expect(setupGaps(site, findings, "People")[0].tab).toBe(2);
    expect(
      setupGaps(site, findings, "Plant map").some(
        (g) => g.asset?.id === "M2" && g.field === "recipe",
      ),
    ).toBe(false);
  });
  it("only flags missing recipes when there is no usable process template", () => {
    const site = sketch();
    const mixer = site.assets.find((a) => a.kind === "mixer")!;
    expect(setupGaps(site, [], "Plant map")[0]).toMatchObject({
      field: "recipe",
      asset: mixer,
    });
    const ready = werkSite();
    const definition = ready.products
      .flatMap((p) => p.steps)
      .find(
        (step) =>
          step.machines.length && step.inputs.length && step.phases.length,
      )!;
    const machine = ready.assets.find((a) => a.id === definition.machines[0])!;
    delete machine.recipes;
    expect(
      suggestions(ready, machine.id).find((p) => p.kind === "recipe")?.title,
    ).toBe("Review recipes");
    expect(
      setupGaps(ready, [], "Plant map").some((g) => g.asset === machine),
    ).toBe(false);
  });
  it("always gives a map extension and the selected building, room or rack topic", () => {
    const site = emptySite();
    for (const [kind, title] of [
      ["hall", "Plan a room"],
      ["room", "Plan a rack"],
      ["rack", "Check rack setup"],
      ["buffer", "Set up floor storage"],
    ] as const) {
      const asset = createAsset(kind, site.assets);
      site.assets.push(asset);
      const starters = conversationStarters(
        site,
        targets(site),
        asset.id,
        true,
      );
      const prompt = starters.find((s) => s.title === title)!;
      expect(prompt).toBeDefined();
      expect(starters.some((s) => s.kind === "add")).toBe(true);
      expect(
        previewReply({
          message: prompt.message,
          targets: targets(site),
          history: [],
          context: "Plant map",
        }).changes,
      ).toEqual([]);
    }
  });
  it.each(["Processes", "Materials", "People", "Plan", "Simulate", "Intake"])(
    "keeps %s help usable offline",
    (section) => {
      for (const site of [emptySite(), werkSite()]) {
        const current = targets(site);
        const starters = conversationStarters(
          site,
          current,
          undefined,
          true,
          section,
        );
        expect(starters.length).toBeGreaterThan(0);
        for (const row of starters) {
          expect(row.kind).not.toBe("add");
          const response = previewReply({
            message: row.message,
            targets: current,
            context: section,
            history: [],
          });
          expect(response.changes).toEqual([]);
          expect(response.reply.length).toBeGreaterThan(30);
        }
      }
    },
  );
});
