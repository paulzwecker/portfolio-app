"use client";

import { useState } from "react";
import { CalendarDays, ExternalLink } from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import {
  isModelRevisionProposalDetailRead,
  type FinancialModel,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, dateTime, formatPercent, quantity } from "@/lib/display";
import {
  comparisonLabels,
  isExpectationCaptures,
  isExpectationComparisons,
  isExpectationCrossChecks,
  isExpectationDecisions,
  isExpectationReleases,
  type ExpectationCapture,
  type ExpectationComparison,
  type ExpectationDecision,
  type FrozenObservation,
} from "@/lib/earnings-expectations";
import { evidenceLabels } from "../financial-statements/metric-outlook";
import {
  CaptureForm,
  evidenceAmount,
  control,
  readable,
  textLink,
  type ModelScope,
} from "./capture-form";
import { DecisionForm, DecisionRecord, showAssumption } from "./decision-form";

function SourcedFigure({
  row,
  caption,
}: {
  row: FrozenObservation | null;
  caption: string;
}) {
  return (
    <div className="min-w-0 space-y-1 rounded-lg bg-muted/35 p-3">
      <p className="text-xs font-medium text-muted-foreground">{caption}</p>
      {row ? (
        <>
          <p className="break-words text-lg font-semibold tabular-nums">
            {evidenceAmount(row.value, row.unit)}
          </p>
          <p className="text-xs text-muted-foreground">
            {evidenceLabels[row.kind]} · {row.fiscal_period}
          </p>
          <details className="pt-1 text-xs">
            <summary className="cursor-pointer font-medium">
              Source &amp; basis
            </summary>
            <div className="mt-2 space-y-1">
              <p className="break-words">{row.basis}</p>
              <p>Period ended {dateOnly(row.period_end)}</p>
              <p>
                <a
                  href={row.source_url}
                  className={textLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  {row.publisher}
                </a>{" "}
                · As of {dateOnly(row.as_of)}
              </p>
              <p className="break-words">{row.locator}</p>
              <p className="text-muted-foreground">
                Retrieved {dateTime(row.retrieved_at)}
              </p>
            </div>
          </details>
        </>
      ) : (
        <p className="text-sm">No comparable figure captured.</p>
      )}
    </div>
  );
}

function difference(value: string, unit: string) {
  const kind = unit.toLowerCase();
  if (kind === "ratio" || kind === "fraction")
    return formatPercent(value, 4).replace("%", "") + " percentage points";
  if (kind === "%" || kind === "percent")
    return quantity(value) + " percentage points";
  return evidenceAmount(value, unit);
}
export function ComparisonCard({
  row,
  assumptions,
}: {
  row: ExpectationComparison;
  assumptions: ExpectationCapture["assumptions"];
}) {
  const field = assumptions.find((item) => item.field === row.field);
  return (
    <article className="min-w-0 space-y-3" aria-label="Expected and reported">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h5 className="font-semibold">{readable(row.actual.metric)}</h5>
          <p className="text-xs text-muted-foreground">
            {row.actual.fiscal_period} · {dateOnly(row.actual.period_end)}
          </p>
        </div>
        <span className="rounded-md border px-2 py-1 text-xs font-medium">
          {comparisonLabels[row.status]}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <SourcedFigure
          row={row.expectation}
          caption={
            row.status === "LATE_CAPTURE"
              ? "Captured comparator"
              : "Before release"
          }
        />
        <SourcedFigure row={row.actual} caption="Reported" />
      </div>
      {(row.delta !== null || row.relative_delta !== null) && (
        <p className="text-sm">
          Difference from expectation ·{" "}
          <strong className="tabular-nums">
            {row.delta !== null &&
              difference(row.delta, row.expectation?.unit ?? row.actual.unit)}
            {row.delta !== null && row.relative_delta !== null && " · "}
            {row.relative_delta !== null &&
              `${formatPercent(row.relative_delta, 2)} relative`}
          </strong>
        </p>
      )}
      {field && (
        <div className="rounded-md border px-3 py-2 text-sm">
          <span className="text-muted-foreground">
            Accepted forecast year 1 ·{" "}
          </span>
          {readable(field.field)}{" "}
          <strong className="tabular-nums">{showAssumption(field)}</strong>
        </div>
      )}
      <p className="break-words text-sm text-muted-foreground">{row.reason}</p>
      <a
        href={row.event_source_url}
        className={`inline-flex items-center gap-1 text-sm ${textLink}`}
        target="_blank"
        rel="noreferrer"
      >
        Issuer disclosure · {dateOnly(row.published_at)}
        <ExternalLink className="size-3" aria-hidden="true" />
      </a>
    </article>
  );
}

function FrozenInputs({ capture }: { capture: ExpectationCapture }) {
  return (
    <details className="rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">
        Captured assumptions &amp; sources
      </summary>
      <div className="mt-3 space-y-3">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {capture.assumptions.map((input) => (
            <div key={input.field}>
              <dt className="text-xs text-muted-foreground">
                {readable(input.field)}
              </dt>
              <dd className="font-medium tabular-nums">
                {showAssumption(input)}
              </dd>
            </div>
          ))}
        </dl>
        {capture.year_one_anchor ? (
          <p className="text-xs">
            Forecast year 1 ends {dateOnly(capture.year_one_anchor.period_end)}{" "}
            ·{" "}
            <a
              href={capture.year_one_anchor.source_url}
              className={textLink}
              target="_blank"
              rel="noreferrer"
            >
              {capture.year_one_anchor.locator}
            </a>
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Forecast year 1 has no documented fiscal end date in this capture.
          </p>
        )}
        {capture.observations.length > 0 && (
          <ul className="max-h-80 divide-y overflow-y-auto">
            {capture.observations.map((row) => (
              <li key={row.id} className="space-y-0.5 py-2">
                <p className="break-words">
                  <strong>{readable(row.metric)}</strong> ·{" "}
                  {evidenceAmount(row.value, row.unit)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {evidenceLabels[row.kind]} · {row.fiscal_period} · {row.basis}
                </p>
                <p className="text-xs">
                  <a
                    href={row.source_url}
                    className={textLink}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {row.publisher}
                  </a>{" "}
                  · As of {dateOnly(row.as_of)} · {row.locator}
                </p>
              </li>
            ))}
          </ul>
        )}
        {Boolean(capture.context_actuals?.length) && (
          <details className="rounded-md bg-muted/30 p-2 text-xs">
            <summary className="cursor-pointer font-medium">
              Reported figures known at capture (
              {capture.context_actuals?.length})
            </summary>
            <ul className="mt-1 max-h-44 divide-y overflow-auto">
              {capture.context_actuals?.map((row) => (
                <li className="py-2" key={row.id}>
                  <strong>
                    {readable(row.metric)} ·{" "}
                    {evidenceAmount(row.value, row.unit)}
                  </strong>{" "}
                  · {row.fiscal_period}
                  <p>
                    <a
                      href={row.source_url}
                      className={textLink}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {row.publisher}
                    </a>{" "}
                    · {dateOnly(row.as_of)} · {row.locator}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
        {capture.gaps.length > 0 && (
          <div>
            <h5 className="text-xs font-semibold">Checked gaps</h5>
            <ul className="divide-y">
              {capture.gaps.map((gap, i) => (
                <li key={i} className="py-2 text-sm">
                  <strong>{readable(gap.metric)}</strong> · {gap.fiscal_period}
                  <p className="break-words text-xs">
                    {evidenceLabels[gap.kind]} · {gap.reason}
                  </p>
                  <a
                    className={`text-xs ${textLink}`}
                    href={gap.source_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Source checked
                  </a>
                  {gap.checked_at && (
                    <span className="text-xs text-muted-foreground">
                      {" "}
                      · {dateTime(gap.checked_at)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

function CaptureReview({
  scope,
  capture,
  targetEvidence,
  dcfModel,
  portfolioDecisionHref,
}: {
  scope: ModelScope;
  capture: ExpectationCapture;
  targetEvidence?: ModelInputEvidence;
  dcfModel?: FinancialModel;
  portfolioDecisionHref?: string;
}) {
  const base = `financial-models/${scope.modelId}/expectations/${capture.id}`;
  const comparisons = useResearch(
    base + "/comparisons",
    isExpectationComparisons,
  );
  const checks = useResearch(base + "/cross-checks", isExpectationCrossChecks);
  const releases = useResearch(base + "/releases", isExpectationReleases);
  const decisions = useResearch(
    `companies/${scope.companyId}/earnings-expectations/${capture.id}/decisions`,
    isExpectationDecisions,
  );
  const [choice, setChoice] = useState("");
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const rows = targetEvidence
    ? (comparisons.data ?? [])
        .filter(
          (row) =>
            row.actual.id === targetEvidence.id &&
            row.actual.revision_id === targetEvidence.revision_id &&
            row.actual.period_end === targetEvidence.period_end &&
            row.actual.fiscal_period === targetEvidence.fiscal_period &&
            row.actual.metric === targetEvidence.metric &&
            row.actual.basis === targetEvidence.basis &&
            row.actual.unit === targetEvidence.unit,
        )
        .sort(
          (a, b) =>
            Number(b.status === "MATCHED") - Number(a.status === "MATCHED"),
        )
    : (comparisons.data ?? []);
  const row = rows.find((i) => i.comparison_digest === choice) ?? rows[0];
  const receipts = (decisions.data ?? []).filter(
    (d) =>
      d.model_id === scope.modelId &&
      d.company_id === scope.companyId &&
      d.listing_id === scope.listingId,
  );
  const related = receipts.filter(
    (d) =>
      d.event_key === row?.event_key && d.decision_key === row.decision_key,
  );
  const previous = related[0];
  const proposal = useResearch(
    `model-revision-proposals/${previous?.proposal_id ?? ""}`,
    isModelRevisionProposalDetailRead,
    0,
    Boolean(previous?.proposal_id),
  );
  const closedProposal =
    proposal.data &&
    proposal.data.id === previous?.proposal_id &&
    proposal.data.proposal.model_id === scope.modelId &&
    proposal.data.proposal.valuation_listing_id === scope.listingId &&
    (proposal.data.status === "ACCEPTED" ||
      proposal.data.status === "REJECTED");
  const actionable = !previous?.proposal_id || closedProposal;
  const historical = scope.revisionId !== capture.revision_id;
  function saved(receipt: ExpectationDecision) {
    setEditing(false);
    setMessage(
      receipt.proposal_id
        ? "Decision recorded. The model proposal is ready for review."
        : "Decision recorded.",
    );
    decisions.retry();
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2 border-y py-3">
        <div>
          <p className="text-xs text-muted-foreground">
            Reporting period ended
          </p>
          <strong>{dateOnly(capture.reporting_period_end)}</strong>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Expected release</p>
          <strong>
            {capture.release_source_url ? (
              <a
                className={textLink}
                href={capture.release_source_url}
                target="_blank"
                rel="noreferrer"
              >
                {dateOnly(capture.expected_release_date)}
              </a>
            ) : (
              dateOnly(capture.expected_release_date)
            )}
          </strong>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Captured</p>
          <strong className="text-sm">{dateTime(capture.captured_at)}</strong>
        </div>
      </div>
      {historical && (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          Historical capture · The accepted model has since changed.
        </p>
      )}
      {checks.data?.map((check) => (
        <div
          role="note"
          key={check.reason}
          className="space-y-1 rounded-lg border border-warning/50 bg-warning/5 p-3 text-sm"
        >
          <h4 className="font-semibold">Figures need reconciliation</h4>
          <p className="break-words">{check.reason}</p>
          <ul className="flex flex-wrap gap-3 text-xs">
            {check.source_urls.map((url) => (
              <li key={url}>
                <a
                  className={textLink}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {new URL(url).hostname}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {checks.error && (
        <p className="text-xs text-muted-foreground">
          Consistency checks unavailable.{" "}
          <button className={textLink} onClick={checks.retry} type="button">
            Retry checks
          </button>
        </p>
      )}
      <FrozenInputs capture={capture} />
      {!comparisons.data ? (
        <PendingOrError {...comparisons} />
      ) : row ? (
        <>
          {rows.length > 1 && (
            <label className="block text-xs font-medium">
              Compare result
              <select
                value={row.comparison_digest}
                onChange={(e) => {
                  setChoice(e.target.value);
                  setEditing(false);
                  setMessage("");
                }}
                className={control}
              >
                {rows.map((r) => (
                  <option key={r.comparison_digest} value={r.comparison_digest}>
                    {readable(r.actual.metric)} · {r.actual.fiscal_period} ·{" "}
                    {r.expectation
                      ? `${r.expectation.publisher} · ${evidenceLabels[r.expectation.kind]} · ${evidenceAmount(r.expectation.value, r.expectation.unit)}`
                      : "No expectation"}{" "}
                    · {dateOnly(r.published_at)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ComparisonCard row={row} assumptions={capture.assumptions} />
          {message && (
            <p role="status" className="text-sm text-primary">
              {message}
            </p>
          )}
          {!decisions.data ? (
            <PendingOrError {...decisions} />
          ) : (
            <>
              {previous && (
                <DecisionRecord
                  scope={scope}
                  receipt={previous}
                  portfolioDecisionHref={portfolioDecisionHref}
                />
              )}
              {!historical && !actionable && (
                <p className="text-xs text-muted-foreground">
                  {proposal.error
                    ? "The proposal status could not be verified."
                    : "Resolve the linked model proposal before reopening this decision."}
                  {proposal.error && (
                    <button
                      type="button"
                      className={`ml-2 ${textLink}`}
                      onClick={proposal.retry}
                    >
                      Retry status
                    </button>
                  )}
                </p>
              )}
              {!historical &&
                actionable &&
                (editing ? (
                  <DecisionForm
                    key={row.comparison_digest}
                    scope={scope}
                    capture={capture}
                    row={row}
                    previous={previous}
                    dcfModel={dcfModel}
                    onSaved={saved}
                    onCancel={() => setEditing(false)}
                  />
                ) : (
                  <Button
                    size="sm"
                    variant={previous ? "outline" : "default"}
                    onClick={() => setEditing(true)}
                  >
                    {previous ? "Reopen decision" : "Review this result"}
                  </Button>
                ))}
            </>
          )}
        </>
      ) : targetEvidence ? (
        <p className="rounded-lg bg-muted/40 p-3 text-sm">
          This capture has no verified comparison for the selected observation.
          Open the original source or select another capture for the same
          period.
        </p>
      ) : !releases.data ? (
        <PendingOrError {...releases} />
      ) : (
        <div className="rounded-lg bg-muted/40 p-3 text-sm">
          {releases.data.length ? (
            <>
              <strong>Release found · awaiting sourced figures</strong>
              <ul className="mt-1 space-y-1">
                {releases.data.map((r) => (
                  <li key={r.source_url}>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      className={textLink}
                      href={r.source_url}
                    >
                      {r.title}
                    </a>{" "}
                    · {dateOnly(r.published_at)}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <strong>Awaiting disclosure</strong>
              <p className="mt-1 text-xs text-muted-foreground">
                No matched release has been recorded for this reporting period.
              </p>
            </>
          )}
        </div>
      )}
      {receipts.filter((r) => r.id !== previous?.id).length > 0 && (
        <details className="rounded-lg border px-3 py-2 text-sm">
          <summary className="cursor-pointer">Other recorded decisions</summary>
          <div className="mt-3 max-h-96 space-y-2 overflow-auto">
            {receipts
              .filter((r) => r.id !== previous?.id)
              .map((r) => (
                <DecisionRecord key={r.id} scope={scope} receipt={r} />
              ))}
          </div>
        </details>
      )}
    </div>
  );
}
export function EarningsExpectations({
  scope,
  targetEvidence,
  dcfModel,
  portfolioDecisionHref,
}: {
  scope: ModelScope;
  targetEvidence?: ModelInputEvidence;
  dcfModel?: FinancialModel;
  portfolioDecisionHref?: string;
}) {
  const query = new URLSearchParams({
    model_id: scope.modelId,
    listing_id: scope.listingId,
  });
  const captures = useResearch(
    `companies/${scope.companyId}/earnings-expectations?${query}`,
    isExpectationCaptures,
  );
  const [form, setForm] = useState(false);
  const [choice, setChoice] = useState("");
  const [message, setMessage] = useState("");
  const rows = (captures.data ?? []).filter(
    (row) =>
      row.company_id === scope.companyId &&
      row.model_id === scope.modelId &&
      row.listing_id === scope.listingId &&
      (!targetEvidence ||
        (row.revision_id === targetEvidence.revision_id &&
          row.reporting_period_end === targetEvidence.period_end)),
  );
  const selected =
    rows.find((row) => row.id === choice) ??
    rows.find((row) => row.revision_id === scope.revisionId) ??
    rows[0];
  function saved(r: ExpectationCapture) {
    setChoice(r.id);
    setForm(false);
    setMessage("Dated expectations saved.");
    captures.retry();
  }
  return (
    <section
      aria-label="Earnings expectations"
      className="min-w-0 space-y-3 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <CalendarDays className="size-4 text-primary" aria-hidden="true" />
          Earnings expectations
        </h3>
        {captures.data && !form && !targetEvidence && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setMessage("");
              setForm(true);
            }}
          >
            New capture
          </Button>
        )}
      </header>
      {message && (
        <p role="status" className="text-sm text-primary">
          {message}
        </p>
      )}
      {form ? (
        <CaptureForm
          scope={scope}
          onSaved={saved}
          onCancel={() => setForm(false)}
        />
      ) : !captures.data ? (
        <PendingOrError {...captures} />
      ) : !selected ? (
        <p className="text-sm text-muted-foreground">
          {targetEvidence
            ? "No current expectation capture covers this exact reporting period. The source remains available for context."
            : "No expectations captured for this listing and model. Save the forecast and its source before results arrive."}
        </p>
      ) : (
        <>
          {rows.length > 1 && (
            <label className="block text-xs font-medium">
              Snapshot
              <select
                value={selected.id}
                className={control}
                onChange={(e) => {
                  setChoice(e.target.value);
                  setMessage("");
                }}
              >
                {rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    Period ended {dateOnly(r.reporting_period_end)} · Captured{" "}
                    {dateTime(r.captured_at)}
                    {r.revision_id === scope.revisionId
                      ? ""
                      : " · Prior revision"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <CaptureReview
            key={selected.id}
            scope={scope}
            capture={selected}
            targetEvidence={targetEvidence}
            dcfModel={dcfModel}
            portfolioDecisionHref={portfolioDecisionHref}
          />
        </>
      )}
    </section>
  );
}
