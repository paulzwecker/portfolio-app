import { coverageAt, coverageContext, rosterCoverage } from "./team-coverage";
import { shiftTemplate, assignTeam } from "./shift-model";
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
import { exampleResources } from "./resource-example";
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
  it("proposes timing only in the local example and uses the named mixer output", () => {
    const site = werkSite();
    const starter = (preview: boolean) =>
      conversationStarters(
        site,
        targets(site),
        "M1",
        preview,
        "Equipment",
        "Recipes & BOM",
      ).find((s) => s.title === "Time the filling");
    const message = starter(true)!.message;
    expect(starter(false)).toBeUndefined();
    const reply = previewReply({
      message,
      targets: targets(site),
      context: "Equipment",
      history: [],
    });
    const proposals = reviseProposals(
      site,
      assistantTargets(site),
      [],
      reply.changes,
    );
    expect(proposals[0].review.after).toContain("last 40 kg · 18 min filling");
    const discussed = previewReply({
      message: "5 min per container",
      focus: "equipment:M1",
      targets: sharedTargets(assistantTargets(site), proposals),
      context: "Equipment",
      history: [],
    });
    const revised = reviseProposals(
      site,
      assistantTargets(site),
      proposals,
      discussed.changes,
    );
    expect(revised[0].review.after).toContain("last 40 kg · 21 min filling");
    const saved = acceptChanges(site, revised);
    expect(
      saved.assets.find((a) => a.id === "M1")!.recipes![0].filling,
    ).toMatchObject({
      container: "Drum",
      minutesPerContainer: 5,
      minutesPerSlot: 3,
    });
    expect(
      saved.assets.find((a) => a.id === "M2")!.recipes![0].filling,
    ).toBeUndefined();
    delete site.materials!.find((m) => m.id === "h1")!.packVariants;
    expect(starter(true)).toBeUndefined();
  });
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
  it.each(["Plan", "Simulate"])(
    "explains individual film movement and QC in %s without editing the order",
    (section) => {
      const site = werkSite();
      const current = targets(site);
      const starter = conversationStarters(
        site,
        current,
        undefined,
        true,
        section,
      ).find((s) => s.title === "Track individual film rolls")!;
      const answer = previewReply({
        message: starter.message,
        targets: current,
        context: section,
        history: [],
      });
      expect(answer.changes).toEqual([]);
      expect(answer.reply).toContain("tray crates");
      expect(answer.reply).toContain("both delivery and release");
    },
  );
  it.each(["Plan", "Simulate"])(
    "explains film campaigns, reuse and material planning without changing a route in %s",
    (section) => {
      const site = werkSite();
      const current = targets(site);
      const starters = conversationStarters(
        site,
        current,
        undefined,
        true,
        section,
      );
      for (const [title, topics] of [
        [
          "Reallocate released materials",
          [
            "Plan → Schedule → Flow settings",
            "whole plan",
            "frees its paper",
            "Check before mixing",
            "whole containers",
            "Confirmed orders stay fixed",
            "supplier lead time",
            "purchase review window",
            "Simulate → Results, open Material reallocation",
            "original reservations",
          ],
        ],
        [
          "Plan film campaigns",
          [
            "Alternate",
            "Fixed sets",
            "Adaptive sets",
            "Minimum tape lead",
            "same resin system",
            "Tape roll change",
          ],
        ],
        [
          "Use returned film",
          [
            "Minimum remainder",
            "Remainder unit",
            "Plan film campaigns",
            "Film reuse policy",
            "Check before mixing",
            "cover all planned films",
            "preparation can start later",
            "Manual mixer bookings",
            "after mixing",
            "Prefer remnants",
            "whole tape rolls",
            "same batch",
            "Save time",
            "transport and thawing",
            "Remnant change",
          ],
        ],
      ] as const) {
        const prompt = starters.find((s) => s.title === title)!;
        const answer = previewReply({
          message: prompt.message,
          targets: current,
          context: section,
          history: [],
        });
        expect(answer.changes).toEqual([]);
        for (const text of topics) expect(answer.reply).toContain(text);
      }
    },
  );
  it("explains pallet custody offline when the plant has timed resin filling", () => {
    const site = werkSite();
    const mixer = site.assets.find((a) => a.id === "M1")!;
    mixer.recipes![0].filling = { minutesPerContainer: 4, minutesPerSlot: 3 };
    const current = targets(site);
    const [guide] = conversationStarters(
      site,
      current,
      undefined,
      true,
      "Simulate",
    );
    expect(guide.title).toBe("Trace a resin hold");
    const answer = previewReply({
      message: guide.message,
      targets: current,
      context: "Simulate",
      history: [],
    });
    expect(answer.changes).toEqual([]);
    expect(answer.reply).toContain("Departed pallets finish their trip");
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

describe("People starters at the selected coverage time", () => {
  function plant(): Site {
    const site = emptySite();
    const model = {
      ...shiftTemplate("24/7", "continuous"),
      name: "Private pattern",
    };
    site.shiftModels = [model];
    site.assets = [
      { ...createAsset("mixer", [], "m1"), name: "Private mixer", crew: 1 },
    ];
    site.people = [
      assignTeam(
        {
          id: "local-id",
          name: "Private person",
          skills: ["m1"],
          shift: "Früh",
        },
        model,
        3,
      ),
    ];
    return site;
  }
  function forTime(site: Site, at: number, local = true) {
    const model = rosterCoverage(site, "Production");
    const row = coverageAt(site, model.machines, model.roster, at);
    const location =
      "Production · " + coverageContext(model, undefined, { at, row });
    return conversationStarters(
      site,
      targets(site),
      undefined,
      local,
      "People",
      location,
    );
  }
  function apply(site: Site, message: string) {
    const changes = previewReply({
      message,
      history: [],
      context: "People / Production",
      targets: targets(site),
    }).changes;
    return acceptChanges(
      site,
      reviseProposals(site, assistantTargets(site), [], changes),
    );
  }
  it("uses the on-duty member's real code across week and shift changes", () => {
    const site = plant();
    // In week one Team D is off on Monday, early Wednesday and late Friday.
    const add = forTime(site, 0).find(
      (s) => s.title === "Add fixed shift cover",
    )!;
    expect(add.detail).toBe("Early shift · Private mixer");
    expect(apply(site, add.message).people).toHaveLength(2);
    const late = 4 * 1440 + 480;
    const match = forTime(site, late).find(
      (s) => s.title === "Confirm assignment",
    )!;
    expect(match.message).toBe("Assign P001 to “Private mixer”.");
    expect(
      forTime(site, late, false).find((s) => s.title === "Confirm assignment")
        ?.contextIds,
    ).toEqual(["operator:P001", "equipment:m1"]);
    expect(apply(site, match.message).people[0]).toMatchObject({
      assignment: "m1",
      shift: "Früh",
      rotation: { modelId: "continuous", team: 3 },
    });
    expect(
      forTime(site, late + 10080).some((s) => s.title === "Confirm assignment"),
    ).toBe(false);
    expect(
      forTime(site, late, false)
        .map((s) => s.message)
        .join(" "),
    ).not.toMatch(/Private|P001|local-id/);
  });
  it("changes suggestions at the start of a day duty in a mixed warehouse roster", () => {
    const schedule = shiftTemplate("8/5", "day");
    const site = {
      ...plant(),
      ...exampleResources(),
      people: [],
      shiftModels: [schedule],
    };
    site.assets.push(createAsset("lab", site.assets, "lab"));
    const [driver, second] = site.teams!.Warehouse!;
    site.teams!.Warehouse = [
      assignTeam({ ...driver, assignment: undefined }, schedule, 0),
      second,
    ];
    const model = rosterCoverage(site, "Warehouse");
    const warehouse = (at: number) => {
      const row = coverageAt(site, model.machines, model.roster, at);
      const location =
        "Warehouse · " + coverageContext(model, undefined, { at, row });
      return conversationStarters(
        site,
        targets(site),
        undefined,
        true,
        "People",
        location,
      );
    };
    expect(
      warehouse(179).some((s) => s.title === "Add fixed shift cover"),
    ).toBe(true);
    const match = warehouse(180).find((s) => s.title === "Confirm assignment")!;
    expect(match.message).toBe("Assign W001 to “Tugger 01”.");
    expect(apply(site, match.message).teams!.Warehouse![0].assignment).toBe(
      "train",
    );
  });
  it("offers a real optional window only when it would increase cover", () => {
    const site = plant();
    const schedule = {
      ...shiftTemplate("24/5.5", "week"),
      name: "Production cycle",
    };
    site.shiftModels = [schedule];
    site.people = [assignTeam(site.people[0], schedule, 0)];
    const saturday = 5 * 1440;
    const action = forTime(site, saturday).find(
      (s) => s.title === "Enable optional shifts",
    )!;
    expect(action.message).toBe("Enable optional shifts for Production cycle");
    const changed = apply(site, action.message);
    expect(
      forTime(changed, saturday).some((s) => s.title === "Confirm assignment"),
    ).toBe(true);
    expect(
      forTime(site, saturday + 480).some((s) => s.title === action.title),
    ).toBe(false);
    site.people[0].skills = [];
    expect(forTime(site, saturday).some((s) => s.title === action.title)).toBe(
      false,
    );
  });
  it("never guesses among ambiguous station names or assigns someone on their day off", () => {
    const site = plant();
    site.assets.push({ ...site.assets[0], id: "m2", name: "PRIVATE MIXER" });
    expect(forTime(site, 0).every((s) => s.kind === "guide")).toBe(true);
    expect(forTime(site, 2 * 1440).every((s) => s.kind === "guide")).toBe(true);
    expect(forTime(site, 0).map((s) => s.title)).toContain(
      "Check shift settings",
    );
  });
});
