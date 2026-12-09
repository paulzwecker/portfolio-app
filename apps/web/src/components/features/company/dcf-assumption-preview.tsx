"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { dcfDraftFromRevision } from "@/components/canonical-dcf";
import {
  isFinancialModelCalculationPreview,
  type FinancialModel,
  type FinancialModelCalculationPreview,
} from "@/lib/domain-contracts";
import { formatCurrency, formatPercent, marketDate } from "@/lib/display";
import { sameDecimal, shiftDecimal } from "@/lib/model-decimal";
import {
  dcfAssumptionLabels,
  type DcfAssumption,
} from "./model-evidence-review-link";

export function exactDcfAssumption(
  model: FinancialModel,
  companyId: string,
  assumption: DcfAssumption,
) {
  if (
    model.company_id !== companyId ||
    model.id !== assumption.modelId ||
    model.valuation_listing.id !== assumption.listingId ||
    model.current_revision_id !== assumption.revisionId ||
    model.current_revision.id !== assumption.revisionId
  )
    return null;
  return (
    model.current_revision.scenarios
      .find((scenario) => scenario.scenario === assumption.scenario)
      ?.years.find((year) => year.forecast_year === assumption.year)?.[
      assumption.field
    ] ?? null
  );
}

export function draftDcfAssumption(
  model: FinancialModel,
  companyId: string,
  assumption: DcfAssumption,
  replacement: string,
) {
  const accepted = exactDcfAssumption(model, companyId, assumption);
  if (accepted === null || sameDecimal(accepted, replacement)) return null;
  const { base, scenarios } = dcfDraftFromRevision(model.current_revision);
  const requiredReturn = comparisonHurdle(model);
  const baseline = {
    base,
    scenarios,
    base_revision_id: model.current_revision_id,
    ...(requiredReturn !== null ? { required_return: requiredReturn } : {}),
  };
  const draft = {
    ...baseline,
    scenarios: scenarios.map((scenario) =>
      scenario.scenario === assumption.scenario
        ? {
            ...scenario,
            years: scenario.years.map((year) =>
              year.forecast_year === assumption.year
                ? { ...year, [assumption.field]: replacement }
                : year,
            ),
          }
        : scenario,
    ),
  };
  return { baseline, draft };
}

type AssumptionScope = {
  model: FinancialModel;
  companyId: string;
  assumption: DcfAssumption;
};

function comparisonHurdle(model: FinancialModel) {
  const hurdle = model.current_revision.outputs.hurdle;
  return hurdle !== null && Number(hurdle) >= 0 && Number(hurdle) < 1
    ? hurdle
    : null;
}

function Comparison({
  accepted,
  proposed,
  input,
  requiredReturn,
}: {
  accepted: FinancialModelCalculationPreview;
  proposed: FinancialModelCalculationPreview;
  input: { label: string; before: string; after: string };
  requiredReturn: string | null;
}) {
  const before = accepted.outputs;
  const after = proposed.outputs;
  const quote = before.price_observation_id;
  const sameQuote =
    quote !== null &&
    quote === after.price_observation_id &&
    before.price_status === "FRESH" &&
    after.price_status === "FRESH" &&
    before.current_price !== null &&
    after.current_price !== null &&
    sameDecimal(before.current_price, after.current_price) &&
    before.price_effective_at === after.price_effective_at;
  const currency = accepted.model_currency;
  const amount = (value: string | null) =>
    formatCurrency(value, currency, 2, "Unavailable");
  const ratio = (value: string | null) =>
    formatPercent(value, 2, "Unavailable");
  const hurdle = accepted.entry_price;
  const draftHurdle = proposed.entry_price;
  const rows = [
    input,
    {
      label: "Weighted fair value / share",
      before: amount(before.weighted_fv),
      after: amount(after.weighted_fv),
    },
    {
      label:
        before.return_methodology.perspective === "ENTERPRISE"
          ? "Expected enterprise IRR"
          : "Expected shareholder IRR",
      before: ratio(sameQuote ? before.expected_cash_flow_irr : null),
      after: ratio(sameQuote ? after.expected_cash_flow_irr : null),
    },
    ...(requiredReturn !== null
      ? [
          {
            label: `Entry price at ${ratio(requiredReturn)} model hurdle`,
            before: amount(hurdle?.weighted_entry_price ?? null),
            after: amount(draftHurdle?.weighted_entry_price ?? null),
          },
        ]
      : []),
  ];
  return (
    <div aria-live="polite" className="space-y-2">
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">
          Accepted and draft model comparison
        </caption>
        <colgroup>
          <col className="w-[45%]" />
          <col />
          <col />
        </colgroup>
        <thead className="border-b text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 text-left">
              Model output
            </th>
            <th scope="col" className="py-2 text-right">
              Accepted
            </th>
            <th scope="col" className="py-2 text-right">
              Draft
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                {row.label}
              </th>
              <td className="break-words py-2 pl-1 text-right tabular-nums">
                {row.before}
              </td>
              <td className="break-words py-2 pl-1 text-right font-semibold tabular-nums">
                {row.after}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        {sameQuote && before.price_effective_at
          ? `Both modeled returns use the ${marketDate(before.price_effective_at)} close of ${amount(before.current_price)}.`
          : "A matching fresh quote is required to compare modeled returns."}
      </p>
      {(hurdle?.unavailable_reason || draftHurdle?.unavailable_reason) && (
        <p className="text-xs text-muted-foreground">
          {draftHurdle?.unavailable_reason ?? hurdle?.unavailable_reason}
        </p>
      )}
      {requiredReturn !== null && (!hurdle || !draftHurdle) && (
        <p className="text-xs text-muted-foreground">
          The calculation did not return an entry price for one or both models.
        </p>
      )}
    </div>
  );
}

export function DcfAssumptionImpact({
  model,
  companyId,
  assumption,
  percent,
  onVerified,
}: AssumptionScope & {
  percent: string;
  onVerified?: (replacement: string) => void;
}) {
  const [preview, setPreview] = useState<{
    replacement: string;
    accepted: FinancialModelCalculationPreview;
    proposed: FinancialModelCalculationPreview;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const value = /^-?\d{1,5}(?:\.\d{1,12})?$/.test(percent.trim())
    ? shiftDecimal(percent.trim(), -2)
    : null;
  const accepted = exactDcfAssumption(model, companyId, assumption);
  const result = preview?.replacement === value ? preview : null;

  async function calculate() {
    if (!value || busy) return;
    const request = draftDcfAssumption(model, companyId, assumption, value);
    if (!request) return;
    const { baseline, draft } = request;
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      async function load(body: typeof baseline) {
        const response = await fetch(
          `/api/research/financial-models/${model.id}/revisions/preview`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(15_000),
          },
        );
        if (response.status === 409)
          throw new Error(
            "The accepted model changed. Reload before testing this input.",
          );
        if (!response.ok)
          throw new Error(
            "The model could not calculate this input. Check the value and try again.",
          );
        const data: unknown = await response.json();
        if (
          !isFinancialModelCalculationPreview(data) ||
          data.model_id !== model.id ||
          data.current_revision_id !== assumption.revisionId ||
          data.base_revision_id !== assumption.revisionId ||
          data.model_currency !== model.model_currency ||
          data.outputs.return_methodology.code !==
            model.current_revision.outputs.return_methodology.code ||
          (body.required_return != null &&
            data.entry_price != null &&
            !sameDecimal(
              data.entry_price.required_return,
              body.required_return,
            ))
        )
          throw new Error(
            "The preview could not be matched to the accepted model.",
          );
        return data;
      }
      const [acceptedPreview, proposed] = await Promise.all([
        load(baseline),
        load(draft),
      ]);
      setPreview({ accepted: acceptedPreview, proposed, replacement: value });
      onVerified?.(value);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The preview is unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => void calculate()}
        disabled={
          busy || accepted === null || !value || sameDecimal(value, accepted)
        }
      >
        {busy ? "Calculating…" : "Preview impact"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {result && accepted !== null && (
        <Comparison
          accepted={result.accepted}
          proposed={result.proposed}
          requiredReturn={comparisonHurdle(model)}
          input={{
            label: dcfAssumptionLabels[assumption.field],
            before: formatPercent(accepted, 4),
            after: formatPercent(result.replacement, 4),
          }}
        />
      )}
      {!result && !busy && (
        <p className="text-xs text-muted-foreground">
          Compare the accepted model with a draft that changes this one input.
        </p>
      )}
    </div>
  );
}

export function DcfAssumptionWhatIf({
  model,
  companyId,
  assumption,
}: AssumptionScope) {
  const [percent, setPercent] = useState("");
  const accepted = exactDcfAssumption(model, companyId, assumption);
  if (accepted === null) return null;
  const name = dcfAssumptionLabels[assumption.field];
  return (
    <section
      aria-label="Test accepted input"
      className="space-y-3 rounded-xl border bg-card p-4"
    >
      <div>
        <h3 className="font-semibold">{name}</h3>
        <p className="text-xs text-muted-foreground">
          {assumption.scenario} · Model year {assumption.year} · Revision{" "}
          {model.current_revision.revision_number}
        </p>
      </div>
      <p className="text-sm">
        Accepted input <strong>{formatPercent(accepted, 4)}</strong>
      </p>
      <label className="block text-xs font-medium">
        Draft {name.toLowerCase()} (%)
        <input
          value={percent}
          onChange={(event) => setPercent(event.target.value)}
          inputMode="decimal"
          placeholder={shiftDecimal(accepted, 2)}
          className="mt-1 block min-h-10 w-full max-w-64 rounded-md border bg-background px-3 text-sm"
        />
      </label>
      <DcfAssumptionImpact {...{ model, companyId, assumption, percent }} />
      <p className="text-xs text-muted-foreground">
        This calculation is a draft. The accepted revision stays in force.
      </p>
    </section>
  );
}
