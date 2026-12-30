import { isEntry, backlogLimit, type BacklogEntry } from "./backlog-records";
import { checkWorkflow } from "./assistant-checks";
import { processId } from "./assistant-process";
import type { Workflow } from "./werk-process";
import type { Site } from "./model";
import type { ChatTarget } from "./assistant-types";

import type { components } from "@portfolio/contracts";
export type { BacklogEntry } from "./backlog-records";
export type BacklogFields = Pick<
  BacklogEntry,
  "component" | "purpose" | "priority" | "kind" | "rationale" | "question"
>;
export type BacklogRow = BacklogEntry & {
  live: "current" | "cleared" | "unavailable" | "unverified";
  canLocate: boolean;
  currentReason?: string;
};
export type BacklogBoard = {
  rows: BacklogRow[];
  processes: { id: string; name: string }[];
  selected: string;
  select: (id: string) => void;
  check: () => void;
  // Undefined on success, otherwise a visible validation error.
  save: (values: BacklogFields, id?: string) => string | undefined;
  status: (id: string, value: BacklogEntry["status"]) => void;
  prompt: (id: string) => string | undefined;
  locate: (id: string) => void;
  remove: (id: string) => void;
  download: () => void;
  notice?: string;
  busy: boolean;
  preview: boolean;
};

type Suggestion = components["schemas"]["TwinBacklogItem"];
const priority = { high: 0, medium: 1, low: 2 };
const clean = (text: string, n: number) =>
  Array.from(text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, " "))
    .slice(0, n)
    .join("")
    .trim();
const canonical = (text: string) =>
  text.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const scoped = (target: string, rule: string) =>
  target.length + ":" + target + ":" + rule;
const labelKey = (item: Suggestion) =>
  scoped(item.targetId, canonical(item.component));
export function processFindings(site: Site, model: Workflow): BacklogEntry[] {
  const targetId = processId(model.id);
  return checkWorkflow(site, model).map(({ key, blockId, ...finding }) => ({
    ...finding,
    component: clean(finding.component, 100),
    purpose: clean(finding.purpose, 300),
    rationale: clean(finding.rationale, 240),
    question: clean(finding.question, 240),
    id: "check:" + scoped(targetId, key),
    source: "check",
    scope: clean(model.name, 240),
    status: "open",
    targetId,
    blockId: blockId && blockId === clean(blockId, 180) ? blockId : "",
    rule: key,
  }));
}

export function assistantEntries(
  items: Suggestion[],
  targets: ChatTarget[],
): BacklogEntry[] {
  return items.map((item) => {
    const label = targets.find((t) => t.id === item.targetId)?.label ?? "";
    if (item.targetId && !label)
      throw Error("Check the referenced plant item.");
    return {
      ...item,
      component: item.component.trim(),
      purpose: item.purpose.trim(),
      rationale: item.rationale.trim(),
      question: item.question.trim(),
      id: "assistant:" + labelKey(item),
      scope: clean(label, 240),
      status: "open",
      source: "assistant",
      rule: "",
      blockId: "",
    };
  });
}

// Never replace a user decision, priority or correction on the next scan.
// Multiple rule hits with the same caption may refer to different handovers.
export function addEntries(previous: BacklogEntry[], incoming: BacklogEntry[]) {
  const items = [...previous];
  let skipped = 0;
  let linked = 0;
  for (const entry of incoming) {
    if (
      items.some(
        (p) =>
          p.id === entry.id ||
          (entry.rule &&
            p.rule === entry.rule &&
            p.targetId === entry.targetId),
      )
    )
      continue;
    if (!isEntry(entry)) {
      skipped++;
      continue;
    }
    // When a previously described gap becomes verifiable in this same
    // process, bind it once. Keep distinct physical anchors separate.
    const match = items.findIndex(
      (p) =>
        p.kind === entry.kind &&
        labelKey(p) === labelKey(entry) &&
        (!entry.rule || !p.rule),
    );
    if (match !== -1) {
      const prior = items[match];
      if (!entry.rule) continue;
      if (prior.status !== "resolved") {
        items[match] = { ...prior, rule: entry.rule, blockId: entry.blockId };
        linked++;
        continue;
      }
    }
    if (items.length >= backlogLimit) {
      skipped++;
      continue;
    }
    items.push(entry);
  }
  const added = items.length - previous.length;
  return { items: added || linked ? items : previous, added, skipped, linked };
}

export function checkSummary(
  entries: BacklogEntry[],
  added: number,
  skipped: number,
) {
  const n = entries.length;
  return (
    (n
      ? n + (n === 1 ? " finding" : " findings") + " · " + added + " new"
      : "No gaps found by these checks.") +
    (skipped
      ? " · " +
        skipped +
        " not added. Check the fields or remove dismissed items."
      : "")
  );
}

export function editEntry(
  items: BacklogEntry[],
  fields: BacklogFields,
  process?: { id: string; name: string },
  id?: string,
) {
  const prior = items.find((r) => r.id === id);
  if (id && !prior) throw Error("The backlog item has changed. Open it again.");
  if (!prior && items.length >= backlogLimit)
    throw Error("The backlog is full. Remove dismissed items first.");
  const row: BacklogEntry = {
    ...(prior ?? {
      id: crypto.randomUUID(),
      source: "manual",
      status: "open",
      scope: clean(process?.name ?? "", 240),
      targetId: process?.id ?? "",
      rule: "",
      blockId: "",
    }),
    component: fields.component.trim(),
    purpose: fields.purpose.trim(),
    priority: fields.priority,
    kind: fields.kind,
    rationale: fields.rationale.trim(),
    question: fields.question.trim(),
  };
  if (!isEntry(row))
    throw Error("Use single-line text and complete each field.");
  if (
    (!prior || labelKey(prior) !== labelKey(row)) &&
    items.some((r) => r.id !== id && labelKey(r) === labelKey(row))
  )
    throw Error(
      "An item with this name already exists here. Check all statuses.",
    );
  return prior
    ? items.map((item) => (item === prior ? row : item))
    : [...items, row];
}

export function backlogRows(
  items: BacklogEntry[],
  checked: Map<string, BacklogEntry[]>,
  available: Map<string, string>,
): BacklogRow[] {
  // The persisted record is a review decision. The state of a rule comes
  // only from the current committed model, including after undo and restore.
  return items
    .map((item): BacklogRow => {
      const canLocate = !!item.targetId && available.has(item.targetId);
      const hits = checked.get(item.targetId);
      const current = hits?.find((f) => f.rule === item.rule);
      const live =
        item.targetId && !canLocate
          ? "unavailable"
          : !item.rule
            ? "unverified"
            : current
              ? "current"
              : !hits || hits.some((f) => f.rule === "validation")
                ? "unavailable"
                : "cleared";
      const status =
        item.status === "dismissed"
          ? "dismissed"
          : live === "cleared"
            ? "resolved"
            : item.rule
              ? "open"
              : item.status;
      const changed =
        current &&
        [
          current.component !== item.component && current.component,
          current.purpose !== item.purpose && current.purpose,
          current.rationale !== item.rationale && current.rationale,
        ]
          .filter(Boolean)
          .join(" · ");
      return {
        ...item,
        scope: available.get(item.targetId) ?? item.scope,
        blockId: current?.blockId ?? item.blockId,
        canLocate,
        live,
        status,
        currentReason: changed || undefined,
      };
    })
    .sort(
      (a, b) =>
        priority[a.priority] - priority[b.priority] ||
        a.component.localeCompare(b.component, "en"),
    );
}

// Values may originate in imported documents, a model reply or manual edits.
// Force formula-like cells to text even in spreadsheets that strip whitespace.
function cell(text: string) {
  const safe = /^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function backlogCsv(rows: BacklogRow[]) {
  return (
    "\uFEFF" +
    [
      [
        "Priority",
        "Type",
        "Component",
        "Purpose",
        "Priority reason",
        "Question",
        "Scope",
        "Status",
        "Source",
        "Check",
        "Current evidence",
      ],
      ...rows.map((r) => [
        r.priority,
        r.kind,
        r.component,
        r.purpose,
        r.rationale,
        r.question,
        r.scope,
        r.status,
        r.source,
        r.live,
        r.currentReason ?? "",
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n") +
    "\r\n"
  );
}
