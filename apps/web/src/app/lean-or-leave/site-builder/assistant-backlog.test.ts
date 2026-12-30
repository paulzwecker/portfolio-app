import { describe, it, expect, vi } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { processId } from "./assistant-process";
import { applyAssistant, assistantTargets } from "./assistant-model";
import { localProcess } from "./assistant-process-examples";
import {
  assistantEntries,
  backlogRows,
  backlogCsv,
  processFindings,
  addEntries,
  editEntry,
  type BacklogEntry,
  type BacklogFields,
} from "./assistant-backlog";
import { normalizeDocument, differences } from "./project-model";
import { readLocalDraft, saveProject, readProject } from "./storage";
import { readBacklog } from "./backlog-records";
import { sharedTargets } from "./assistant-review";
import { previewReply } from "./assistant-local";

const fields: BacklogFields = {
  component: "Supplier escalation",
  purpose: "Notify Purchasing",
  priority: "high",
  rationale: "Critical delivery",
  kind: "component",
  question: "Which supplier?",
};
function fixture() {
  const { site } = baselineV7Study();
  const model = site.workflows![0],
    id = processId(model.id);
  const targets = assistantTargets(site, new Set([id]));
  const before = processFindings(site, model);
  const updated = applyAssistant(site, [localProcess(targets, "10", true)]);
  const after = processFindings(updated, updated.workflows![0]);
  return { site, id, targets, before, after, updated };
}
describe("Private component backlog", () => {
  it("tracks the confirmed model, including approve, undo, invalid edits and removal of the scope", () => {
    const { id, before, after } = fixture();
    const all = addEntries(before, after).items;
    const review = (checks: BacklogEntry[]) =>
      backlogRows(all, new Map([[id, checks]]), new Map([[id, "M2"]]));
    const receipt = (rows: ReturnType<typeof review>) =>
      rows.find((r) => r.id === before[0].id);
    expect(receipt(review(before))).toMatchObject({
      status: "open",
      live: "current",
    });
    expect(receipt(review(after))).toMatchObject({
      status: "resolved",
      live: "cleared",
    });
    expect(review(after).filter((r) => r.status === "open")).toHaveLength(6);
    expect(receipt(review(before))?.status).toBe("open");
    expect(
      receipt(review([{ ...before[0], rule: "validation" }])),
    ).toMatchObject({ live: "unavailable", status: "open" });
    expect(receipt(backlogRows(all, new Map(), new Map()))).toMatchObject({
      canLocate: false,
      live: "unavailable",
      status: "open",
    });
  });
  it("keeps decisions and edits through repeated checks and never merges different process anchors", () => {
    const { after, id } = fixture();
    const checked = after.map((r) => ({ ...r, status: "dismissed" as const }));
    const edited = editEntry(checked, fields, undefined, checked[0].id);
    expect(addEntries(edited, after).items).toBe(edited);
    const other = {
      ...after[0],
      id: "different",
      blockId: "another",
      rule: "different",
    };
    expect(addEntries(after, [other]).added).toBe(1);
    const current = backlogRows(
      edited,
      new Map([[id, after]]),
      new Map([[id, "M2"]]),
    );
    expect(current.every((r) => r.status === "dismissed")).toBe(true);
    expect(current.find((r) => r.id === checked[0].id)).toMatchObject({
      ...fields,
      currentReason: expect.stringContaining(after[0].rationale),
    });
  });
  it("binds a previously described assistant item to the exact rule, without overwriting an edit", () => {
    const { before, targets, id } = fixture();
    const existing = assistantEntries(
      [
        {
          ...fields,
          kind: "model",
          priority: "low",
          targetId: id,
          component: before[0].component,
        },
      ],
      targets,
    );
    const merge = addEntries(existing, before);
    expect(merge.items).toHaveLength(1);
    expect(merge.items[0]).toMatchObject({
      priority: "low",
      rule: before[0].rule,
      source: "assistant",
    });
    expect(addEntries(merge.items, before).items).toBe(merge.items);
    const [cleared] = backlogRows(
      merge.items,
      new Map([[id, []]]),
      new Map([[id, "Renamed process"]]),
    );
    expect(cleared).toMatchObject({
      status: "resolved",
      scope: "Renamed process",
    });
  });
  it("keeps hundreds of repeated model responses from overwriting manual triage", () => {
    const { targets, id } = fixture();
    const reply = previewReply({
      message:
        "Add supplier escalation after 3 late deliveries to the backlog.",
      targets: sharedTargets(targets, []),
      context: "Process",
      history: [],
    });
    expect(reply.changes).toEqual([]);
    const incoming = assistantEntries(reply.backlog!, targets);
    expect(incoming[0]).toMatchObject({
      targetId: id,
      priority: "medium",
      source: "assistant",
    });
    expect(() => assistantEntries(reply.backlog!, [])).toThrow();
    const edited = editEntry(incoming, fields, undefined, incoming[0].id);
    expect(addEntries(edited, Array(300).fill(incoming[0])).items).toBe(edited);
    expect(() => editEntry(edited, fields, { id, name: "M2" })).toThrow(
      /already exists/,
    );
    const full = Array.from({ length: 200 }, (_, i) => ({
      ...incoming[0],
      component: "Capability " + i,
      id: "task" + i,
    }));
    expect(addEntries(full, incoming)).toMatchObject({ added: 0, skipped: 1 });
  });
  it("round trips private records separately from site, weekly study, chat context and operator exports", () => {
    const { site, plan, options } = baselineV7Study();
    const backlog = editEntry([], { ...fields, question: "Internal QA note" });
    const doc = normalizeDocument({ site, study: { plan, options }, backlog });
    expect(doc.backlog).toEqual(backlog);
    expect(differences({ ...doc, backlog: undefined }, doc)).toEqual([
      "Private component backlog changed",
    ]);
    expect(
      JSON.stringify([
        doc.site,
        doc.study,
        sharedTargets(assistantTargets(doc.site), []),
      ]),
    ).not.toContain("Internal QA note");
    let stored = "";
    vi.stubGlobal("localStorage", {
      setItem: (_: string, s: string) => (stored = s),
      getItem: () => stored,
    });
    try {
      saveProject(site, backlog);
      expect(readLocalDraft()?.backlog).toEqual(backlog);
      expect(JSON.stringify(readProject())).not.toContain("Internal QA note");
      saveProject(site);
      expect(readLocalDraft()?.backlog).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("rejects malformed or duplicate private metadata and neutralises spreadsheet formulas", () => {
    const [item] = editEntry([], {
      ...fields,
      component: "=1+1",
      purpose: "@command",
      question: 'Include "COA", too?',
    });
    for (const entries of [
      [item, item],
      [{ ...item, id: " " }],
      [{ ...item, scope: "line\nbreak" }],
      [{ ...item, status: "done" }],
      [{ ...item, image: "private" }],
    ]) {
      expect(() => readBacklog(entries)).toThrow();
    }
    const csv = backlogCsv(backlogRows([item], new Map(), new Map()));
    expect(csv).toContain('"\'=1+1"');
    expect(csv).toContain('"\'@command"');
    expect(csv).toContain('"Include ""COA"", too?"');
  });
});
