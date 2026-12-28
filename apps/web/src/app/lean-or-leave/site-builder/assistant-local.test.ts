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
