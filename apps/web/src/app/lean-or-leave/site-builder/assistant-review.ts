import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import {
  applyAssistant,
  assistantTargets,
  type ModelTarget,
} from "./assistant-model";
import type {
  AssistantMessage,
  ChatChange,
  ChatTarget,
  ReviewChange,
} from "./assistant-types";
import type { Site } from "./model";

export type Message = AssistantMessage & {
  shared: boolean;
  questions?: string[];
};
export type Proposal = {
  source: ModelTarget;
  change: ChatChange;
  result: string;
  review: ReviewChange;
};

function withUnit(target: ChatTarget) {
  return [target.current, target.unit].filter(Boolean).join(" ");
}

export function previewChanges(
  site: Site,
  catalogue: ModelTarget[],
  changes: ChatChange[],
) {
  if (!changes.length) return [];
  const preview = assistantTargets(applyAssistant(site, changes));
  const proposals: Proposal[] = [];
  for (const change of changes) {
    const source = catalogue.find((t) => t.id === change.id);
    const target = preview.find((t) => t.id === change.id);
    if (!source || !target) throw Error("The referenced field is unavailable.");
    if (source.current === target.current) continue;
    proposals.push({
      source,
      change,
      result: target.current,
      review: {
        id: change.id,
        label: source.label,
        before: withUnit(source),
        after: withUnit(target),
        impact: source.impact,
        reason: change.reason,
        assumption: change.assumption,
        kind:
          change.values.length === 0
            ? "remove"
            : source.configured
              ? "edit"
              : "add",
      },
    });
  }
  return proposals;
}

// A reply is a delta. An explanation, unrelated question or revision of one
// field never discards the pending edits on other fields.
export function mergeProposals(
  previous: Proposal[],
  changes: ChatChange[],
  incoming: Proposal[],
) {
  const replaced = new Set(changes.map((c) => c.id));
  const result = [
    ...previous.filter((p) => !replaced.has(p.change.id)),
    ...incoming,
  ];
  if (result.length > 30)
    throw Error(
      "Review your pending changes first. You can compare up to 30 at once.",
    );
  return result;
}

export function reviewProposals(
  catalogue: ModelTarget[],
  proposals: Proposal[],
) {
  return proposals.map(({ source, review }) => {
    const current = catalogue.find((t) => t.id === source.id);
    return current &&
      current.fingerprint === source.fingerprint &&
      current.current === source.current
      ? review
      : {
          ...review,
          conflict: current
            ? "This field or its dependencies changed. Ask again using the latest plant."
            : "This field is no longer available.",
        };
  });
}

// Re-evaluate the exact selection against the current site, including the
// consequences of accepting just part of a suggestion. Never restore a copy
// captured at request time over the planner's later edits.
export function acceptChanges(site: Site, selected: Proposal[]) {
  if (
    !selected.length ||
    reviewProposals(assistantTargets(site), selected).some((c) => c.conflict)
  )
    throw Error(
      "The plant changed. Review the affected suggestions before accepting.",
    );
  const next = applyAssistant(
    site,
    selected.map((p) => p.change),
  );
  const after = assistantTargets(next);
  if (
    selected.some(
      (p) => after.find((t) => t.id === p.change.id)?.current !== p.result,
    )
  )
    throw Error(
      "The changes depend on one another. Review and accept them together.",
    );
  return next;
}

export function sharedTargets(
  catalogue: ModelTarget[],
  proposals: Proposal[],
  focusId?: string,
): ChatTarget[] {
  const reviews = reviewProposals(catalogue, proposals);
  // Only these display fields are shared. Technical IDs refer to editable
  // inputs, never to named employees, orders or private project documents.
  const rank = (t: ModelTarget) =>
    proposals.some((p) => p.change.id === t.id)
      ? 0
      : focusId && t.assetId === focusId
        ? 1
        : 2;
  const subset = catalogue.toSorted((a, b) => rank(a) - rank(b)).slice(0, 160);
  const encoder = new TextEncoder();
  let budget = 125000;
  return subset
    .map(({ id, label, kind, current, unit, impact }) => {
      const p = proposals.findIndex((p) => p.change.id === id);
      return {
        id,
        label,
        kind,
        current,
        unit,
        impact,
        ...(p >= 0 &&
          !reviews[p].conflict && {
            pending: [
              proposals[p].result,
              proposals[p].change.assumption ? "Assumption" : "Proposal",
              proposals[p].change.reason,
            ]
              .join(" · ")
              .slice(0, 300),
          }),
      };
    })
    .filter((t) => {
      // Preserve space for the request and its most recent conversation.
      // The local preview shows exactly this same bounded selection.
      const bytes = encoder.encode(JSON.stringify(t)).length + 1;
      if (bytes > budget) return false;
      budget -= bytes;
      return true;
    });
}

export function historyFor(messages: Message[], includeContext: boolean) {
  // Turning off sharing starts a fresh context boundary. No filenames,
  // attachments, or old assistant quotes from shared turns cross it.
  const first = includeContext
    ? 0
    : messages.findLastIndex((m) => m.shared) + 1;
  const history = messages
    .slice(Math.max(first, messages.length - 12))
    .map(({ role, text, questions }) => ({
      role,
      text: [text, ...(questions ?? [])].join("\n").slice(0, 6000),
    }));
  const encoder = new TextEncoder();
  while (
    history.length &&
    encoder.encode(JSON.stringify(history)).length > 35000
  )
    history.shift();
  return history;
}

const failures: Record<number, string> = {
  401: "Sign in as the plant owner to use the assistant.",
  403: "Only the plant owner can use the assistant.",
  413: "Choose a smaller image or shorten the message.",
  422: "Check your message and the selected plant context.",
  429: "The assistant is busy. Please try again in a moment.",
  503: "The assistant is unavailable in this workspace.",
};

export async function chat(
  request: {
    message: string;
    image?: string;
    history: ReturnType<typeof historyFor>;
    context: string;
    targets: ChatTarget[];
    focus?: string;
  },
  signal: AbortSignal,
) {
  let res: Response;
  try {
    res = await fetch("/api/lean-or-leave/assistant/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(160000)]),
    });
  } catch {
    throw Error(
      "The assistant could not be reached. Check the connection and try again.",
    );
  }
  if (!res.ok)
    throw Error(
      failures[res.status] ??
        "The assistant could not complete this request. Try a more focused question.",
    );
  try {
    return assistantReply(await res.json(), request.targets, request.focus);
  } catch {
    throw Error(
      "The response could not be verified. Your plant and suggestions are unchanged.",
    );
  }
}
