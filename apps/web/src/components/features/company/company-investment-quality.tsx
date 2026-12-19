"use client";

import { MarkdownDocument } from "@/components/editor/markdown-document";
import { DecisionEditor } from "@/components/editor/writing-dialog";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isScoreCurrents,
  isScoreHistory,
  scoreDimensions,
  type ScoreCurrent,
  type ScoreDimension,
  type ScoreStatus,
} from "@/lib/domain-contracts";
import { date, quantity, statusLabel } from "@/lib/display";

const scoreLabels: Record<ScoreDimension, string> = {
  DURABILITY_10Y: "10Y Durability",
  COMPOUNDER_QUALITY: "Compounder Quality",
  EXECUTION: "Execution",
  RISK: "Risk",
};

function displayScore({ assessment, definition }: ScoreCurrent) {
  if (!assessment) return "Not assessed";
  if (assessment.status !== "ASSESSED") return statusLabel(assessment.status);
  return `${quantity(assessment.score)} / ${quantity(definition.maximum_score)}`;
}

function AssessmentDetails({
  assessment,
}: {
  assessment: NonNullable<ScoreCurrent["assessment"]>;
}) {
  return (
    <div className="space-y-1.5">
      <MarkdownDocument value={assessment.rationale} />
      <p className="text-xs text-muted-foreground">
        Effective {date(assessment.effective_at)} · Recorded{" "}
        {date(assessment.recorded_at)} · {statusLabel(assessment.actor)}
      </p>
      {assessment.source && (
        <p className="break-words text-xs text-muted-foreground">
          Source: {assessment.source}
        </p>
      )}
      {assessment.superseded_assessment_id && (
        <p className="break-all text-xs text-muted-foreground">
          Corrects assessment {assessment.superseded_assessment_id}
        </p>
      )}
    </div>
  );
}

export function InvestmentQuality({ companyId }: { companyId: string }) {
  const [dimension, setDimension] = useState<ScoreDimension | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const current = useResearch(
    `companies/${encodeURIComponent(companyId)}/scores/current`,
    isScoreCurrents,
  );
  const history = useResearch(
    `companies/${encodeURIComponent(companyId)}/scores/history`,
    isScoreHistory,
    0,
    dimension !== null,
  );
  const selected = current.data?.find(
    (score) => score.definition.dimension === dimension,
  );
  const prior = history.data?.filter(
    (entry) =>
      entry.definition.dimension === dimension &&
      entry.assessment.id !== selected?.assessment?.id,
  );

  return (
    <section
      id="investment-quality"
      aria-labelledby="investment-quality-title"
      className="scroll-mt-5 space-y-3"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="investment-quality-title" className="text-xl font-semibold">
            Investment quality
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Four independent business assessments.
          </p>
        </div>
        {current.data && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            onClick={() => setEditorOpen(true)}
          >
            Record a new score assessment
          </Button>
        )}
      </header>
      {!current.data ? (
        <PendingOrError {...current} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {current.data.map((score) => {
            const { definition } = score;
            const risk = definition.directionality === "HIGHER_IS_RISK";
            return (
              <li key={definition.id}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setDimension(definition.dimension)}
                  className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/40 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {scoreLabels[definition.dimension]}
                    </span>
                    {risk && (
                      <span className="block text-xs text-muted-foreground">
                        Higher means greater risk
                      </span>
                    )}
                  </span>
                  <span className="text-right text-sm font-semibold tabular-nums">
                    {displayScore(score)}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 text-muted-foreground"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <DetailDrawer
        open={dimension !== null}
        onOpenChange={(open) => {
          if (!open) setDimension(null);
        }}
        title={
          dimension
            ? `${scoreLabels[dimension]} assessment`
            : "Score assessment"
        }
      >
        {selected ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-2xl font-semibold tabular-nums">
                {displayScore(selected)}
              </p>
              <p className="text-xs text-muted-foreground">
                Scale {quantity(selected.definition.minimum_score)}–
                {quantity(selected.definition.maximum_score)}{" "}
                {selected.definition.units} ·{" "}
                {selected.definition.directionality === "HIGHER_IS_RISK"
                  ? "Higher means greater risk"
                  : "Higher is better"}
              </p>
              {selected.assessment ? (
                <AssessmentDetails assessment={selected.assessment} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  No current assessment is recorded for this dimension.
                </p>
              )}
            </div>
            <div className="space-y-3 border-t pt-4">
              <h3 className="text-sm font-semibold">Score history</h3>
              {!prior ? (
                <PendingOrError error={history.error} retry={history.retry} />
              ) : prior.length ? (
                <ol className="space-y-3">
                  {prior.map((entry) => (
                    <li
                      key={entry.assessment.id}
                      className="space-y-1.5 border-l-2 pl-3"
                    >
                      <p className="text-sm font-semibold tabular-nums">
                        {displayScore(entry)}
                      </p>
                      <AssessmentDetails assessment={entry.assessment} />
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No earlier assessments.
                </p>
              )}
            </div>
          </div>
        ) : (
          <PendingOrError {...current} />
        )}
      </DetailDrawer>
      <DetailDrawer
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title="Record a new assessment"
        description="Saving adds a history entry linked to the current assessment."
      >
        {current.data ? (
          <ScoreEditor
            companyId={companyId}
            scores={current.data}
            changed={() => {
              current.retry();
              history.retry();
            }}
          />
        ) : (
          <PendingOrError {...current} />
        )}
      </DetailDrawer>
    </section>
  );
}

function ScoreEditor({
  companyId,
  scores,
  changed,
}: {
  companyId: string;
  scores: ScoreCurrent[];
  changed: () => void;
}) {
  const [dimension, setDimension] = useState<ScoreDimension>("DURABILITY_10Y");
  const [status, setStatus] = useState<ScoreStatus>("ASSESSED");
  const [score, setScore] = useState("");
  const [rationale, setRationale] = useState("");
  const [source, setSource] = useState("");
  const [effectiveAt, setEffectiveAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = scores.find(
    (item) => item.definition.dimension === dimension,
  );
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!selected) return;
        setBusy(true);
        setError(null);
        try {
          const response = await fetch(
            `/api/research/companies/${encodeURIComponent(companyId)}/score-assessments`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: AbortSignal.timeout(10000),
              body: JSON.stringify({
                dimension,
                score: status === "ASSESSED" ? score : null,
                status,
                effective_at: effectiveAt
                  ? new Date(effectiveAt).toISOString()
                  : new Date().toISOString(),
                rationale: rationale.trim(),
                actor: "LOCAL_USER",
                source: source.trim() || null,
                superseded_assessment_id: selected.assessment?.id ?? null,
              }),
            },
          );
          if (!response.ok)
            throw new Error(
              response.status === 409
                ? "A newer assessment exists. Reload scores before revising."
                : "The assessment could not be saved. Check the score and try again.",
            );
          setScore("");
          setRationale("");
          setSource("");
          changed();
        } catch (failure) {
          setError(
            failure instanceof Error && failure.message.startsWith("A newer")
              ? failure.message
              : "The assessment could not be saved. Check the services and try again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block text-xs font-medium">
        Score dimension
        <select
          value={dimension}
          disabled={busy}
          onChange={(event) => {
            setDimension(event.target.value as ScoreDimension);
            setScore("");
          }}
          className="mt-2 block h-10 w-full rounded-md border bg-card px-3 text-sm"
        >
          {scoreDimensions.map((value) => (
            <option key={value} value={value}>
              {scoreLabels[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-medium">
        Data-quality state
        <select
          value={status}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value as ScoreStatus;
            setStatus(next);
            if (next !== "ASSESSED") setScore("");
          }}
          className="mt-2 block h-10 w-full rounded-md border bg-card px-3 text-sm"
        >
          {(["ASSESSED", "MISSING", "UNAVAILABLE", "INVALID"] as const).map(
            (value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ),
          )}
        </select>
      </label>
      <label className="block text-xs font-medium">
        Score {status === "ASSESSED" ? "(required)" : "(leave blank)"}
        <input
          type="number"
          min={selected?.definition.minimum_score}
          max={selected?.definition.maximum_score}
          step="0.01"
          value={score}
          required={status === "ASSESSED"}
          disabled={busy || status !== "ASSESSED"}
          onChange={(event) => setScore(event.target.value)}
          className="mt-2 block h-10 w-full rounded-md border bg-card px-3 text-sm tabular-nums"
        />
        <span className="mt-1 block font-normal text-muted-foreground">
          {selected?.definition.minimum_score}–
          {selected?.definition.maximum_score} ·
          {selected?.definition.directionality === "HIGHER_IS_RISK"
            ? " higher means greater risk"
            : " higher is better"}
        </span>
      </label>
      <label className="block text-xs font-medium">
        Effective at (blank uses now)
        <input
          type="datetime-local"
          value={effectiveAt}
          onChange={(event) => setEffectiveAt(event.target.value)}
          disabled={busy}
          className="mt-2 block h-10 w-full rounded-md border bg-card px-3 text-sm"
        />
      </label>
      <label className="block text-xs font-medium sm:col-span-2">
        Rationale
        <textarea
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
          required
          maxLength={4000}
          rows={3}
          disabled={busy}
          className="mt-2 block w-full rounded-md border bg-card p-3 text-sm"
        />
      </label>
      <DecisionEditor
        company={companyId}
        scope={JSON.stringify([
          "assessment",
          dimension,
          selected?.assessment?.id,
          status,
          score,
        ])}
        context={JSON.stringify({
          dimension,
          status,
          score,
          prior: selected?.assessment?.rationale,
        })}
        note={rationale}
        limit={4000}
        disabled={busy}
        apply={setRationale}
      />

      <label className="block text-xs font-medium sm:col-span-2">
        Source URL or identifier (optional)
        <input
          value={source}
          onChange={(event) => setSource(event.target.value)}
          maxLength={1000}
          disabled={busy}
          className="mt-2 block h-10 w-full rounded-md border bg-card px-3 text-sm"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button disabled={busy || !rationale.trim()}>
          {busy ? "Saving…" : "Record score assessment"}
        </Button>
        <span className="text-xs text-muted-foreground">
          Actor: Local user · Definition v{selected?.definition.version}
        </span>
      </div>
      {error && (
        <div
          role="alert"
          className="space-y-2 text-xs text-destructive sm:col-span-2"
        >
          <p>{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={changed}>
            Reload scores
          </Button>
        </div>
      )}
    </form>
  );
}
