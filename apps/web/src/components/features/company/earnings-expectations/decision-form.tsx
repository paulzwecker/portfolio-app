"use client";

import { MarkdownDocument } from "@/components/editor/markdown-document";
import { DecisionEditor } from "@/components/editor/writing-dialog";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { dateOnly, dateTime, formatPercent, quantity } from "@/lib/display";
import type { FinancialModel } from "@/lib/domain-contracts";
import { sameDecimal, shiftDecimal } from "@/lib/model-decimal";
import {
  isDecisionRequest,
  isExpectationDecision,
  type DecisionRequest,
  type DecisionOutcome,
  type ExpectationComparison,
  type ExpectationDecision,
  type ExpectationCapture,
} from "@/lib/earnings-expectations";
import { companyResearchHref } from "../company-navigation";
import {
  DcfAssumptionImpact,
  exactDcfAssumption,
} from "../dcf-assumption-preview";
import {
  dcfAssumptionLabels,
  type DcfAssumption,
} from "../model-evidence-review-link";
import {
  control,
  postReview,
  readable,
  textLink,
  type ModelScope,
} from "./capture-form";

const labels = { KEEP: "Keep", REVISE: "Revise", WAIT: "Wait" } as const;
const decisions = {
  KEEP: "Keep the assumption",
  REVISE: "Revision proposed",
  WAIT: "Wait for evidence",
};
export const isRatio = (unit: string) =>
  ["ratio", "fraction", "decimal", "decimal ratio"].includes(
    unit.toLowerCase(),
  );
export function showAssumption(
  input: { field: string; value: string; unit: string },
  value = input.value,
) {
  return isRatio(input.unit)
    ? formatPercent(value, 4, "Unavailable")
    : `${quantity(value)} ${readable(input.unit)}`;
}
export function DecisionRecord({
  receipt,
  scope,
  portfolioDecisionHref,
}: {
  receipt: ExpectationDecision;
  scope: ModelScope;
  portfolioDecisionHref?: string;
}) {
  const params = useSearchParams();
  const captured =
    receipt.accepted_value != null && receipt.unit && receipt.field
      ? {
          field: receipt.field,
          value: receipt.accepted_value,
          unit: receipt.unit,
        }
      : undefined;
  const proposalURL = companyResearchHref(scope.companyId, {
    view: "valuation",
    listingId: scope.listingId,
    modelId: scope.modelId,
    fromPortfolio: params?.get("from") === "portfolio",
    backToModels: params?.get("back") === "models",
  });
  return (
    <article
      className="space-y-2 rounded-lg border bg-muted/25 p-3"
      aria-label="Recorded decision"
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h5 className="text-sm font-semibold">{decisions[receipt.outcome]}</h5>
        <span className="text-xs text-muted-foreground">
          {dateTime(receipt.recorded_at)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {readable(receipt.metric)} · {receipt.fiscal_period} ·{" "}
        <a
          className={textLink}
          href={receipt.source_url}
          target="_blank"
          rel="noreferrer"
        >
          Source
        </a>
      </p>
      <MarkdownDocument value={receipt.rationale} />
      {receipt.replacement && captured && (
        <p className="text-sm">
          Proposed {readable(captured.field)} ·{" "}
          <strong>{showAssumption(captured, receipt.replacement)}</strong>
        </p>
      )}
      {receipt.missing_evidence && (
        <p className="text-sm">Evidence needed · {receipt.missing_evidence}</p>
      )}
      <p className="text-xs text-muted-foreground">
        Reopen when {receipt.reopen_trigger}
        {receipt.reopen_on && ` · ${dateOnly(receipt.reopen_on)}`}
      </p>
      {receipt.proposal_id && (
        <Link
          className={`${textLink} inline-block text-sm`}
          href={`${proposalURL}&proposal=${encodeURIComponent(receipt.proposal_id)}#model-proposals-title`}
        >
          Preview model proposal
        </Link>
      )}
      {portfolioDecisionHref && (
        <Link
          href={portfolioDecisionHref}
          className={`${textLink} block text-sm`}
        >
          Return to portfolio decision
        </Link>
      )}
    </article>
  );
}
export function DecisionForm({
  scope,
  capture,
  row,
  previous,
  dcfModel,
  onSaved,
  onCancel,
}: {
  scope: ModelScope;
  capture: ExpectationCapture;
  row: ExpectationComparison;
  previous?: ExpectationDecision;
  dcfModel?: FinancialModel;
  onSaved: (r: ExpectationDecision) => void;
  onCancel: () => void;
}) {
  const [outcome, setOutcome] = useState<DecisionOutcome | null>(null);
  const [rationale, setRationale] = useState("");
  const [trigger, setTrigger] = useState("");
  const [missing, setMissing] = useState("");
  const [when, setWhen] = useState("");
  const [replacement, setReplacement] = useState("");
  const [verified, setVerified] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const assumption = capture.assumptions.find((i) => i.field === row.field);
  const target: DcfAssumption | null =
    dcfModel &&
    assumption &&
    isRatio(assumption.unit) &&
    Object.hasOwn(dcfAssumptionLabels, assumption.field) &&
    capture.revision_id === scope.revisionId &&
    row.actual.revision_id === scope.revisionId &&
    capture.year_one_anchor?.period_end === row.actual.period_end
      ? {
          ...scope,
          scenario: "BASE",
          year: 1,
          field: assumption.field as DcfAssumption["field"],
        }
      : null;
  const exactPreview =
    target && dcfModel && assumption
      ? sameDecimal(
          exactDcfAssumption(dcfModel, scope.companyId, target),
          assumption.value,
        )
      : false;
  const canRevise =
    row.status === "MATCHED" &&
    Boolean(assumption) &&
    (!dcfModel || exactPreview);
  const needsPreview =
    outcome === "REVISE" &&
    Boolean(dcfModel) &&
    (!verified || !sameDecimal(verified, shiftDecimal(replacement.trim(), -2)));
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !outcome || needsPreview) return;
    const value =
      outcome === "REVISE" && assumption
        ? shiftDecimal(replacement.trim(), isRatio(assumption.unit) ? -2 : 0)
        : null;
    const body: DecisionRequest = {
      comparison: {
        actual_id: row.actual.id,
        expectation_id: row.expectation?.id ?? null,
      },
      comparison_digest: row.comparison_digest,
      outcome,
      rationale: rationale.trim(),
      reopen_trigger: trigger.trim(),
      reopen_on: when || null,
      missing_evidence: outcome === "WAIT" ? missing.trim() : null,
      replacement: value,
      previous_decision_id: previous?.id ?? null,
    };
    if (!isDecisionRequest(body)) {
      setError("Complete the decision, rationale and next review trigger.");
      return;
    }
    if (
      outcome === "REVISE" &&
      (!canRevise || !assumption || sameDecimal(value, assumption.value))
    ) {
      setError("Enter a replacement different from the accepted assumption.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await postReview(
        `companies/${scope.companyId}/earnings-expectations/${capture.id}/decisions`,
        body,
        isExpectationDecision,
      );
      if (
        result.capture_id !== capture.id ||
        result.model_id !== scope.modelId ||
        result.company_id !== scope.companyId ||
        result.listing_id !== scope.listingId ||
        result.revision_id !== capture.revision_id ||
        result.comparison_digest !== row.comparison_digest ||
        result.actual_id !== row.actual.id ||
        result.expectation_id !== (row.expectation?.id ?? null) ||
        result.outcome !== outcome
      )
        throw new Error(
          "The returned decision could not be matched to this review. Refresh to verify the record.",
        );
      onSaved(result);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to save the decision.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      aria-label="Earnings review decision"
      className="space-y-3 rounded-lg border p-3"
      onSubmit={save}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <legend className="mb-2 text-sm font-semibold">Your decision</legend>
        <div
          role="group"
          aria-label="Review outcome"
          className="grid grid-cols-3 gap-2"
        >
          {(["KEEP", "REVISE", "WAIT"] as const).map((v) => (
            <button
              type="button"
              key={v}
              disabled={v === "REVISE" && !canRevise}
              aria-pressed={outcome === v}
              onClick={() => setOutcome(v)}
              className={`min-h-10 rounded-md border px-2 text-sm font-medium disabled:opacity-40 ${outcome === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
            >
              {labels[v]}
            </button>
          ))}
        </div>
        {!canRevise && (
          <p className="text-xs text-muted-foreground">
            A revision requires comparable evidence tied to an accepted model
            input.
          </p>
        )}
        {outcome && (
          <>
            {outcome === "REVISE" && assumption && (
              <label className="block text-xs">
                Proposed {readable(assumption.field)} (
                {isRatio(assumption.unit) ? "%" : readable(assumption.unit)})
                <input
                  required
                  inputMode="decimal"
                  className={control}
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                />
                <span className="mt-1 block text-muted-foreground">
                  Accepted · {showAssumption(assumption)}.{" "}
                  {dcfModel
                    ? "Preview this replacement before creating a proposal."
                    : "Preview its valuation impact in the resulting proposal."}
                </span>
              </label>
            )}
            {outcome === "REVISE" && dcfModel && target && exactPreview && (
              <DcfAssumptionImpact
                model={dcfModel}
                companyId={scope.companyId}
                assumption={target}
                percent={replacement}
                onVerified={setVerified}
              />
            )}
            <label className="block text-xs">
              Decision rationale
              <textarea
                required
                className={control}
                rows={2}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
              />
            </label>
            <DecisionEditor
              company={scope.companyId}
              scope={JSON.stringify([
                "expectation",
                capture.id,
                row.comparison_digest,
                previous?.id,
                outcome,
              ])}
              context={JSON.stringify({
                outcome,
                trigger,
                missing,
                prior: previous?.rationale,
              })}
              note={rationale}
              limit={4000}
              disabled={busy}
              apply={setRationale}
            />

            {outcome === "WAIT" && (
              <label className="block text-xs">
                Evidence needed
                <input
                  required
                  className={control}
                  value={missing}
                  onChange={(e) => setMissing(e.target.value)}
                />
              </label>
            )}
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
              <label className="text-xs">
                Reopen when
                <input
                  required
                  className={control}
                  value={trigger}
                  placeholder="e.g. Full-year guidance changes"
                  onChange={(e) => setTrigger(e.target.value)}
                />
              </label>
              <label className="text-xs">
                Review date (optional)
                <input
                  min={new Date().toISOString().slice(0, 10)}
                  type="date"
                  className={control}
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                />
              </label>
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!outcome || needsPreview}>
            {busy
              ? "Saving…"
              : outcome === "REVISE"
                ? "Create model proposal"
                : "Record decision"}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
