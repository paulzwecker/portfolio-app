"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { dateOnly, dateTime, formatPercent } from "@/lib/display";
import {
  isCompanyInvestmentThesis,
  isResearchQueue,
  type InvestmentThesisEvidence,
  type InvestmentThesisStream,
} from "@/lib/domain-contracts";
import {
  assumptionAmount,
  claimStatuses,
  conditionTypes,
  isModelNarrative,
  modelConditionAnchor,
  sourceLink,
  sourceRelationships,
  yearLabel,
  type NarrativeCondition,
} from "@/lib/model-narrative";
import {
  textLink,
  type ModelScope,
} from "./earnings-expectations/capture-form";
import { ModelNarrativeForm } from "./model-narrative-form";
import {
  dcfAssumptionLabels,
  type DcfAssumption,
} from "./model-evidence-review-link";

type AssumptionHref = (
  scenario: DcfAssumption["scenario"],
  year: number,
  field: DcfAssumption["field"],
) => string | null;
import { ModelNarrativeProposal } from "./model-narrative-proposal";

function ConditionSources({
  evidence,
  reviewer,
}: {
  evidence: InvestmentThesisEvidence[];
  reviewer: string;
}) {
  const sources = evidence.filter(
    (e) =>
      !e.external_identifier?.startsWith("model-assumption:") &&
      !e.external_identifier?.startsWith("model-narrative-review:"),
  );
  const receipt = evidence.find((e) =>
    e.external_identifier?.startsWith("model-narrative-review:"),
  );
  return (
    <div>
      <p className="text-xs text-muted-foreground">
        {receipt?.note && "Proposed by " + receipt.note + " · "}Reviewed by{" "}
        {reviewer}
      </p>
      <ul className="mt-2 space-y-2">
        {sources.map((e) => {
          const url =
            sourceLink(e.source_url) ??
            sourceLink(e.source_document_url) ??
            sourceLink(e.reported_fundamental?.source_url);
          return (
            <li key={e.id} className="break-words">
              <span className="mr-2 text-xs text-muted-foreground">
                {sourceRelationships[e.relationship]}
              </span>
              {url ? (
                <a
                  href={url}
                  className={textLink}
                  rel="noreferrer"
                  target="_blank"
                >
                  {e.source_name}
                </a>
              ) : (
                e.source_name
              )}
              {e.published_at && (
                <span className="text-xs text-muted-foreground">
                  {" "}
                  · {dateOnly(e.published_at)}
                </span>
              )}
              {(e.note || e.excerpt) && (
                <p className="text-xs">{e.note ?? e.excerpt}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ConditionCard({
  row,
  stream,
  review,
  openAssumptions,
  acceptedRevision,
  assumptionHref,
}: {
  row: NarrativeCondition;
  stream: InvestmentThesisStream;
  review: () => void;
  openAssumptions: () => void;
  acceptedRevision: string | null;
  assumptionHref?: AssumptionHref;
}) {
  const revision = stream.current_revision;
  const anchor = modelConditionAnchor(revision.id);
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === `#${anchor}`)
      card.current?.scrollIntoView({ block: "start" });
  }, [anchor]);
  const claim = revision.claims.find((c) => c.claim_key === row.claim_key);
  if (!claim) return null;
  const { scenario, field, forecast_year: year } = row;
  const inputHref =
    row.current_value !== null &&
    (scenario === "BEAR" || scenario === "BASE" || scenario === "BULL") &&
    Object.hasOwn(dcfAssumptionLabels, field)
      ? assumptionHref?.(scenario, year, field as DcfAssumption["field"])
      : null;
  const ratio = ["ratio", "fraction"].includes(row.unit.toLowerCase());
  const figures = [
    { label: "When reviewed", value: row.bound_value },
    { label: "Current assumption", value: row.current_value },
  ].map(({ label, value }) => {
    const exact =
      value === null ? "Unavailable" : assumptionAmount(value, row.unit);
    const display = value !== null && ratio ? formatPercent(value, 3) : exact;
    return { label, exact, display };
  });
  const showExact =
    row.numeric_status === "CHANGED" &&
    figures[0].display === figures[1].display;
  return (
    <article
      ref={card}
      id={anchor}
      className="min-w-0 scroll-mt-20 space-y-3 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold">
          {conditionTypes[claim.claim_type]} · {claimStatuses[claim.status]}
        </span>
        <span
          className={
            row.numeric_status === "UNCHANGED"
              ? "text-muted-foreground"
              : "font-semibold text-warning"
          }
        >
          {row.numeric_status === "CHANGED"
            ? "Assumption changed"
            : row.numeric_status === "UNAVAILABLE"
              ? "Input unavailable"
              : "Assumption unchanged"}
        </span>
      </div>
      <h4 className="break-words text-base font-semibold">{claim.statement}</h4>
      <p className="break-words text-sm leading-6">{revision.rationale}</p>
      <div className="rounded-lg bg-muted/40 p-3">
        <p className="text-sm font-medium">
          {row.label} · {row.scenario} · {yearLabel(row.forecast_year)}
        </p>
        {row.model_revision_id !== acceptedRevision && (
          <p className="mt-1 text-xs text-muted-foreground">
            Reviewed against an earlier model revision
          </p>
        )}
        <dl className="mt-2 grid grid-cols-2 gap-3">
          {figures.map(({ label, exact, display }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd
                className="break-words font-semibold tabular-nums"
                title={exact !== display && !showExact ? exact : undefined}
              >
                {showExact ? exact : display}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {claim.uncertainty && (
        <div className="break-words text-sm">
          <p className="font-semibold">Review trigger</p>
          <p className="mt-1">{claim.uncertainty}</p>
        </div>
      )}
      <details className="border-t pt-2 text-sm">
        <summary className="cursor-pointer font-semibold">
          Evidence and history
        </summary>
        <p className="mt-1 text-xs text-muted-foreground">
          Last reviewed {dateTime(revision.observed_at)} · Revision{" "}
          {revision.revision_number}
        </p>
        <ConditionSources
          evidence={claim.evidence}
          reviewer={revision.author_id}
        />
        {stream.history.length > 1 && (
          <details className="mt-3">
            <summary className="cursor-pointer">Previous reviews</summary>
            <ul className="mt-2 space-y-2">
              {stream.history
                .filter((r) => r.id !== revision.id)
                .map((r) => (
                  <li key={r.id}>
                    <p className="text-xs text-muted-foreground">
                      {dateTime(r.observed_at)} · Revision {r.revision_number}
                    </p>
                    <p>{r.thesis_statement}</p>
                    <p className="text-xs">{r.rationale}</p>
                    <ConditionSources
                      evidence={
                        r.claims.find((c) => c.claim_key === row.claim_key)
                          ?.evidence ?? []
                      }
                      reviewer={r.author_id}
                    />
                  </li>
                ))}
            </ul>
          </details>
        )}
      </details>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={review}>
          Review condition
        </Button>
        {inputHref ? (
          <Button size="sm" variant="ghost" asChild>
            <Link href={inputHref}>Test current assumption</Link>
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={openAssumptions}>
            Open assumptions
          </Button>
        )}
      </div>
    </article>
  );
}

function NarrativeSignals({
  companyId,
  modelId,
}: {
  companyId: string;
  modelId: string;
}) {
  const queue = useResearch("research-queue", isResearchQueue);
  if (!queue.data)
    return (
      <div className="text-sm">
        {queue.error ? (
          <button className={textLink} onClick={queue.retry}>
            Review signals unavailable · Retry
          </button>
        ) : (
          <span role="status">Checking review signals…</span>
        )}
      </div>
    );
  const tasks = queue.data.tasks.filter(
    (t) =>
      t.status === "OPEN" &&
      t.company.id === companyId &&
      t.sources.some(
        (s) =>
          s.source_type === "MODEL_NARRATIVE" && s.source_record_id === modelId,
      ),
  );
  if (!tasks.length)
    return (
      <p className="text-xs text-muted-foreground">
        No open narrative review tasks.
      </p>
    );
  return (
    <details className="rounded-lg border border-warning/40 p-3">
      <summary className="cursor-pointer font-semibold">
        {tasks.length} open narrative{" "}
        {tasks.length === 1 ? "review" : "reviews"}
      </summary>
      <ul className="mt-3 max-h-80 space-y-3 overflow-y-auto">
        {tasks.map((t) => (
          <li key={t.task_id} className="break-words text-sm">
            <strong>{t.title}</strong>
            <p>{t.reason}</p>
            {t.sources
              .filter((s) => sourceLink(s.source_url))
              .map((s) => (
                <a
                  key={s.source_type + s.source_record_id}
                  className={textLink + " mr-2"}
                  href={sourceLink(s.source_url)!}
                  target="_blank"
                  rel="noreferrer"
                >
                  {s.title}
                </a>
              ))}
          </li>
        ))}
      </ul>
      <Link
        href="/research-queue"
        className={textLink + " mt-3 inline-block text-sm"}
      >
        Open research queue
      </Link>
    </details>
  );
}

export function ModelNarrativeWorkspace({
  scope,
  openAssumptions,
  openValuation,
  assumptionHref,
}: {
  scope: ModelScope;
  openAssumptions: () => void;
  openValuation: () => void;
  assumptionHref?: AssumptionHref;
}) {
  const binding = useResearch(
    `financial-models/${scope.modelId}/narrative`,
    isModelNarrative,
  );
  const thesis = useResearch(
    `companies/${scope.companyId}/thesis`,
    isCompanyInvestmentThesis,
  );
  const [edit, setEdit] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const refresh = () => {
    binding.retry();
    thesis.retry();
  };
  if (!binding.data || !thesis.data)
    return (
      <PendingOrError error={binding.error || thesis.error} retry={refresh} />
    );
  const model = binding.data;
  if (
    model.company_id !== scope.companyId ||
    model.model_id !== scope.modelId ||
    model.revision_id !== scope.revisionId ||
    model.listing_id !== scope.listingId ||
    thesis.data.company_id !== scope.companyId
  )
    return (
      <div role="status" className="rounded-lg border p-4 text-sm">
        The selected model or revision changed. Reopen this model to review its
        current conditions.
      </div>
    );
  const streams = new Map(thesis.data.streams.map((s) => [s.stream_key, s]));
  const rows = model.conditions.map((row) => ({
    row,
    stream: streams.get(row.stream_key),
  }));
  const synced = rows.every(
    ({ row, stream }) =>
      stream &&
      stream.current_revision.id === row.thesis_revision_id &&
      stream.current_revision.company_id === scope.companyId &&
      stream.current_revision.security_id === model.security_id &&
      stream.current_revision.claims.some((c) => c.claim_key === row.claim_key),
  );
  if (!synced)
    return (
      <div role="status" className="space-y-2 rounded-lg border p-4">
        <p>
          The model and its condition history were updated at different times.
        </p>
        <Button variant="outline" onClick={refresh}>
          Refresh narrative
        </Button>
      </div>
    );
  const current = rows.find(({ row }) => row.stream_key === edit);
  const saved = () => {
    setMessage("Condition saved.");
    setEdit(null);
    refresh();
  };
  return (
    <section aria-label="Model narrative" className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold">What has to hold true</h3>
          <p className="text-sm text-muted-foreground">
            {model.conditions.length} linked{" "}
            {model.conditions.length === 1 ? "condition" : "conditions"} ·
            Accepted model
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={openValuation}>
            See valuation
          </Button>
          {!edit && model.assumptions.length > 0 && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setMessage("");
                  setEdit("proposal");
                }}
              >
                Review agent proposal
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setMessage("");
                  setEdit("new");
                }}
              >
                Add condition
              </Button>
            </>
          )}
        </div>
      </header>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <NarrativeSignals companyId={scope.companyId} modelId={scope.modelId} />
      {edit === "proposal" && (
        <ModelNarrativeProposal
          model={model}
          streams={thesis.data.streams}
          onCancel={() => setEdit(null)}
          onSaved={saved}
        />
      )}
      {edit === "new" && (
        <ModelNarrativeForm
          model={model}
          onSaved={saved}
          onClose={() => setEdit(null)}
        />
      )}
      {!edit && !rows.length && (
        <p className="rounded-xl border bg-card p-4 text-sm">
          {model.assumptions.length
            ? "Link a risk, opportunity or business condition to the number it supports."
            : "This model has no eligible numerical assumptions to link."}
        </p>
      )}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        {rows.map(({ row, stream }) => {
          if (!stream) return null;
          return current?.row.stream_key === row.stream_key ? (
            <ModelNarrativeForm
              key={row.stream_key}
              model={model}
              condition={row}
              previous={stream.current_revision}
              onSaved={saved}
              onClose={() => setEdit(null)}
            />
          ) : (
            <ConditionCard
              key={row.stream_key}
              row={row}
              stream={stream}
              openAssumptions={openAssumptions}
              acceptedRevision={model.revision_id}
              assumptionHref={assumptionHref}
              review={() => {
                setMessage("");
                setEdit(row.stream_key);
              }}
            />
          );
        })}
      </div>
    </section>
  );
}
