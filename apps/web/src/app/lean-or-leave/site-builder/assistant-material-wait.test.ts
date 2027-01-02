import { describe, expect, it } from "vitest";
import { departmentStaff } from "./department-staff";
import { materialWaitStudy } from "./material-wait.fixture";
import { simulateWeek } from "./week-engine";
import { assistantTargets } from "./assistant-model";
import { processId } from "./assistant-process";
import { resolveRequest } from "./assistant-resolution";
import {
  acceptChanges,
  previewChanges,
  reviseProposals,
} from "./assistant-review";
import {
  materialWaitAnswer,
  materialWaitQuestion,
} from "./assistant-material-wait";
import { materialWaits } from "./material-wait";

const examples = [
  ["approval", "Purchase approval", "Purchasing"],
  ["unload", "Unload truck", "Warehouse"],
  ["inspection", "Laboratory test", "Lab"],
] as const;

describe("Trace a material wait and review one explicit correction", () => {
  it.each(examples)(
    "finds and corrects %s without changing another step",
    (blockId, name, owner) => {
      const { site, plan, options } = materialWaitStudy(blockId);
      const run = simulateWeek(site, plan, options);
      const waits = materialWaits(site, run);
      const explanation = materialWaitAnswer(site, waits, true);
      for (const fact of [
        "M2",
        "A01-1",
        "IN-base-A01-1-mix",
        "260 min",
        name,
        owner,
        "180 min",
      ])
        expect(explanation).toContain(fact);
      if (blockId === "approval") expect(explanation).toContain("120 min late");
      const focus = { modelId: "goods", blockId };
      const catalogue = assistantTargets(
        site,
        new Set([processId(focus.modelId)]),
      );
      const text = "Setze die Dauer von „" + name + "“ von 180 auf 60 Minuten";
      const response = resolveRequest(
        site,
        catalogue,
        text,
        undefined,
        undefined,
        focus,
      );
      expect(response?.kind).toBe("review");
      if (response?.kind !== "review") throw Error("No proposal");
      const draft = reviseProposals(
        site,
        catalogue,
        [],
        response.proposal.changes,
      );
      expect(draft).toHaveLength(1);
      expect(
        site
          .workflows!.find((w) => w.id === "goods")!
          .graph.blocks.find((b) => b.id === blockId)!.minutes,
      ).toBe(180);
      const corrected = acceptChanges(site, draft);
      expect(corrected.workflows!.find((w) => w.id === "goods")!.graph).toEqual(
        materialWaitStudy().site.workflows!.find((w) => w.id === "goods")!
          .graph,
      );
      const revised = materialWaits(
        corrected,
        simulateWeek(corrected, plan, options),
      );
      expect(materialWaitAnswer(corrected, revised, true)).toContain("140 min");
    },
  );
  it("separates late delivery from purchase approval and follows the selected wait", () => {
    const { site, plan, options } = materialWaitStudy();
    site.inventory![0].delayHours = 2;
    const waits = materialWaits(site, simulateWeek(site, plan, options));
    const first = materialWaitAnswer(site, waits, false);
    expect(first).toContain("Delivery 120 min late");
    expect(first).not.toContain("Supplier commitment");
    expect(first).toContain("read-only");
    const selection = [...waits, { ...waits[0], lotId: "Another order" }];
    expect(materialWaitAnswer(site, selection, true, 1)).toContain(
      "Another order",
    );
    expect(materialWaitAnswer(site, selection, true)).not.toContain(
      "Another order",
    );
  });
  it("presents a pending approval as elapsed waiting and does not suggest shortening the task", () => {
    const { site, plan, options } = materialWaitStudy();
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Purchasing = { Früh: 0, Spät: 0, Nacht: 0 };
    const waits = materialWaits(site, simulateWeek(site, plan, options));
    const answer = materialWaitAnswer(site, waits, true);
    expect(answer).toContain("Still pending at the cutoff");
    expect(answer).toContain("Purchase approval");
    expect(answer).toContain("Elapsed time includes queues");
    expect(answer).toContain("resource availability");
    expect(answer).not.toContain("Released");
  });
  it("identifies a hold rather than highlighting a completed step as a delay", () => {
    const { site, plan, options } = materialWaitStudy();
    const lab = site
      .workflows!.find((w) => w.id === "goods")!
      .graph.blocks.find((b) => b.id === "inspection")!;
    lab.outcomes!.forEach((o, i) => (o.probability = i === 1 ? 100 : 0));
    const waits = materialWaits(site, simulateWeek(site, plan, options));
    const answer = materialWaitAnswer(site, waits, true);
    expect(answer).toContain("On hold");
    expect(answer).toContain(waits[0].supplies[0].stopReason);
    expect(answer).not.toContain("Check first");
    expect(answer).not.toContain("Released");
  });
  it("uses only the selected activity on the open canvas and revalidates the old value", () => {
    const { site } = materialWaitStudy("approval");
    const catalogue = assistantTargets(site, new Set([processId("goods")]));
    const text =
      "Change the duration of “Purchase approval” from 180 min to 60 min";
    const ask = (sentence: string, blockId?: string) =>
      resolveRequest(site, catalogue, sentence, undefined, undefined, {
        modelId: "goods",
        blockId,
      });
    expect(ask(text)?.kind).toBe("ask");
    expect(ask(text, "unload")?.kind).toBe("ask");
    expect(ask(text.replace("180", "179"), "approval")?.kind).toBe("ask");
    expect(ask(text.replace("60 min", "1000001 min"), "approval")?.kind).toBe(
      "ask",
    );
    expect(ask(text + "?", "approval")?.kind).not.toBe("review");
    expect(ask(text + " and remove lab", "approval")?.kind).not.toBe("review");
    const review = ask(text, "approval");
    if (review?.kind !== "review") throw Error("No proposal");
    const drafts = previewChanges(site, catalogue, review.proposal.changes);
    const changed = structuredClone(site);
    changed
      .workflows!.find((w) => w.id === "goods")!
      .graph.blocks.find((b) => b.id === "approval")!.minutes = 90;
    expect(() => acceptChanges(changed, drafts)).toThrow(/changed/);
  });
  it("keeps questions separate from edits and reports missing evidence", () => {
    expect(materialWaitQuestion("Warum wartet der Mischer auf Material?")).toBe(
      true,
    );
    expect(materialWaitQuestion("Why is the mixer waiting for material?")).toBe(
      true,
    );
    expect(
      materialWaitQuestion(
        "Warum wartet der Mischer auf Material? Ändere die Dauer.",
      ),
    ).toBe(false);
    const { site } = materialWaitStudy();
    expect(materialWaitAnswer(site, [], true)).toContain("No material wait");
  });
});
