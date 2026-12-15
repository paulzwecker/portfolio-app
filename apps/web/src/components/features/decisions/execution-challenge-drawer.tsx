"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  History,
  MessageSquareText,
  Send,
} from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { PendingOrError } from "@/components/app/empty-state";
import { SourceReference } from "@/components/app/source-reference";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import {
  dateTime,
  formatPercent,
  marketDate,
  statusLabel,
} from "@/lib/display";
import {
  challengeNoteMax,
  challengeQuestionMax,
  challengeQuestionMin,
  executionChallengeFollowHash,
  executionChallengeIsPending,
  executionChallengeListPath,
  executionChallengeRefreshInterval,
  executionChallengeStatus,
  isExecutionChallenge,
  isExecutionChallengeList,
  type ExecutionChallenge,
  type ExecutionChallengeDecision,
  type ExecutionChallengeEvidence,
} from "@/lib/execution-challenge";
import {
  executionReviewPaceLabel,
  type ExecutionReview,
  type ExecutionReviewRow,
} from "@/lib/execution-review";

type Props = {
  portfolioId: string;
  row: ExecutionReviewRow;
  run: NonNullable<ExecutionReview["current"]>;
  marketSession: string;
  challengeId?: string;
  onClose: () => void;
  onViewLatest?: () => void;
};

function percentage(value: string | null) {
  return formatPercent(value, 2, "Unavailable");
}

function EvidenceList({
  evidence,
}: {
  evidence: ExecutionChallengeEvidence[];
}) {
  if (!evidence.length) return null;
  return (
    <ul className="divide-y rounded-lg border">
      {evidence.map((entry) => (
        <li key={entry.key} className="space-y-2 px-3 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StatusIndicator
              label={statusLabel(entry.relationship)}
              tone={
                entry.relationship === "SUPPORTS"
                  ? "positive"
                  : entry.relationship === "CONTRADICTS"
                    ? "warning"
                    : "neutral"
              }
            />
            {entry.published_at ? (
              <span className="text-xs text-muted-foreground">
                Published {marketDate(entry.published_at)}
              </span>
            ) : entry.recorded_at ? (
              <span className="text-xs text-muted-foreground">
                Recorded {marketDate(entry.recorded_at)}
              </span>
            ) : null}
          </div>
          <SourceReference
            href={entry.source_url}
            label={entry.label}
            className="max-w-full"
          />
          <p className="text-xs leading-relaxed wrap-anywhere text-muted-foreground">
            {entry.detail}
          </p>
        </li>
      ))}
    </ul>
  );
}

function OriginalReview({
  row,
  run,
}: {
  row: Props["row"];
  run: Props["run"];
}) {
  const review = row.recommendation;
  const inputs = row.inputs;
  const cited = review
    ? (row.evidence ?? []).filter((entry) =>
        review.evidence_keys.includes(entry.key),
      )
    : [];
  return (
    <section aria-label="Original review" className="space-y-3">
      {review && (
        <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
          <p className="text-xs font-medium text-muted-foreground">
            Agent recommendation
          </p>
          <p className="text-base font-semibold leading-tight">
            {executionReviewPaceLabel(review.pace)}
          </p>
          <p className="text-sm leading-relaxed wrap-anywhere">
            {review.rationale}
          </p>
          <p className="border-t border-primary/15 pt-2 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
            <span className="font-medium text-foreground">
              Review again when{" "}
            </span>
            {review.next_check}
          </p>
        </div>
      )}
      <div className="space-y-1.5 rounded-xl border bg-background/35 p-3.5">
        <p className="text-xs font-medium text-muted-foreground">Calculator</p>
        {row.baseline_pace && (
          <p className="text-sm font-semibold">
            {executionReviewPaceLabel(row.baseline_pace)}
          </p>
        )}
        <p className="text-sm leading-relaxed wrap-anywhere text-muted-foreground">
          {row.baseline_reason}
        </p>
      </div>
      {(inputs || cited.length > 0) && (
        <details className="group rounded-xl border px-3.5 py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            Inputs and cited evidence
            <ChevronDown
              className="size-4 shrink-0 text-muted-foreground group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">
              Review recorded {dateTime(run.completed_at)}
            </p>
            {inputs && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-muted/45 p-3 text-xs sm:grid-cols-4">
                {[
                  ["Expected IRR", percentage(inputs.expected_irr)],
                  ["Model hurdle", percentage(inputs.hurdle)],
                  ["Modeled upside", percentage(inputs.weighted_upside)],
                  [
                    "Estimate trend",
                    statusLabel(inputs.estimate_momentum_direction),
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="mt-1 font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {cited.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {cited.map((entry) => (
                  <li key={entry.key} className="px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="font-medium wrap-anywhere">
                        {entry.label}
                      </span>
                      {entry.recorded_at && (
                        <span className="text-muted-foreground">
                          {marketDate(entry.recorded_at)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 leading-relaxed wrap-anywhere text-muted-foreground">
                      {entry.detail}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      )}
    </section>
  );
}

function ChallengeStatus({ item }: { item: ExecutionChallenge }) {
  return (
    <StatusIndicator
      status={item.status}
      label={executionChallengeStatus(item)}
      tone={
        item.result?.outcome === "PROPOSED_UPDATE" && !item.decision
          ? "warning"
          : item.result?.outcome === "INCONCLUSIVE"
            ? "neutral"
            : item.decision?.action === "REJECT"
              ? "neutral"
              : undefined
      }
    />
  );
}

function ProposalDecision({
  item,
  busy,
  acceptanceEnabled,
  onDecision,
}: {
  item: ExecutionChallenge;
  busy: boolean;
  acceptanceEnabled: boolean;
  onDecision: (
    action: ExecutionChallengeDecision,
    note: string,
  ) => Promise<boolean>;
}) {
  const [action, setAction] = useState<ExecutionChallengeDecision | null>(null);
  const [note, setNote] = useState("");
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const proposal = item.result?.proposal;
  if (!proposal) return null;

  function chooseAction(next: ExecutionChallengeDecision) {
    setAction(next);
    requestAnimationFrame(() => noteRef.current?.focus());
  }
  return (
    <details className="group rounded-lg border bg-background/35">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-3 text-sm font-semibold focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Review thesis change
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-3 border-t px-3 pb-3 pt-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="min-w-0 rounded-lg border p-3">
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              Previous statement
            </p>
            <p className="text-sm leading-relaxed wrap-anywhere">
              {proposal.previous_statement ?? "New thesis claim"}
            </p>
          </div>
          <div className="min-w-0 rounded-lg border border-primary/25 bg-primary/5 p-3">
            <p className="mb-1 text-xs font-medium text-primary">
              Proposed statement
            </p>
            <p className="text-sm leading-relaxed wrap-anywhere">
              {proposal.statement}
            </p>
          </div>
        </div>
        <div className="space-y-1 text-xs leading-relaxed">
          <p className="wrap-anywhere">
            <span className="font-medium">Reason </span>
            {proposal.rationale}
          </p>
          {proposal.uncertainty && (
            <p className="wrap-anywhere text-muted-foreground">
              <span className="font-medium">Uncertainty </span>
              {proposal.uncertainty}
            </p>
          )}
        </div>
        {item.decision ? (
          <p className="border-t pt-2 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
            {executionChallengeStatus(item)} ·{" "}
            {dateTime(item.decision.decided_at)}
            {item.decision.note && (
              <span className="block">{item.decision.note}</span>
            )}
          </p>
        ) : (
          <div className="space-y-3 border-t pt-3">
            {action ? (
              <form
                className="space-y-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (await onDecision(action, note.trim())) {
                    setAction(null);
                    setNote("");
                  }
                }}
              >
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>
                    Decision note{" "}
                    <span className="font-normal text-muted-foreground">
                      optional
                    </span>
                  </span>
                  <textarea
                    ref={noteRef}
                    className="block min-h-20 w-full rounded-md border bg-background px-2.5 py-2 text-sm font-normal focus-visible:outline-ring"
                    rows={2}
                    maxLength={challengeNoteMax}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={
                      busy || (action === "ACCEPT" && !acceptanceEnabled)
                    }
                    size="sm"
                    type="submit"
                  >
                    {action === "ACCEPT"
                      ? "Confirm acceptance"
                      : "Confirm decline"}
                  </Button>
                  <Button
                    disabled={busy}
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setAction(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    type="button"
                    disabled={busy || !acceptanceEnabled}
                    onClick={() => chooseAction("ACCEPT")}
                  >
                    Accept thesis update
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    disabled={busy}
                    onClick={() => chooseAction("REJECT")}
                  >
                    Decline proposal
                  </Button>
                </div>
                {!acceptanceEnabled && (
                  <p className="text-xs text-muted-foreground">
                    Thesis acceptance is currently unavailable.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

async function postChallenge(path: string, value: Record<string, string>) {
  const response = await fetch(`/api/research/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const detail =
      typeof body === "object" &&
      body !== null &&
      "detail" in body &&
      typeof body.detail === "string" &&
      body.detail.length <= 280
        ? body.detail
        : null;
    return { item: null, detail };
  }
  const item: unknown = await response.json();
  return { item: isExecutionChallenge(item) ? item : null, detail: null };
}

export function ExecutionChallengeDrawer({
  portfolioId,
  row,
  run,
  marketSession,
  challengeId,
  onClose,
  onViewLatest,
}: Props) {
  const [onlyId, setOnlyId] = useState(challengeId);
  const [selectedId, setSelectedId] = useState(challengeId);
  const [saved, setSaved] = useState<ExecutionChallenge | null>(null);
  const [editing, setEditing] = useState(false);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const questionButtonRef = useRef<HTMLButtonElement>(null);
  const findingRef = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const list = useResearch(
    executionChallengeListPath(portfolioId, {
      run_id: run.id,
      company_id: row.company_id,
      challenge_id: onlyId,
    }),
    isExecutionChallengeList,
    executionChallengeRefreshInterval,
    row.recommendation !== null,
  );
  const records = (list.data?.items ?? []).filter(
    (item) =>
      item.portfolio_id === portfolioId &&
      item.run_id === run.id &&
      item.company_id === row.company_id,
  );
  const choices =
    saved && !records.some((item) => item.id === saved.id)
      ? [saved, ...records]
      : records;
  const active = selectedId
    ? choices.find((item) => item.id === selectedId)
    : choices[0];
  const pending = active && executionChallengeIsPending(active);
  const basePath = executionChallengeListPath(portfolioId);

  function startQuestion() {
    setError(null);
    setEditing(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function focusFinding() {
    requestAnimationFrame(() => findingRef.current?.focus());
  }

  function showError(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  async function mutate(
    path: string,
    payload: Record<string, string>,
    expectedId?: string,
  ) {
    setError(null);
    setBusy(true);
    try {
      const { item, detail } = await postChallenge(path, payload);
      if (
        !item ||
        item.portfolio_id !== portfolioId ||
        item.run_id !== run.id ||
        item.company_id !== row.company_id ||
        (expectedId !== undefined && item.id !== expectedId)
      ) {
        showError(
          detail ??
            "The action could not be verified. Check the challenge history before retrying.",
        );
        return false;
      }
      setSaved(item);
      setSelectedId(item.id);
      list.retry();
      window.dispatchEvent(new Event("portfolio:data-refreshed"));
      focusFinding();
      return true;
    } catch {
      showError(
        "The action could not be verified. Check the challenge history before retrying.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < challengeQuestionMin) {
      showError("Enter a question with at least 10 characters.");
      return;
    }
    if (
      await mutate(basePath, {
        run_id: run.id,
        company_id: row.company_id,
        question: trimmed,
      })
    ) {
      setOnlyId(undefined);
      setQuestion("");
      setEditing(false);
    }
  }

  return (
    <DetailDrawer
      open
      title="Why this pace?"
      description={`${row.company_name} · ${row.ticker} · Close ${marketDate(marketSession)}`}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <div className="space-y-5">
        <OriginalReview row={row} run={run} />
        {row.recommendation !== null && (
          <section
            aria-labelledby="execution-challenge-heading"
            className="space-y-3 border-t pt-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                id="execution-challenge-heading"
                className="flex items-center gap-2 text-sm font-semibold"
              >
                <MessageSquareText
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                Challenge the rationale
              </h3>
              {list.data?.enabled && !editing && !pending && (
                <Button
                  ref={questionButtonRef}
                  size="sm"
                  type="button"
                  onClick={startQuestion}
                >
                  {active ? "Ask another question" : "Challenge this rationale"}
                </Button>
              )}
            </div>
            {list.error && (
              <PendingOrError
                error="Challenge history is unavailable."
                retry={list.retry}
              />
            )}
            {!list.data && !list.error && !active && (
              <p role="status" className="text-sm text-muted-foreground">
                Loading challenges…
              </p>
            )}
            {list.data && !list.data.enabled && (
              <p className="text-sm text-muted-foreground">
                New challenges are currently unavailable.
              </p>
            )}
            {list.data && onlyId && !active && (
              <p className="text-sm text-muted-foreground">
                This saved challenge could not be found.
              </p>
            )}
            {onlyId && (
              <Button
                variant="link"
                size="sm"
                type="button"
                className="min-h-8 px-0 text-xs"
                onClick={() => {
                  if (!active) setSelectedId(undefined);
                  setOnlyId(undefined);
                }}
              >
                All challenges for this recommendation
              </Button>
            )}
            {editing && (
              <form
                onSubmit={submitQuestion}
                className="space-y-3 rounded-xl border bg-background/35 p-3.5"
              >
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>Your question</span>
                  <textarea
                    ref={inputRef}
                    className="block min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm font-normal focus-visible:outline-ring"
                    placeholder="What evidence should the agent reconsider?"
                    rows={3}
                    value={question}
                    maxLength={challengeQuestionMax}
                    required
                    aria-describedby="execution-challenge-question-help"
                    onChange={(event) => setQuestion(event.target.value)}
                  />
                </label>
                <p
                  id="execution-challenge-question-help"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  Point to a specific claim, input, or source from this
                  recommendation.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} size="sm" type="submit">
                    <Send className="size-3.5" aria-hidden="true" />
                    {busy ? "Sending…" : "Send for review"}
                  </Button>
                  <Button
                    disabled={busy}
                    size="sm"
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      requestAnimationFrame(() =>
                        questionButtonRef.current?.focus(),
                      );
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
            {error && (
              <p
                ref={errorRef}
                tabIndex={-1}
                role="alert"
                className="rounded-md border border-warning/30 bg-warning/10 p-2.5 text-sm outline-none"
              >
                {error}
              </p>
            )}
            {active && (
              <article
                key={active.id}
                ref={findingRef}
                tabIndex={-1}
                aria-label="Saved challenge"
                className="space-y-3 rounded-xl border p-3.5 outline-none"
              >
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-1"
                  role="status"
                >
                  <ChallengeStatus item={active} />
                  <span className="text-xs text-muted-foreground">
                    {dateTime(active.created_at)}
                  </span>
                </div>
                <blockquote className="whitespace-pre-wrap border-l-2 border-primary/35 pl-3 text-sm font-medium leading-relaxed wrap-anywhere">
                  {active.question}
                </blockquote>
                {pending && (
                  <div className="space-y-1 text-sm leading-relaxed text-muted-foreground">
                    <p>
                      {active.status === "QUEUED"
                        ? "Your question is saved. The agent will pick it up shortly."
                        : "The agent is checking the evidence."}
                    </p>
                    <a
                      href={executionChallengeFollowHash(active.id)}
                      onClick={onClose}
                      className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      Follow in Portfolio Review{" "}
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
                {active.status === "FAILED" && (
                  <div className="space-y-2">
                    <p className="text-sm wrap-anywhere text-muted-foreground">
                      {active.error_message ??
                        "The evidence review could not be completed."}
                    </p>
                    {active.retryable && list.data?.enabled && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void mutate(basePath, {
                            run_id: run.id,
                            company_id: row.company_id,
                            question: active.question,
                          })
                        }
                      >
                        Retry this challenge
                      </Button>
                    )}
                  </div>
                )}
                {active.result && (
                  <>
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold">Agent finding</h4>
                      <p className="text-sm leading-relaxed wrap-anywhere">
                        {active.result.summary}
                      </p>
                    </div>
                    {active.result.evidence.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold">
                          Sources considered
                        </h4>
                        <EvidenceList evidence={active.result.evidence} />
                      </div>
                    )}
                    <ProposalDecision
                      key={active.id}
                      item={active}
                      acceptanceEnabled={list.data?.acceptance_enabled ?? false}
                      busy={busy}
                      onDecision={(action, note) =>
                        mutate(
                          `${basePath}/${active.id}/decision`,
                          { action, note },
                          active.id,
                        )
                      }
                    />
                    {active.decision?.action === "ACCEPT" && (
                      <div className="space-y-1 rounded-lg border border-positive/25 bg-positive/5 p-3 text-xs leading-relaxed">
                        <p>
                          The thesis revision is saved. Execution will refresh
                          from the accepted evidence.
                        </p>
                        <div className="flex flex-wrap gap-x-3">
                          <Link
                            className="inline-flex min-h-8 items-center gap-1 font-medium text-primary hover:underline"
                            href={`/portfolio/company/${row.company_id}#investment-thesis`}
                          >
                            Open company thesis{" "}
                            <ArrowUpRight
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </Link>
                          {onViewLatest && (
                            <Button
                              variant="link"
                              size="sm"
                              type="button"
                              className="min-h-8 px-0 text-xs"
                              onClick={onViewLatest}
                            >
                              View latest execution
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </article>
            )}
            {choices.length > 1 && (
              <details className="rounded-lg border px-3 py-2.5">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-medium focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                  <History
                    aria-hidden="true"
                    className="size-4 text-muted-foreground"
                  />
                  Challenge history
                </summary>
                <ul className="mt-2 divide-y">
                  {choices.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={active?.id === item.id}
                        className="flex w-full items-start justify-between gap-3 rounded-md py-2.5 text-left text-xs hover:text-primary focus-visible:outline-ring"
                        onClick={() => {
                          setSelectedId(item.id);
                          setEditing(false);
                          setError(null);
                          focusFinding();
                        }}
                      >
                        <span className="line-clamp-2 wrap-anywhere">
                          {item.question}
                        </span>
                        <span className="shrink-0 text-muted-foreground">
                          {executionChallengeStatus(item)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
        <Link
          href={`/portfolio/company/${row.company_id}`}
          className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-ring"
        >
          Company research{" "}
          <ArrowDownRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </DetailDrawer>
  );
}
