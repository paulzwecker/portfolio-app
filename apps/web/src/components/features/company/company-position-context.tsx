import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  AttentionEvent,
  AttentionFeed,
  CompanyDetail,
  CompanyExecutionPace,
  CompanyExpectedReturnHistory,
  CurrentNativeModelCalculation,
} from "@/lib/domain-contracts";
import { dateOnly, formatPercent } from "@/lib/display";
import { gapSize } from "@/components/features/decisions/allocation-gap-chart";
import { executionReviewPaceLabel } from "@/lib/execution-review";
import { formatPrice } from "./company-formatters";

type ReturnContext = {
  value: string;
  note?: string;
  calculation?: CurrentNativeModelCalculation;
};

function returnContext(
  models: CurrentNativeModelCalculation[],
  listing: CompanyDetail["listings"][number] | undefined,
  modelId?: string | null,
  latestPriceObservationId?: string | null,
): ReturnContext {
  const matches = listing
    ? models.filter(
        (model) =>
          model.market_price.listing_id === listing.id &&
          (!modelId || model.model_id === modelId),
      )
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
  const sameClose =
    quote.observation_id && quote.observation_id === latestPriceObservationId;
  const source = [
    model_name,
    !sameClose && quote.quote !== null
      ? formatPrice(quote.quote, quote.quote_currency)
      : null,
    !sameClose && quote.effective_at ? dateOnly(quote.effective_at) : null,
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
      calculation: matches[0],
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
    calculation: matches[0],
  };
}

type Brief = {
  title: string;
  reason: string;
  action: string;
  href: string;
  tone?: "warning" | "accent";
};

function reviewBrief(
  event: AttentionEvent,
  companyId: string,
  researchHref: string,
  financialsHref: string,
  valuationHref: string,
): Brief {
  const companyPath = `/company/${encodeURIComponent(companyId)}`;
  const specificTarget =
    event.href &&
    (event.href.startsWith(`${companyPath}?`) ||
      event.href.startsWith(`${companyPath}#`) ||
      (event.event_type === "RESEARCH_PROPOSAL" &&
        event.href === "/model-sync"))
      ? event.href
      : null;
  const modelEvent = [
    "MODEL_REVISION",
    "MODEL_OUTPUT_IMPORT",
    "EXPECTED_IRR_CHANGE",
  ].includes(event.event_type);
  return {
    title:
      event.event_type === "DATA_QUALITY"
        ? "Data needs review"
        : "Review new evidence",
    reason: event.effective_at
      ? `${event.title} · ${dateOnly(event.effective_at)}`
      : event.title,
    action: modelEvent ? "Review model" : "Review evidence",
    href:
      specificTarget ??
      (modelEvent
        ? valuationHref
        : event.event_type === "CONSENSUS_REVISION"
          ? financialsHref
          : researchHref),
    tone: "warning",
  };
}

export function companyDecisionAlert(
  attention: AttentionFeed | undefined,
  companyId: string,
) {
  const priority = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  return (
    attention?.events.reduce<AttentionEvent | null>((best, event) => {
      if (event.company_id !== companyId || event.status !== "REVIEW")
        return best;
      return !best || priority[event.severity] < priority[best.severity]
        ? event
        : best;
    }, null) ?? null
  );
}

function weightWidth(value: string, maximum: number) {
  return `${maximum > 0 ? (Number(value) / maximum) * 100 : 0}%`;
}

export function CompanyPositionContext({
  detail,
  listingId,
  modelId,
  latestPriceObservationId,
  history,
  historyError,
  execution,
  attention,
  attentionError,
  researchHref,
  financialsHref = researchHref,
  valuationHref,
}: {
  detail: CompanyDetail;
  listingId: string;
  modelId?: string | null;
  latestPriceObservationId?: string | null;
  history?: CompanyExpectedReturnHistory;
  historyError?: string;
  execution?: CompanyExecutionPace;
  attention?: AttentionFeed;
  attentionError?: string;
  researchHref: string;
  financialsHref?: string;
  valuationHref: string;
}) {
  const held = detail.positions.some(
    (position) => position.quantity !== null && Number(position.quantity) > 0,
  );
  const complete = detail.holding_snapshot?.completeness === "COMPLETE";
  const target = detail.target_revision_id ? detail.target_weight : null;
  const context = detail.portfolio_context;
  const listing = detail.listings.find((item) => item.id === listingId);
  const result: ReturnContext =
    history?.company_id === detail.company.id
      ? returnContext(
          history.current_calculations ?? [],
          listing,
          modelId,
          latestPriceObservationId,
        )
      : {
          value: historyError || history ? "Return unavailable" : "Loading…",
          note: undefined,
        };
  const entry = execution?.current;
  const decision = entry?.decision;
  const snapshot = decision?.input_snapshot;
  const matchesPosition =
    entry?.run.portfolio_id === detail.portfolio?.id &&
    decision?.company_id === detail.company.id &&
    decision?.holding_snapshot_id === detail.holding_snapshot?.id &&
    decision?.target_revision_id === detail.target_revision_id;
  const calculation = result.calculation;
  const matchedPace =
    matchesPosition &&
    calculation?.market_price.observation_id &&
    latestPriceObservationId === calculation.market_price.observation_id &&
    decision?.model_revision_id === calculation.revision_id &&
    decision?.price_observation_id ===
      calculation.market_price.observation_id &&
    snapshot?.valuation_listing_id === listingId &&
    snapshot?.holdings_freshness === "FRESH" &&
    snapshot?.price_freshness === "FRESH" &&
    decision?.decision_status === "AVAILABLE"
      ? decision.pace
      : null;
  const staleHoldings =
    matchesPosition && snapshot?.holdings_freshness === "STALE";
  const actual =
    complete && !staleHoldings && context?.allocation_status === "VALUED"
      ? context.current_weight
      : null;
  const gap =
    actual !== null && target !== null ? context?.allocation_gap : null;

  const decisionsHref =
    detail.portfolio && held
      ? `/portfolio/${encodeURIComponent(detail.portfolio.id)}/decisions?company=${encodeURIComponent(detail.company.id)}`
      : "/portfolio/overview#portfolio-allocation";
  const review = companyDecisionAlert(attention, detail.company.id);
  let brief: Brief;
  if (review) {
    brief = reviewBrief(
      review,
      detail.company.id,
      researchHref,
      financialsHref,
      valuationHref,
    );
  } else if (!complete || (held && actual === null)) {
    brief = {
      title:
        complete && !staleHoldings
          ? "Weight unavailable"
          : "Holdings need confirmation",
      reason: !complete
        ? "The latest holdings snapshot is incomplete or unavailable."
        : staleHoldings
          ? "The recorded execution review flagged stale holdings."
          : "This position needs current price and FX coverage before its weight can be compared.",
      action: "Check holdings",
      href: "/portfolio/overview#portfolio-holdings",
      tone: "warning",
    };
  } else if (attentionError) {
    brief = {
      title: "Attention data unavailable",
      reason: "The latest company alerts could not be checked.",
      action: "Open attention feed",
      href: "/attention",
      tone: "warning",
    };
  } else if (!attention || (!history && !historyError)) {
    brief = {
      title: "Checking the latest context",
      reason: "Loading company alerts and valuation coverage.",
      action: "Inspect valuation",
      href: valuationHref,
    };
  } else if (held && target === null) {
    brief = {
      title: "Set an allocation target",
      reason: "This holding has no accepted strategic target.",
      action: "Review allocation",
      href: decisionsHref,
      tone: "warning",
    };
  } else if (!calculation) {
    brief = {
      title: "Valuation needs review",
      reason:
        result.note ??
        "Current model coverage is unavailable for this listing.",
      action: "Inspect valuation",
      href: valuationHref,
      tone: "warning",
    };
  } else if (!held) {
    brief = {
      title:
        detail.company.lifecycle === "WATCHLIST"
          ? "On the watchlist"
          : "No current position",
      reason: "Follow the current quote and modeled return for this listing.",
      action: "Inspect valuation",
      href: valuationHref,
    };
  } else if (matchedPace && decision && entry) {
    const pace = executionReviewPaceLabel(matchedPace);
    brief = {
      title:
        matchedPace === "WAIT_LIMIT"
          ? "Watch entry price"
          : pace === pace.toUpperCase()
            ? pace.charAt(0) + pace.slice(1).toLowerCase()
            : pace,
      reason: decision.reason,
      action: "Review portfolio decision",
      href: decisionsHref,
      tone: "accent",
    };
  } else {
    brief = {
      title: entry ? "Execution needs review" : "Portfolio decision pending",
      reason: entry
        ? "Check the saved review against the current holdings, target and quote."
        : "No execution review has been recorded for this position.",
      action: "Review portfolio decision",
      href: decisionsHref,
      tone: entry ? "warning" : undefined,
    };
  }
  return (
    <PositionBrief
      brief={brief}
      actual={actual}
      target={target}
      gap={gap}
      listing={listing}
      result={result}
      staleHoldings={staleHoldings}
      held={held}
      effective={detail.holding_snapshot?.effective_at}
    />
  );
}

export function PositionBrief({
  brief,
  actual,
  target,
  gap,
  listing,
  result,
  staleHoldings,
  held,
  effective,
}: {
  brief: Brief;
  actual: string | null;
  target: string | null;
  gap?: string | null;
  listing?: { ticker: string };
  result: ReturnContext;
  staleHoldings?: boolean;
  held?: boolean;
  effective?: string | null;
}) {
  const maximum = Math.max(Number(actual ?? 0), Number(target ?? 0));
  return (
    <div className="min-w-0 space-y-3 rounded-xl border bg-card p-3.5 sm:p-5">
      <div aria-live="polite">
        <h3
          className={`text-base font-semibold tracking-tight sm:text-lg ${brief.tone === "warning" ? "text-warning" : brief.tone === "accent" ? "text-primary" : ""}`}
        >
          {brief.title}
        </h3>
        <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted-foreground">
          {brief.reason}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-y py-2.5">
        <div>
          <dt className="text-xs text-muted-foreground">Portfolio weight</dt>
          <dd className="mt-1 font-semibold tabular-nums">
            {actual !== null
              ? formatPercent(actual, 2)
              : staleHoldings
                ? "Holdings stale"
                : held
                  ? "Held · unvalued"
                  : "Unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Accepted target</dt>
          <dd className="mt-1 font-semibold tabular-nums">
            {target !== null ? formatPercent(target, 2) : "Not set"}
          </dd>
        </div>
        {actual !== null && target !== null && Number.isFinite(maximum) && (
          <div className="col-span-2">
            <dt className="sr-only">Allocation gap</dt>
            <dd className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="relative h-1 min-w-8 flex-1 rounded-full bg-muted"
              >
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-primary"
                  style={{ width: weightWidth(actual, maximum) }}
                />
                <span
                  className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded bg-foreground/65"
                  style={{ left: weightWidth(target, maximum) }}
                />
              </span>
              {gap != null && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  {Number(gap) === 0
                    ? "At target"
                    : `${gapSize(gap)} ${Number(gap) > 0 ? "below" : "above"} target`}
                </span>
              )}
            </dd>
          </div>
        )}
        <div className="col-span-2">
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild size="sm">
          <Link href={brief.href}>
            {brief.action}{" "}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </Button>
        {effective && (
          <span className="text-xs text-muted-foreground">
            Holdings {dateOnly(effective)}
          </span>
        )}
      </div>
    </div>
  );
}
