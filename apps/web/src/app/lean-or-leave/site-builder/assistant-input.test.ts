import { describe, it, expect } from "vitest";
import { examples, previewReply } from "./assistant-local";
import { assistantTargets } from "./assistant-model";
import { editProposal } from "./assistant-input";
import { editorOptions, editorValues } from "./assistant-edit";
import {
  acceptChanges,
  remainingProposals,
  reviewProposals,
  reviseProposals,
  sharedTargets,
  type Proposal,
} from "./assistant-review";
import { baselineV7Study } from "./baseline-v7";

function fixture(example = 0) {
  const { site } = baselineV7Study();
  const catalogue = assistantTargets(site);
  function turn(message: string, previous: Proposal[] = [], focus?: string) {
    const { changes } = previewReply({
      message,
      history: [],
      context: "Plant map",
      targets: sharedTargets(catalogue, previous),
      focus,
    });
    return reviseProposals(site, catalogue, previous, changes);
  }
  const initial = turn(examples[example].message);
  const id = initial[0].change.id;
  const read = (pending: Proposal[], index = 0) =>
    editorValues(
      site,
      pending[index],
      editorOptions(
        site,
        catalogue,
        pending,
        reviewProposals(catalogue, pending),
      ),
    );
  return { site, catalogue, turn, initial, id, read };
}
describe("Direct proposal editing", () => {
  it("propagates a rename, keeps a shift correction and shares the current revision with Discuss", () => {
    const { site, catalogue, initial, turn, id, read } = fixture();
    const copy = structuredClone(site);
    const p = editProposal(site, catalogue, initial, id, {
      name: "Pilot",
      capacity: "375,5",
    });
    expect(p[0].previewAsset?.capacity).toBe(375.5);
    expect(p[1].review.after).toContain("Pilot");
    const q = editProposal(site, catalogue, p, p[1].source.id, {
      shift: "late",
    });
    expect(read(q, 1).assignment).toBe(id);
    const discussed = turn("400 kg", q, id);
    expect(read(discussed, 1).shift).toBe("late");
    const saved = acceptChanges(site, discussed);
    const eq = saved.assets.find((m) => m.name === "Pilot")!;
    expect(eq.capacity).toBe(400);
    const crew = saved.people.filter((p) => p.assignment === eq.id);
    expect(crew).toHaveLength(2);
    expect(new Set(crew.map((c) => c.shift)).size).toBe(2);
    expect(site).toEqual(copy);
  });
  it("keeps incomplete input local, prevents accepting a stale value and resets one proposal", () => {
    const { site, catalogue, initial, id, read } = fixture();
    for (const capacity of ["", "invalid", "0"]) {
      const q = editProposal(site, catalogue, initial, id, { capacity });
      expect(read(q).capacity).toBe(capacity);
      expect(reviewProposals(catalogue, q)[0].inputError).toBeTruthy();
      expect(
        sharedTargets(catalogue, q).find((t) => t.id === id)?.pending,
      ).toBeUndefined();
      expect(() => acceptChanges(site, q)).toThrow(/Correct/);
      const valid = editProposal(site, catalogue, q, id, { capacity: "375" });
      expect(read(valid).capacity).toBe("375");
      const reset = editProposal(site, catalogue, valid, id);
      expect(read(reset).capacity).toBe("350");
      expect(acceptChanges(site, reset)).toEqual(acceptChanges(site, initial));
    }
  });
  it("rebinds the edits and the reset target after accepting just the equipment", () => {
    const { site, catalogue, initial, id } = fixture();
    const operator = initial[1].source.id;
    const q = editProposal(site, catalogue, initial, operator, {
      skills: id + ",equipment:M1",
      assignment: "equipment:M1",
    });
    const saved = acceptChanges(site, [q[0]]);
    const rest = remainingProposals(q, [q[0]], saved, site);
    expect(rest[0].draft?.input.skills).not.toContain(id);
    expect(
      acceptChanges(saved, rest).people.find(
        (p) => p.id === rest[0].source.personId,
      )?.assignment,
    ).toBe("M1");
    const reset = editProposal(saved, assistantTargets(saved), rest, operator);
    const mixer = saved.assets.find((a) => a.name === "M4")!;
    expect(
      acceptChanges(saved, reset).people.filter(
        (p) => p.assignment === mixer.id,
      ),
    ).toHaveLength(2);
  });
  it("does not restore a link to a declined slot when the operator was detached", () => {
    const { site, catalogue, initial } = fixture();
    const operator = initial[1].source.id;
    const q = editProposal(site, catalogue, initial, operator, {
      skills: "none",
      assignment: "none",
    });
    const rest = remainingProposals(q, [q[0]], undefined, site);
    expect(rest[0].draft).toBeUndefined();
    expect(rest[0].references).toEqual([]);
    expect(acceptChanges(site, [rest[0]]).people[0].assignment).toBeUndefined();
  });
  it("keeps a material delivery linked to the edited material and station", () => {
    const { site, catalogue, initial, id } = fixture(1);
    const q = editProposal(site, catalogue, initial, id, {
      name: "Test material",
      deliveryLeadDays: "9",
      quantity: "25",
    });
    const next = editProposal(site, catalogue, q, q[1].source.id, {
      machine: "equipment:M1",
    });
    const saved = acceptChanges(site, next);
    const material = saved.materials!.find((m) => m.name === "Test material")!;
    expect(material).toMatchObject({ deliveryLeadDays: 9, quantity: 25 });
    expect(
      saved.assets.find((a) => a.place?.materialId === material.id)?.place
        ?.machineId,
    ).toBe("M1");
  });
  it("validates the full range and keeps other fields when correcting a cycle", () => {
    const { site, catalogue, initial, id, read } = fixture(3);
    const q = editProposal(site, catalogue, initial, id, { mode: "560" });
    expect(() => acceptChanges(site, q)).toThrow();
    const corrected = editProposal(site, catalogue, q, id, { max: "580" });
    expect(read(corrected)).toEqual({ min: "420", mode: "560", max: "580" });
    expect(acceptChanges(site, corrected)).not.toEqual(site);
  });
});
