import { describe, expect, it } from "vitest";
import {
  assistantReply,
  assistantRequest,
} from "@/app/api/lean-or-leave/assistant-contract";
import { applyAssistant, assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  historyFor,
  mergeProposals,
  previewChanges,
  reviewProposals,
  sharedTargets,
} from "./assistant-review";
import { werkSite } from "./werk-v7";

const edit = (id: string, ...values: number[]) => ({
  id,
  values,
  reason: "Operator interview",
  assumption: false,
});
const capacity = edit("capacity:M2", 310);
const range = edit("cycle:M2:h1-a-c:resin", 420, 480, 540);
const staff = edit("resinCleaningCrew:M2", 2);
const supply = edit("leadDays:agent-h1", 7);
describe("Factory Twin change review", () => {
  it("only sends bounded editable fields, stripping local fingerprints, evidence, employee names and images from history", () => {
    const site = werkSite();
    site.people[0].name = "Private operator";
    const catalogue = assistantTargets(site);
    const proposals = previewChanges(site, catalogue, [range, staff]);
    const targets = sharedTargets(catalogue, proposals);
    const json = JSON.stringify(targets);
    expect(json).not.toContain("Private operator");
    expect(json).not.toContain("fingerprint");
    expect(targets.find((t) => t.id === range.id)?.pending).toContain(
      "420 / 480 / 540",
    );
    const messages = [
      { role: "user" as const, text: "M2", hasImage: true, shared: true },
      {
        role: "assistant" as const,
        text: "What duration?",
        questions: ["What unit?"],
        shared: true,
      },
      { role: "user" as const, text: "Hello", shared: false },
    ];
    const history = historyFor(messages, true);
    for (const share of [true, false]) {
      expect(
        historyFor(
          [
            ...messages,
            { role: "user", text: "Why A22?", shared: false, local: true },
            {
              role: "assistant",
              text: "Private run",
              shared: false,
              local: true,
            },
          ],
          share,
        ),
      ).toEqual(historyFor(messages, share));
    }
    expect(history[0]).toEqual({ role: "user", text: "M2" });
    expect(history[1].text).toContain("What unit?");
    expect(historyFor(messages, false)).toEqual([
      { role: "user", text: "Hello" },
    ]);
    expect(historyFor(Array(20).fill(messages[2]), false)).toHaveLength(12);
    expect(
      assistantRequest({
        context: "Plant map / M2",
        message: "change M2",
        history,
        targets,
      }),
    ).toBeTruthy();
    expect(() =>
      assistantReply(
        { reply: "Update", questions: [], changes: [staff] },
        targets,
        range.id,
      ),
    ).toThrow();
  });
  it("previews a focused correction independently and drops a proposal reverted to its original value", () => {
    const site = werkSite();
    const catalogue = assistantTargets(site);
    const list = previewChanges(site, catalogue, [
      capacity,
      range,
      staff,
      supply,
    ]);
    const update = edit(capacity.id, 325);
    const next = mergeProposals(
      list,
      [update],
      previewChanges(site, catalogue, [update]),
    );
    expect(next).toHaveLength(4);
    expect(next.at(-1)?.review).toMatchObject({
      before: "300 kg",
      after: "325 kg",
    });
    expect(next.find((p) => p.change.id === range.id)?.review.kind).toBe("add");
    expect(mergeProposals(next, [], [])).toEqual(next);
    const revert = edit(capacity.id, 300);
    expect(
      mergeProposals(next, [revert], previewChanges(site, catalogue, [revert])),
    ).toEqual(list.slice(1));
    expect(site.assets.find((a) => a.id === "M2")?.capacity).toBe(300);
  });
  it("guards independent partial commits against concurrent changes and rejects the whole stale selection", () => {
    const site = werkSite();
    const list = previewChanges(site, assistantTargets(site), [
      capacity,
      range,
      staff,
      supply,
    ]);
    const changed = applyAssistant(site, [edit(capacity.id, 340)]);
    const reviews = reviewProposals(assistantTargets(changed), list);
    expect(reviews[0].conflict).toBeTruthy();
    expect(reviews[1].conflict).toBeUndefined();
    expect(() => acceptChanges(changed, list)).toThrow();
    const accepted = acceptChanges(changed, list.slice(1));
    const machine = accepted.assets.find((a) => a.id === "M2")!;
    expect(machine.capacity).toBe(340);
    expect(machine.changeEvents?.resinCleaningCrew).toBe(2);
    expect(
      accepted.materials?.find((m) => m.id === "agent-h1")?.deliveryLeadDays,
    ).toBe(7);
    const remove = previewChanges(accepted, assistantTargets(accepted), [
      edit(range.id),
    ]);
    expect(remove[0].review.kind).toBe("remove");
    expect(() => acceptChanges(site, remove)).toThrow();
    expect(() =>
      acceptChanges(site, [{ ...list[0], result: "9999" }]),
    ).toThrow();
  });
});
