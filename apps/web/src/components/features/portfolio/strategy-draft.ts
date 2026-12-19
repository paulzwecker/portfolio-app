import type { StrategyResponse, StrategyEdit } from "@/lib/strategy";

export type Fields = {
  markdown: string;
  horizon: string;
  requiredReturn: string;
  cap: string;
};
export type Snapshot = Fields & {
  number: number;
  author: "You" | "Agent" | "Initial" | "Restore";
  at: string;
  restoredFrom?: number;
};
export type StrategyDraft = Fields & {
  base: number;
  reason: string;
  versions?: Snapshot[];
  turns?: {
    question: string;
    reply: string;
    version: number;
    agent?: StrategyResponse["agent"];
    decision?: "Applied" | "Partially applied" | "Dismissed";
  }[];
  outdated?: boolean;
  pending?: {
    runId?: string;
    skip?: number[];
    version: number;
    edits: StrategyEdit[];
  };
  accepted?: StrategyEdit[];
};

export function sameFields(a: Fields, b: Fields) {
  return (
    a.markdown === b.markdown &&
    a.horizon === b.horizon &&
    a.requiredReturn === b.requiredReturn &&
    a.cap === b.cap
  );
}
export function checkpoint(
  draft: StrategyDraft,
  author: Snapshot["author"] = "You",
  restoredFrom?: number,
): StrategyDraft {
  const latest = draft.versions?.at(-1);
  if (latest && sameFields(draft, latest)) return draft;
  const { horizon, requiredReturn, cap, markdown } = draft;
  const next: Snapshot = {
    horizon,
    requiredReturn,
    cap,
    markdown,
    number: (latest?.number ?? 0) + 1,
    author: latest ? author : "Initial",
    restoredFrom,
    at: new Date().toISOString(),
  };
  return {
    ...draft,
    outdated: !!draft.pending || draft.outdated,
    pending: undefined,
    versions: [...(draft.versions ?? []).slice(-19), next],
  };
}
export function restore(draft: StrategyDraft, target: Snapshot) {
  const { horizon, requiredReturn, cap, markdown } = target;
  return checkpoint(
    { ...checkpoint(draft), horizon, requiredReturn, cap, markdown },
    "Restore",
    target.number,
  );
}
export function fitsHistory(edits: StrategyEdit[]) {
  return (
    edits.length <= 128 &&
    edits.reduce((n, e) => n + e.before.length + e.after.length, 0) <= 96000
  );
}
