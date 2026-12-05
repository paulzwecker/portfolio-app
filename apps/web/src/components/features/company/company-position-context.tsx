import Link from "next/link";
import type {
  CompanyDetail,
  CompanyExecutionPace,
  CompanyExpectedReturnHistory,
  CurrentNativeModelCalculation,
} from "@/lib/domain-contracts";
import {
  allocationKind,
  allocationLabels,
} from "@/components/features/portfolio/allocation-review";
import { dateOnly, formatPercent } from "@/lib/display";
import { gapSize } from "@/components/features/decisions/allocation-gap-chart";
import { executionPaceLabel } from "@/components/execution-pace";

function describePosition(detail: CompanyDetail) {
  const context = detail.portfolio_context;
  const held = detail.positions.some(
    (p) => p.quantity !== null && Number(p.quantity) > 0,
  );
  const complete = detail.holding_snapshot?.completeness === "COMPLETE";
  const target = detail.target_revision_id ? detail.target_weight : null;
  if (!complete) return { held, target, label: "Holdings need confirmation" };
  if (!held)
    return {
      held,
      target,
      label:
        target !== null && Number(target) > 0
          ? "Target without a holding"
          : "No current position",
    };
  if (target === null)
    return { held, target, label: "Position target needs review" };
  const kind = allocationKind({
    actual:
      context?.allocation_status === "VALUED" ? context.current_weight : null,
    target,
    gap: context?.allocation_gap ?? null,
  });
  return { held, target, label: allocationLabels[kind] };
}

function returnContext(
  models: CurrentNativeModelCalculation[],
  listing: CompanyDetail["listings"][number] | undefined,
) {
  const matches = listing
    ? models.filter((model) => model.market_price.listing_id === listing.id)
    : [];
  if (matches.length > 1)
    return {
      value: "Multiple valuations",
      note: "Compare the models for this listing in Valuation.",
    };
  if (matches.length === 0 || !listing)
    return {
      value: "No expected return recorded",
      note: "A current model is needed for this listing.",
    };
  const { outputs, market_price: quote, model_name } = matches[0];
  const source = [
    model_name,
    quote.effective_at ? dateOnly(quote.effective_at) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  if (
    quote.status !== "AVAILABLE" ||
    outputs.price_status !== "FRESH" ||
    quote.quote === null ||
    Number(quote.quote) <= 0 ||
    !quote.effective_at ||
    !listing.currency ||
    listing.currency !== quote.quote_currency ||
    listing.currency !== outputs.model_currency ||
    quote.listing_currency !== listing.currency
  ) {
    return {
      value: "Return unavailable",
      note:
        outputs.price_unavailable_reason ??
        quote.reason ??
        "A fresh quote in the model currency is required.",
    };
  }
  const method = outputs.return_methodology;
  if (method.code === "REVIEWED_EQUITY_RETURN")
    return {
      value: "Reviewed equity return",
      note: "Inspect the dated return and its assumptions in Valuation.",
    };
  if (outputs.expected_cash_flow_irr === null)
    return {
      value: "No expected return recorded",
      note: outputs.irr_unavailable_reason ?? source,
    };
  const value =
    formatPercent(outputs.expected_cash_flow_irr, 2) +
    (method.perspective === "EQUITY" ? " equity IRR" : " enterprise IRR");
  const comparableHurdle =
    method.perspective === "EQUITY" &&
    ["OWNER_CASH_FLOW_EQUITY_IRR", "RESIDUAL_INCOME_EQUITY_IRR"].includes(
      method.code,
    );
  const hurdle = `${formatPercent(outputs.hurdle, 2)} model hurdle`;
  const excess = outputs.expected_excess;
  let comparison = hurdle;
  if (excess !== null) {
    comparison =
      Number(excess) === 0
        ? `At the ${hurdle}`
        : `${gapSize(excess)} ${Number(excess) > 0 ? "above" : "below"} the ${hurdle}`;
  }
  return {
    value,
    note: comparableHurdle ? `${comparison} · ${source}` : source,
  };
}

export function CompanyPositionContext({
  detail,
  listingId,
  history,
  historyError,
  execution,
  researchHref,
  valuationHref,
}: {
  detail: CompanyDetail;
  listingId: string;
  history?: CompanyExpectedReturnHistory;
  historyError?: string;
  execution?: CompanyExecutionPace;
  researchHref: string;
  valuationHref: string;
}) {
  const { held, target, label } = describePosition(detail);
  const context = detail.portfolio_context;
  const listing = detail.listings.find((item) => item.id === listingId);
  const result =
    history?.company_id === detail.company.id
      ? returnContext(history.current_calculations ?? [], listing)
      : {
          value: historyError || history ? "Return unavailable" : "Loading…",
          note: undefined,
        };
  const entry = execution?.current;
  const timing =
    entry?.run.portfolio_id === detail.portfolio?.id &&
    entry?.decision.company_id === detail.company.id
      ? entry
      : undefined;
  const priorTimingBasis =
    timing &&
    (timing.decision.holding_snapshot_id !== detail.holding_snapshot?.id ||
      timing.decision.target_revision_id !== detail.target_revision_id);
  const comparableWeight =
    detail.holding_snapshot?.completeness === "COMPLETE" &&
    context?.allocation_status === "VALUED" &&
    context.current_weight !== null;
  const decisionsHref =
    detail.portfolio && held
      ? `/portfolio/${encodeURIComponent(detail.portfolio.id)}/decisions?company=${encodeURIComponent(detail.company.id)}`
      : "/portfolio#portfolio-allocation";
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div>
        <p className="text-xs font-medium text-muted-foreground">
          {detail.portfolio?.name ?? "Portfolio position"}
          {detail.holding_snapshot?.effective_at
            ? " · Holdings as of " +
              dateOnly(detail.holding_snapshot.effective_at)
            : ""}
        </p>
        <h3 className="mt-1 text-lg font-semibold tracking-tight">{label}</h3>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y py-3 md:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Portfolio weight</dt>
          <dd className="mt-1 font-semibold tabular-nums">
            {context?.current_weight != null
              ? formatPercent(context.current_weight, 2)
              : held
                ? "Held · unvalued"
                : "Unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Accepted target</dt>
          <dd className="mt-1 font-semibold tabular-nums">
            {target !== null
              ? formatPercent(target, 2)
              : "No strategic target recorded"}
          </dd>
          {target !== null &&
            comparableWeight &&
            context.allocation_gap !== null &&
            Number(context.allocation_gap) !== 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                {gapSize(context.allocation_gap)}{" "}
                {Number(context.allocation_gap) > 0
                  ? "below target"
                  : "above target"}
              </p>
            )}
        </div>
        <div className="col-span-2 md:col-span-1">
          <dt className="text-xs text-muted-foreground">
            Modeled return{listing ? " · " + listing.ticker : ""}
          </dt>
          <dd className="mt-1 font-semibold tabular-nums">{result.value}</dd>
          {result.note && (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {result.note}
            </p>
          )}
        </div>
      </dl>
      {timing && held && (
        <div className="text-sm">
          <p className="font-medium">
            {priorTimingBasis ? "Earlier timing review" : "Timing review"} ·{" "}
            {dateOnly(timing.run.as_of)}
          </p>
          <p className="mt-1 leading-5 text-muted-foreground">
            {timing.decision.pace
              ? executionPaceLabel(timing.decision.pace) + " · "
              : ""}
            {timing.decision.reason}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium text-primary">
        <Link
          href={decisionsHref}
          className="underline-offset-4 hover:underline"
        >
          Portfolio decisions
        </Link>
        <Link
          href={valuationHref}
          className="underline-offset-4 hover:underline"
        >
          Inspect valuation
        </Link>
        <Link
          href={researchHref}
          className="underline-offset-4 hover:underline"
        >
          Review evidence
        </Link>
      </div>
    </div>
  );
}
