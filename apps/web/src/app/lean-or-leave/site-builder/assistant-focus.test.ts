import { describe, expect, it } from "vitest";
import { assistantRequest } from "@/app/api/lean-or-leave/assistant-contract";
import { baselineV7Study } from "./baseline-v7";
import { explicitRequest, recoverExplicit } from "./assistant-explicit";
import { assistantTargets } from "./assistant-model";
import { previewReply } from "./assistant-local";
import {
  acceptChanges,
  previewChanges,
  reviseProposals,
  sharedTargets,
} from "./assistant-review";
import { werkSite } from "./werk-v7";
import { targetId } from "./assistant-types";
import { createAsset, emptySite } from "./example";
import { shiftTemplate } from "./shift-model";
import { parseProject } from "./storage";
import { shareStorageFocus, shareMaterialFit } from "./assistant-storage";
import { exampleResources } from "./resource-example";

const capacity =
  "Could you please increase the maximum capacity of M1 to 350kg?";
const operator =
  "Could you please add a new worker to the early shift that is qualified for F1 and F2?";
function prepare(message: string, context: string) {
  const site = parseProject(
    JSON.stringify({ ...baselineV7Study().site, ...exampleResources() }),
  );
  const catalog = assistantTargets(site);
  const selected = context === "Plant map" ? "RT" : "M2";
  const shared = sharedTargets(
    catalog,
    [],
    selected,
    undefined,
    context === "People" ? "Production" : undefined,
    message,
    context,
  );
  const targets =
    context === "Materials"
      ? shareMaterialFit(site, shared)
      : shareStorageFocus(site, shared, selected);
  const data = assistantRequest({ message, context, history: [], targets });
  const result = explicitRequest(message, targets);
  expect(result).toEqual(previewReply(data));
  const pending = previewChanges(site, catalog, result!.changes);
  expect(pending).toHaveLength(1);
  return {
    site,
    targets,
    pending,
    updated: parseProject(JSON.stringify(acceptChanges(site, pending))),
  };
}

describe("Plant context for a single request", () => {
  it.each([
    capacity,
    "Kannst du bitte die maximale Kapazität von M1 auf 350 kg erhöhen?",
    "Erhöhe bitte die Kapazität von M1 auf 350 kg.",
    "Set M1’s maximum batch size to 350 kg.",
  ])(
    "updates only the requested equipment limit after confirmation: %s",
    (message) => {
      const { site, targets, pending, updated } = prepare(message, "Equipment");
      expect(targets.map((t) => t.id)).toEqual(["capacity:M1"]);
      expect(targets[0].impact).toContain("Largest recipe requires 280 kg.");
      expect(site.assets.find((a) => a.id === "M1")!.capacity).toBe(280);
      const mixer = updated.assets.find((a) => a.id === "M1")!;
      expect(mixer.capacity).toBe(350);
      expect(mixer.recipes).toEqual(
        site.assets.find((a) => a.id === "M1")!.recipes,
      );
      expect(() => acceptChanges(updated, pending)).toThrow();
    },
  );
  it.each([
    operator,
    "Könntest du bitte einen neuen Mitarbeiter für die Frühschicht hinzufügen, der für F1 und F2 qualifiziert ist?",
    "Füge eine Mitarbeiterin zur Frühschicht hinzu, die für F1 und F2 qualifiziert ist.",
    "Add an early shift operator qualified for F1, F2.",
  ])(
    "creates one profile with both skills and no assignment: %s",
    (message) => {
      const { site, targets, updated } = prepare(message, "People");
      expect(targets.map((t) => t.id).sort()).toEqual([
        "create:operator:1",
        "equipment:F1",
        "equipment:F2",
      ]);
      expect(JSON.stringify(targets)).not.toMatch(
        /Components|Comet|Pressure roller/,
      );
      expect(updated.people.length).toBe(site.people.length + 1);
      expect(updated.people[0]).toMatchObject({
        shift: "Früh",
        skills: ["F1", "F2"],
      });
      expect(updated.people[0].assignment).toBeUndefined();
      expect(updated.people.slice(1)).toEqual(site.people);
    },
  );
  it("replaces partial or incorrect focused replies with the exact request for review", () => {
    const worker = prepare(operator, "People");
    const proposal = explicitRequest(operator, worker.targets)!;
    const partial = structuredClone(proposal);
    const change = partial.changes[0];
    if (!("fields" in change)) throw Error("Expected an object");
    change.fields[1].value = "equipment:F1";
    const recovered = recoverExplicit(operator, worker.targets, partial);
    expect(recovered?.reply).toContain("did not match");
    expect(recovered?.changes).toEqual(proposal.changes);
    const equipment = prepare(capacity, "Equipment");
    const wrong = {
      reply: "Check the value.",
      questions: [],
      changes: [
        {
          id: "capacity:M1",
          values: [349],
          assumption: false,
          reason: "Wrong number",
        },
      ],
    };
    expect(
      recoverExplicit(capacity, equipment.targets, wrong)?.changes[0],
    ).toMatchObject({ values: [350] });
    for (const [text, area] of [
      ["Add a gate", "Plant map"],
      ["Neues Gebinde 160 kg für Base resin", "Materials"],
    ]) {
      const { targets } = prepare(text, area);
      expect(
        recoverExplicit(text, targets, { ...wrong, changes: [] })?.changes,
      ).toEqual(explicitRequest(text, targets)?.changes);
    }
  });
  it("prioritizes exact recipe, phase and ingredient names outside preview limits", () => {
    const { site } = baselineV7Study();
    const machine = site.assets.find((a) => a.id === "M2")!;
    const original = machine.recipes![0];
    const distant = {
      ...original,
      name: "Last blend",
      productId: "local-private-recipe-key",
      stepId: "private-step-key",
      phases: [
        ...Array.from({ length: 100 }, (_, i) => ({
          name: "Mix stage " + i,
          minutes: 3,
        })),
        { name: "Slow cooling", minutes: 17, people: 2 },
      ],
      inputs: [
        ...original.inputs,
        {
          name: "Test material",
          materialId: "late-entry",
          amount: 3,
          unit: "kg",
        },
      ],
    };
    machine.recipes = [
      ...Array.from({ length: 45 }, (_, i) => ({
        ...original,
        name: "Sample blend " + i,
      })),
      distant,
    ];
    site.materials = [
      ...site.materials!,
      { ...site.materials![0], id: "late-entry", name: "Test material" },
    ];
    const catalogue = assistantTargets(site);
    const share = (text: string, id = "M1") =>
      sharedTargets(catalogue, [], id, undefined, undefined, text, "Equipment");
    const phase = share(
      "Set phase Slow cooling for recipe Last blend on M2 to 18 minutes",
    );
    const target = phase.find((t) => t.id === "equipment:M2")!;
    expect(target.current).toContain("Recipe Last blend");
    expect(target.current).toContain("Phase Slow cooling 17 min 2 people");
    expect(target.current.length).toBeLessThanOrEqual(1200);
    expect(phase.find((t) => t.id === "equipment:M1")).toBeUndefined();
    expect(JSON.stringify(target)).not.toMatch(
      /local-private|private-step|fingerprint|"recipes"/,
    );
    expect(
      assistantRequest({
        message: "Review the phase",
        context: "Equipment",
        history: [],
        targets: phase,
      }),
    ).toBeTruthy();
    const bom = share("Edit the BOM of Last blend", "M2");
    expect(bom.find((t) => t.id === "equipment:M2")?.current).toContain(
      "Input Test material 3 kg",
    );
    expect(bom.some((t) => t.id === "material:late-entry")).toBe(true);
    expect(
      share("Edit the Slow cooling phase", "M2").find(
        (t) => t.id === "equipment:M2",
      )?.current,
    ).toContain("Recipe Last blend");
  });
  it("recovers a missed worker proposal without bypassing review", () => {
    const { targets, site } = prepare(operator, "People");
    const empty = {
      reply: "The create:operator target isn't available.",
      questions: [],
      changes: [],
    };
    const proposal = recoverExplicit(operator, targets, empty)!;
    expect(proposal.reply).toContain("Prepared locally for review");
    const expected = explicitRequest(operator, targets)!;
    expect(proposal.changes).toEqual(expected.changes);
    expect(recoverExplicit(operator, targets, proposal)).toBeUndefined();
    expect(
      recoverExplicit(operator, targets, { ...empty, questions: ["Which?"] }),
    ).toBeUndefined();
    expect(
      recoverExplicit(operator, targets, {
        ...empty,
        reply: "Which team? Please confirm.",
      }),
    ).toBeUndefined();
    expect(
      recoverExplicit(operator, targets.slice(0, 2), empty),
    ).toBeUndefined();
    const before = site.people.length;
    const catalog = assistantTargets(site);
    const pending = previewChanges(site, catalog, proposal.changes);
    expect(site.people).toHaveLength(before);
    expect(acceptChanges(site, pending).people).toHaveLength(before + 1);
  });
  it.each([
    "Add a gate to the selected room.",
    "Füge dem ausgewählten Raum ein Tor hinzu.",
    "Neues Tor N 3 m 2 m.",
  ])(
    "adds a gate only in the selected room after acceptance: %s",
    (message) => {
      const { site, targets, updated } = prepare(message, "Plant map");
      expect(targets.map((t) => t.id)).toEqual(["location:RT"]);
      expect(site.assets.find((a) => a.id === "RT")!.gates).toBeUndefined();
      expect(updated.assets.find((a) => a.id === "RT")!.gates).toHaveLength(1);
      expect(
        explicitRequest(message, sharedTargets(assistantTargets(site), [])),
      ).toBeUndefined();
    },
  );
  it.each([
    "Add pack 160 kg, ±10% for Base resin.",
    "Neues Gebinde 160 kg, ±10% für Base resin.",
  ])(
    "keeps the existing default pack and adds an alternative by exact name: %s",
    (message) => {
      const { site, targets, updated } = prepare(message, "Materials");
      expect(targets.map((t) => t.label)).toEqual(["Material · Base resin"]);
      const original = site.materials!.find((m) => m.name === "Base resin")!;
      expect(original.packVariants).toBeUndefined();
      expect(
        updated.materials!.find((m) => m.id === original.id),
      ).toMatchObject({
        quantity: original.quantity,
        packVariants: [{ quantity: 160, twoSigmaPct: 10 }],
      });
      expect(
        explicitRequest("Add pack 160 m for Base resin", targets),
      ).toBeUndefined();
      expect(
        explicitRequest("Add pack 160 kg for Base", targets),
      ).toBeUndefined();
    },
  );
  it("resolves the last departments even when there are no individual rosters", () => {
    const catalogue = assistantTargets(emptySite());
    const rows = sharedTargets(
      catalogue,
      [],
      undefined,
      undefined,
      "Shift settings",
      "Set Maintenance night shift to 2",
      "People",
    );
    expect(rows.map((t) => t.id)).toContain("department:Maintenance:night");
  });
  it("keeps the previous topic for clarification turns only", () => {
    const rows = assistantTargets(werkSite());
    const previous = "Add a new worker to the early shift.";
    const targets = (message: string) =>
      sharedTargets(
        rows,
        [],
        undefined,
        undefined,
        undefined,
        message,
        "Equipment",
        previous,
      ).map((t) => t.id);
    expect(targets("F1 and F2")).toEqual(
      expect.arrayContaining([
        "create:operator:1",
        "equipment:F1",
        "equipment:F2",
      ]),
    );
    expect(targets("Show me M1")).not.toContain("create:operator:1");
    expect(targets("What is M1's capacity?")).not.toContain(
      "create:operator:1",
    );
    expect(targets(capacity)).toEqual(["capacity:M1"]);
  });
  it.each([
    [capacity, "Equipment", "375 kg"],
    [operator, "People", "Spätschicht"],
  ])(
    "lets people correct a proposal without a second change: %s",
    (request, context, message) => {
      const { site, pending } = prepare(request, context);
      const rows = assistantTargets(site);
      const focus = pending[0].source.id;
      const targets = sharedTargets(
        rows,
        pending,
        undefined,
        undefined,
        undefined,
        message,
        context,
      );
      const reply = previewReply({
        targets,
        message,
        context,
        history: [],
        focus,
      });
      const revised = reviseProposals(site, rows, pending, reply.changes);
      expect(revised).toHaveLength(1);
      const updated = acceptChanges(site, revised);
      if (request === capacity)
        expect(updated.assets.find((a) => a.id === "M1")!.capacity).toBe(375);
      else
        expect(updated.people[0]).toMatchObject({
          shift: "Spät",
          skills: ["F1", "F2"],
        });
    },
  );
  it("does not turn a question, ambiguous reference, compound instruction or missing qualification into a partial edit", () => {
    const targets = sharedTargets(assistantTargets(werkSite()), []);
    for (const msg of [
      "Set the batch size of M1 to 350 kg",
      "Increase M1 capacity to 250 kg",
      "Reduce M1 capacity to 350 kg",
      "Show the maximum capacity of M1",
      "Do not increase the maximum capacity of M1 to 350 kg",
      "Increase the maximum capacity of M1 by 350 kg",
      "Set M1 capacity to 350 kg and add a machine",
      "Add a new worker to the early shift qualified for F1 and Z9",
      "Add an early shift operator qualified for F1 or F2",
    ])
      expect(explicitRequest(msg, targets)).toBeUndefined();
    const mixer = targets.find((t) => t.id === "capacity:M1")!;
    expect(
      explicitRequest(capacity, [mixer, { ...mixer, id: "capacity:other" }]),
    ).toBeUndefined();
    expect(
      explicitRequest(capacity, [{ ...mixer, pending: "310 kg" }]),
    ).toBeUndefined();
    expect(explicitRequest(operator, [])).toBeUndefined();
  });

  it("finds distant profiles in a large plant, including their old qualification and schedule even after a screen change", () => {
    const site = werkSite();
    site.shiftModels = [shiftTemplate("24/7", "rotation-1")];
    site.people = Array.from({ length: 501 }, (_, n) => ({
      id: "P" + String(n + 1).padStart(3, "0"),
      name: "Private",
      shift: "Früh",
      skills: ["F2"],
      rotation: { modelId: "rotation-1", team: 0 },
    }));
    const rows = assistantTargets(site);
    expect(rows.length).toBeGreaterThan(500);
    const shared = sharedTargets(
      rows,
      [],
      "M1",
      undefined,
      undefined,
      "Qualify P501 for F1",
      "Equipment",
    );
    const keys = shared.map((t) => t.id);
    expect(keys).toEqual(
      expect.arrayContaining([
        "operator:P501",
        "equipment:F2",
        "equipment:F1",
        "rotation:rotation-1",
      ]),
    );
    expect(keys).not.toContain("operator:P001");
    expect(keys).not.toContain("equipment:M1");
    expect(JSON.stringify(shared)).not.toMatch(/Private|fingerprint|"links"/);
    expect(shared.length).toBeLessThan(30);
  });
  it("preserves material and rack dependencies, including exact names beyond the transport limit", () => {
    const site = werkSite();
    const original = site.materials![0];
    site.materials = Array.from({ length: 500 }, (_, n) => ({
      ...original,
      id: "key:" + n,
      name: "Test pack " + n,
    }));
    const rack = createAsset("rack", site.assets, "rack");
    rack.name = "Depot";
    rack.place = {
      machineId: "F1",
      materialId: "key:450",
      material: "Test pack 450",
      occupied: 0,
      incoming: 0,
    };
    site.assets.push(rack);
    const fields = assistantTargets(site);
    const materials = sharedTargets(
      fields,
      [],
      undefined,
      undefined,
      undefined,
      "Add pack 160 kg for Test pack 450",
      "Materials",
    );
    expect(
      materials.filter((t) => t.id.startsWith("material:")).map((t) => t.id),
    ).toEqual([targetId("material", "key:450")]);
    const map = sharedTargets(
      fields,
      [],
      "rack",
      undefined,
      undefined,
      "How is this rack used?",
      "Plant map",
    );
    expect(map.map((t) => t.id).sort()).toEqual([
      "equipment:F1",
      "location:rack",
      targetId("material", "key:450"),
    ]);
  });
  it("retains the references of a corrected suggestion and the process when discussing it", () => {
    const { site } = baselineV7Study();
    const rows = assistantTargets(site);
    const pending = previewChanges(
      site,
      rows,
      explicitRequest(operator, rows)!.changes,
    );
    const shared = sharedTargets(
      rows,
      pending,
      undefined,
      undefined,
      undefined,
      "Actually use the night shift",
      "People",
    );
    expect(shared.find((t) => t.id === "create:operator:1")?.pending).toContain(
      "equipment:F2",
    );
    expect(shared.map((t) => t.id)).toEqual(
      expect.arrayContaining(["equipment:F1", "equipment:F2"]),
    );
    const graph = sharedTargets(
      rows,
      [],
      undefined,
      undefined,
      undefined,
      "Insert a check",
      "Processes",
    );
    expect(graph.filter((t) => t.kind === "process")).toHaveLength(1);
    expect(graph.find((t) => t.id === "equipment:M2")).toBeTruthy();
    expect(graph.some((t) => t.id.startsWith("material:"))).toBe(true);
  });
  it("keeps vehicle maintenance changes separate from the roster unless a profile is mentioned", () => {
    const rows = assistantTargets({ ...werkSite(), ...exampleResources() });
    const ids = (message: string) =>
      sharedTargets(
        rows,
        [],
        undefined,
        undefined,
        "Transport vehicles",
        message,
        "People",
      )
        .map((t) => t.id)
        .sort();
    expect(ids("Return Forklift 01 to service.")).toEqual(["vehicle:lift"]);
    expect(ids("Return Forklift 01 to service and assign W001 to it.")).toEqual(
      ["vehicle:lift", "vehicle:train", "warehouse:W001"],
    );
  });
  it("includes the correct lab roster, equipment and creation slots on cross-linked requests", () => {
    const rows = assistantTargets({ ...emptySite(), ...exampleResources() });
    const add = sharedTargets(
      rows,
      [],
      undefined,
      undefined,
      "Lab equipment",
      "Add Pilot bench and create a trained early shift technician for it.",
      "People",
    );
    expect(add.map((t) => t.id)).toEqual(
      expect.arrayContaining(["create:device:1", "create:labstaff:1"]),
    );
    const next = sharedTargets(
      rows,
      [],
      undefined,
      undefined,
      "Lab equipment",
      "Check the resulting coverage.",
      "People",
    );
    expect(next.some((t) => t.id.startsWith("labstaff:"))).toBe(true);
    expect(next.some((t) => t.id.startsWith("device:"))).toBe(true);
    expect(next.some((t) => t.id.startsWith("warehouse:"))).toBe(false);
  });
});
