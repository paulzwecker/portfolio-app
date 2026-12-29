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
  it("stages two inputs, resin and links, holds kg conflicts for correction and supports partial acceptance", () => {
    const site = sketch();
    const catalogue = assistantTargets(site);
    const example = choose(site, "materials");
    expect(example.changes).toHaveLength(6);
    const changes = example.changes as ObjectChange[];
    changes[1].fields.find((f) => f.key === "unit")!.value = "L";
    const initial = preview(site, changes);
    expect(initial[0].review.assumption).toBe(true);
    expect(initial[1].review.inputError).toContain("requires kg");
    expect(
      initial.find((p) => p.previewAsset?.kind === "inbound")?.review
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
    for (const kind of ["room", "inbound"])
      expect(
        approved.assets.find((a) => a.kind === kind)?.place?.materialIds,
      ).toEqual([base.id, hardener.id]);
    expect(
      approved.assets.find((a) => a.kind === "outbound")?.place?.materialId,
    ).toBe(resin.id);
    expect(suggestions(approved).some((s) => s.kind === "materials")).toBe(
      false,
    );
    const storeId = targetId(
      "location",
      approved.assets.find((a) => a.kind === "room")!.id,
    );
    const replace = preview(approved, [
      object(storeId, { material: targetId("material", base.id) }),
    ]);
    expect(replace[0].review.note).toContain("removes Hardener from Raw store");
    expect(approved.products).toEqual([]);
    expect(site.materials).toBeUndefined();
  });
  it("rechecks remaining links after deciding existing entries individually", () => {
    const site = sketch();
    const [base] = choose(site, "materials").changes as ObjectChange[];
    const withBase = acceptChanges(site, preview(site, [base]));
    const delivery = targetId(
      "location",
      withBase.assets.find((a) => a.kind === "inbound")!.id,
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
      final.assets.find((a) => a.kind === "inbound")?.place?.materialId,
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
    expect(() =>
      preview(site, [
        base,
        object(placeId, { material: base.id + "," + base.id }),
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
