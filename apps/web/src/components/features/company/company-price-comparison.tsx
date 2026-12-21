"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { companyResearchHref } from "./company-navigation";
import { useSearchParams } from "next/navigation";
import { useResearch } from "@/hooks/use-research";
import {
  isCorporateActions,
  type CompanyExpectedReturnHistory,
  type ListingMarketData,
} from "@/lib/domain-contracts";
import { dateTime, formatPercent } from "@/lib/display";
import {
  isReturnHurdle,
  matchesReturnHurdleRequest,
} from "@/lib/return-hurdle-contracts";
import {
  CORPORATE_ACTION_LIMIT,
  fairValueAt,
  fairValueModels,
} from "./company-fair-value";
import {
  filterByHistoricalRange,
  type HistoricalRange,
} from "./historical-range";
import { PriceHistoryChart } from "./price-history-chart";
import {
  comparablePriceHistory,
  type PriceFairValueOverlay,
} from "./price-fair-value-overlay";
import { formatPrice } from "./company-formatters";

type ValuationRead = {
  data?: CompanyExpectedReturnHistory;
  error?: string;
  retry: () => void;
};

export function CompanyPriceComparison({
  market,
  observations,
  native = false,
  label,
  valuationState,
  allowRange = false,
  compactOverview = false,
}: {
  market: ListingMarketData;
  observations: ListingMarketData["history"];
  native?: boolean;
  label?: string;
  valuationState: ValuationRead;
  allowRange?: boolean;
  compactOverview?: boolean;
}) {
  const [choice, setChoice] = useState<string | null>(null);
  const queryParams = useSearchParams();
  const requested = queryParams?.get("model");
  const [range, setRange] = useState<HistoricalRange>("ALL");
  const history = valuationState.data;
  const query = new URLSearchParams({
    limit: String(CORPORATE_ACTION_LIMIT),
    as_of: history?.as_of ?? "",
    known_at: history?.known_at ?? "",
  });
  const actions = useResearch(
    `listings/${encodeURIComponent(market.listing.id)}/corporate-actions?${query}`,
    isCorporateActions,
    0,
    Boolean(history?.history.length),
  );
  const candidates = useMemo(
    () => fairValueModels(history, market.listing, actions.data, native),
    [history, market.listing, actions.data, native],
  );
  const selectedId = choice ?? requested;
  const selected =
    selectedId != null
      ? (candidates.find((model) => model.modelId === selectedId) ?? null)
      : candidates.length === 1
        ? candidates[0]
        : null;
  const showModelPicker =
    candidates.length > 1 ||
    (selectedId != null && candidates.length > 0 && !selected);
  const prices = allowRange
    ? filterByHistoricalRange(observations, range, (row) => row.market_date)
    : observations;
  const matchingPrices = comparablePriceHistory(
    prices,
    market.listing,
    history,
    native,
  );
  const marker = selected?.current ? undefined : selected?.currentMarker;
  const overlay: PriceFairValueOverlay | undefined =
    selected && matchingPrices && selected.revisions.length
      ? {
          currency: selected.currency,
          currentValue:
            selected.current?.weightedFairValue ??
            marker?.weightedFairValue ??
            null,
          currentMarker: marker,
          changeTimes: [
            ...selected.revisions.map((row) => row.availableAt),
            ...selected.shareChanges,
            selected.cutoffAt + 1,
          ],
          referenceTime:
            marker?.at ??
            selected.current?.availableAt ??
            selected.revisions[selected.revisions.length - 1].availableAt,
          valueAt: (time) =>
            fairValueAt(selected, time)?.weightedFairValue ?? null,
        }
      : undefined;
  const failed = valuationState.error || actions.error;
  const pending = !history || (history.history.length > 0 && !actions.data);
  const usable =
    selected &&
    matchingPrices &&
    (marker ||
      selected.revisions.some(
        (row) =>
          row.weightedFairValue != null &&
          fairValueAt(selected, row.availableAt)?.weightedFairValue != null,
      ));
  const calculation = history?.current_calculations?.find(
    (item) => item.model_id === selected?.modelId,
  );
  const quote = calculation?.market_price;
  const hurdleRequest =
    usable &&
    calculation &&
    calculation.model_type !== "SOURCE_SCENARIO_V1" &&
    !native &&
    market.freshness === "FRESH" &&
    quote?.status === "AVAILABLE" &&
    quote.observation_id &&
    quote.observation_id === market.latest?.id &&
    quote.listing_id === market.listing.id &&
    quote.quote_currency === market.listing.currency &&
    calculation.outputs.price_status === "FRESH" &&
    Number(calculation.outputs.hurdle) >= 0 &&
    Number(calculation.outputs.hurdle) < 1 &&
    calculation.outputs.model_currency === market.listing.currency
      ? {
          modelId: calculation.model_id,
          revisionId: calculation.revision_id,
          requiredReturn: calculation.outputs.hurdle,
          entryPrice: null,
        }
      : null;
  const hurdleState = useResearch(
    hurdleRequest
      ? `financial-models/${encodeURIComponent(hurdleRequest.modelId)}/return-hurdle?${new URLSearchParams({ base_revision_id: hurdleRequest.revisionId, required_return: hurdleRequest.requiredReturn })}`
      : "",
    isReturnHurdle,
    0,
    hurdleRequest !== null,
  );
  const hurdle = hurdleState.data;
  const entryThreshold =
    hurdleRequest &&
    hurdle &&
    hurdle.status === "AVAILABLE" &&
    hurdle.weighted_entry_price !== null &&
    hurdle.company_id === history?.company_id &&
    hurdle.valuation_listing_id === market.listing.id &&
    hurdle.model_currency === market.listing.currency &&
    hurdle.return_methodology.id ===
      calculation?.outputs.return_methodology.id &&
    hurdle.market_price.observation_id === quote?.observation_id &&
    hurdle.market_price.status === "AVAILABLE" &&
    matchesReturnHurdleRequest(hurdle, hurdleRequest)
      ? {
          amount: hurdle.weighted_entry_price,
          basis: `${formatPercent(hurdle.required_return, 2)} ${hurdle.return_methodology.perspective === "EQUITY" ? "equity" : "enterprise"} IRR · revision ${hurdle.revision_number}`,
        }
      : undefined;
  const reason = failed
    ? "Fair value could not be verified."
    : pending
      ? "Loading model fair value…"
      : !matchingPrices
        ? "The price and model records could not be compared for this period."
        : showModelPicker && !selected
          ? "Choose a valuation model to compare with this listing."
          : !usable
            ? "No comparable accepted fair value for this listing."
            : null;
  return (
    <section
      aria-label="Market price and model fair value"
      className="space-y-3"
    >
      <PriceControls
        showRange={observations.length > 1 && allowRange}
        showModelPicker={showModelPicker}
        range={range}
        setRange={setRange}
        candidates={candidates}
        modelId={selected?.modelId ?? ""}
        setChoice={setChoice}
      />
      <PriceHistoryChart
        market={market}
        observations={prices}
        native={native}
        label={label}
        fairValue={usable ? overlay : undefined}
        entryThreshold={entryThreshold}
        compactOverview={compactOverview}
      />
      {reason && (
        <p className="text-xs text-muted-foreground">
          {reason}
          {failed && (
            <button
              type="button"
              onClick={actions.error ? actions.retry : valuationState.retry}
              className="ml-2 font-medium text-primary underline"
            >
              Retry fair value
            </button>
          )}
        </p>
      )}
      {selected && history && (
        <Link
          href={
            companyResearchHref(history.company_id, {
              view: "valuation",
              listingId: market.listing.id,
              modelId: selected.modelId,
              fromPortfolio: queryParams?.get("from") === "portfolio",
              backToModels: queryParams?.get("back") === "models",
            }) + "#valuation-workspace"
          }
          className="inline-flex min-h-9 max-w-full items-center gap-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-ring"
        >
          Open model <ArrowUpRight aria-hidden="true" className="size-4" />
          <span className="sr-only">{selected.label}</span>
        </Link>
      )}
      {selected && !compactOverview && (
        <details className="border-t pt-2 text-xs text-muted-foreground">
          <summary className="w-fit cursor-pointer font-medium">
            Fair value source · {selected.label}
          </summary>
          <div className="mt-2 space-y-1">
            <p>
              Probability-weighted fair value per listed share ·{" "}
              {market.listing.ticker} · {market.listing.venue} ·{" "}
              {selected.currency}.
            </p>
            {marker && (
              <p>
                The diamond shows a single recalculation of revision{" "}
                {marker.revisionNumber} at{" "}
                {dateTime(new Date(marker.at).toISOString())} using the{" "}
                {dateTime(marker.quoteAt)} quote from {marker.source}.
              </p>
            )}
            <ul className="divide-y">
              {[...selected.revisions].reverse().map((revision) => (
                <li key={revision.revisionId} className="space-y-0.5 py-2">
                  <p className="font-medium text-foreground">
                    Revision {revision.revisionNumber} ·{" "}
                    {revision.weightedFairValue == null
                      ? "No comparable value"
                      : formatPrice(
                          revision.weightedFairValue,
                          selected.currency,
                        )}
                  </p>
                  <p>
                    Effective {dateTime(revision.effectiveAt)} · recorded{" "}
                    {dateTime(revision.recordedAt)}.
                  </p>
                  {revision.source && (
                    <p className="break-words">{revision.source}</p>
                  )}
                </li>
              ))}
            </ul>
            {selected.revisions.some(
              (revision) => revision.weightedFairValue != null,
            ) && (
              <p>
                The dashed line starts when an accepted value was both effective
                and known. Gaps mark unavailable or incompatible values.
              </p>
            )}
          </div>
        </details>
      )}
    </section>
  );
}

export function PriceControls({
  showRange,
  showModelPicker,
  range,
  setRange,
  candidates,
  modelId,
  setChoice,
}: {
  showRange: boolean;
  showModelPicker: boolean;
  range: HistoricalRange;
  setRange: (range: HistoricalRange) => void;
  candidates: readonly { modelId: string; label: string }[];
  modelId: string;
  setChoice: (key: string) => void;
}) {
  return (
    <>
      {(showRange || showModelPicker) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {showRange && (
            <div
              role="group"
              aria-label="Closing price window"
              className="inline-flex rounded-lg border bg-muted/40 p-0.5"
            >
              {(
                [
                  ["30D", "1M"],
                  ["90D", "3M"],
                  ["ALL", "All"],
                ] as const
              ).map(([id, name]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={range === id}
                  onClick={() => setRange(id)}
                  className={`min-h-8 rounded-md px-2.5 text-xs font-semibold ${range === id ? "bg-card text-primary shadow-sm" : "text-muted-foreground"}`}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {showModelPicker && (
            <label className="flex max-w-full min-w-0 items-center gap-2 text-xs font-medium">
              Valuation model
              <select
                aria-label="Price chart valuation model"
                value={modelId}
                onChange={(event) => setChoice(event.target.value)}
                className="min-h-9 min-w-0 max-w-full rounded-md border bg-card px-2"
              >
                <option value="">Select a model</option>
                {candidates.map((model) => (
                  <option key={model.modelId} value={model.modelId}>
                    {model.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </>
  );
}
