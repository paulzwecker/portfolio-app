import { describe, it, expect } from "vitest";
import { examples, previewReply } from "./assistant-local";
import { assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  remainingProposals,
  reviewProposals,
  reviseProposals,
  sharedTargets,
  type Proposal,
} from "./assistant-review";
import { emptySite } from "./example";
import { baselineV7Study } from "./baseline-v7";
import type { Site } from "./model";
import type { ObjectChange } from "./assistant-types";

function turn(
  site: Site,
  message: string,
  previous: Proposal[] = [],
  focus?: string,
) {
  const fields = assistantTargets(site);
  const { changes } = previewReply({
    message,
    history: [],
    context: "Plant map",
    targets: sharedTargets(fields, previous),
    focus,
  });
  return reviseProposals(site, fields, previous, changes);
}
const create = (id: string, data: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(data).map(([key, value]) => ({ key, value })),
  reason: "Preview test",
  assumption: false,
});
describe("Isolated interactive preview", () => {
  it("requires one selected field and an explicit value to edit a screen control", () => {
    const field = {
      id: "control:C1",
      kind: "object",
      label: "Delivery mode",
      unit: "",
      current: "Pickup",
      impact: "Select",
    };
    const ask = (message: string, targets = [field]) =>
      previewReply({ history: [], context: "Plant map", message, targets });
    const proposed = (value: string) => [
      { id: field.id, fields: [{ key: "value", value }], assumption: false },
    ];
    expect(ask("Set Delivery mode to Kanban.").changes).toMatchObject(
      proposed("Kanban"),
    );
    expect(ask("Set field to clear.").changes).toMatchObject(proposed("clear"));
    expect(
      ask("Setze Feld auf ja.", [
        { ...field, current: "no", impact: "Checkbox" },
      ]).changes,
    ).toMatchObject(proposed("yes"));
    expect(ask("Set field to yes.", []).changes).toEqual([]);
    expect(
      ask("Set field to yes.", [field, { ...field, id: "control:C2" }]).changes,
    ).toEqual([]);
    expect(ask("Set speed to 5.").changes).toEqual([]);
    expect(ask("Set field to yes?").changes).toEqual([]);
  });
  it("does not turn a compound instruction into a mixer name", () => {
    const targets = sharedTargets(assistantTargets(emptySite()), []);
    const result = previewReply({
      history: [],
      targets,
      context: "Equipment",
      message: "Add mixer M4 and remove M2",
    });
    expect(result.changes).toHaveLength(0);
    expect(result.questions).toHaveLength(1);
  });
  it("explains automatic stopping and keeps fixed counts explicitly optional", () => {
    const turn = { history: [], targets: [], context: "Simulate" };
    const initial = previewReply({
      ...turn,
      message: "Compare Lab shifts with sample inspections over 8 weeks",
    });
    expect(initial.reply).toContain("until convergence");
    expect(initial.simulation?.weeks).toBe(8);
    const revised = previewReply({
      ...turn,
      simulation: initial.simulation,
      message: "20 trials",
    });
    expect(revised.reply).toContain("only in fixed mode");
    expect(revised.simulation).toMatchObject({ weeks: 8, trials: 20 });
  });
  it.each(examples)(
    "proposes $title with the production validators",
    ({ message }) => {
      const { site } = baselineV7Study();
      const original = structuredClone(site);
      const batch = turn(site, message);
      expect(batch.length).toBeGreaterThan(0);
      expect(acceptChanges(site, batch)).not.toEqual(site);
      expect(site).toEqual(original);
    },
  );
  it("keeps a revised mixer and its operators linked through partial acceptance", () => {
    const { site } = baselineV7Study();
    const proposals = turn(site, examples[0].message);
    expect(proposals).toHaveLength(3);
    const revised = turn(site, "400 kg", proposals, proposals[0].source.id);
    const mixer = revised.find((p) => p.source.field === "equipment")!;
    expect(mixer.review.after).toContain("400 kg");
    const withMachine = acceptChanges(site, [mixer]);
    const operators = remainingProposals(revised, [mixer], withMachine);
    expect(operators).toHaveLength(2);
    expect(
      operators.every((p) => !p.review.dependsOn && !p.review.conflict),
    ).toBe(true);
    const approved = acceptChanges(withMachine, operators);
    const eq = approved.assets.find((a) => a.name === "M4")!;
    expect(eq.capacity).toBe(400);
    expect(approved.people.filter((p) => p.assignment === eq.id)).toHaveLength(
      2,
    );
    expect(approved.departmentStaff).toEqual(site.departmentStaff);
  });
  it("permits correcting an incoming material without losing its receiving point", () => {
    const { site } = baselineV7Study();
    const initial = turn(site, examples[1].message);
    const changed = turn(site, "7 days", initial, initial[0].source.id);
    const approved = acceptChanges(site, changed);
    const mat = approved.materials!.find((m) => m.name === "R42")!;
    expect(mat.deliveryLeadDays).toBe(7);
    expect(
      approved.assets.find((a) => a.place?.materialId === mat.id)?.place
        ?.machineId,
    ).toBe("M2");
  });
  it("resolves hours in a follow-up without changing the range", () => {
    const { site } = baselineV7Study();
    const before = turn(site, examples[3].message);
    const after = turn(site, "8,5 h", before, before[0].source.id);
    expect(after[0].review.after).toContain("420 / 510 / 540");
  });
  it("does not revive declined or stale references, even after reusing a create slot", () => {
    const { site } = baselineV7Study();
    const catalogue = assistantTargets(site);
    const before = turn(site, examples[0].message);
    const left = remainingProposals(before, [before[0]]);
    expect(reviewProposals(catalogue, left).every((p) => !!p.conflict)).toBe(
      true,
    );
    const replacement = reviseProposals(site, catalogue, left, [
      create(before[0].change.id, { kind: "mixer", name: "Replacement" }),
    ]);
    expect(() => acceptChanges(site, replacement)).toThrow();
    expect(replacement.filter((p) => !p.review.conflict)).toHaveLength(1);
  });
  it("propagates a rejected building through a mixer to its crew without blocking an independent proposal", () => {
    const site = emptySite();
    const catalogue = assistantTargets(site);
    const hall = "create:location:1";
    const machine = "create:equipment:1";
    const first = reviseProposals(
      site,
      catalogue,
      [],
      [
        create(hall, {
          kind: "hall",
          name: "North",
          width: "70",
          height: "55",
        }),
        create(machine, { kind: "mixer", name: "M4", hall }),
        create("create:operator:1", { skills: machine, shift: "early" }),
      ],
    );
    const left = remainingProposals(first, [first[0]], undefined, site);
    const updated = reviseProposals(site, catalogue, left, [
      create("create:location:2", { name: "Cold store", kind: "freezer" }),
    ]);
    expect(
      reviewProposals(catalogue, updated).map((p) => !!p.conflict),
    ).toEqual([true, true, false]);
    expect(acceptChanges(site, [updated[2]]).assets[0].name).toBe("Cold store");
  });
  it("refreshes automatic placement when a previously proposed footprint is declined", () => {
    const site = emptySite();
    const first = reviseProposals(
      site,
      assistantTargets(site),
      [],
      [
        create("create:equipment:1", { kind: "mixer", name: "M4" }),
        create("create:equipment:2", { kind: "mixer", name: "M5" }),
      ],
    );
    const left = remainingProposals(first, [first[0]], undefined, site);
    const result = acceptChanges(site, left);
    expect(result.assets).toHaveLength(1);
    expect(result.assets[0]).toMatchObject({
      name: "M5",
      x: left[0].previewAsset!.x,
      y: left[0].previewAsset!.y,
    });
  });
  it("does not allow two edits to the same effective field", () => {
    const { site } = baselineV7Study();
    const edit = create("equipment:M2", { capacity: "350" });
    expect(() =>
      reviseProposals(
        site,
        assistantTargets(site),
        [],
        [
          edit,
          {
            id: "capacity:M2",
            values: [345],
            assumption: false,
            reason: "Operator",
          },
        ],
      ),
    ).toThrow(/same field/);
  });
});
