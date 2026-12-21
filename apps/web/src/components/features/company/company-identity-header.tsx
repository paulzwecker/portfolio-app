"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { DataFreshnessIndicator } from "@/components/app/data-freshness-indicator";
import { Building2 } from "lucide-react";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Badge } from "@/components/ui/badge";
import { PendingOrError } from "@/components/app/empty-state";
import { companyResearchHref } from "./company-navigation";
import {
  publishedPrice,
  type CompanyIdentity,
  type CompanyPublication,
} from "./company-publication";
import { companyHref, visitorHome } from "../portfolio/visitor/links";
import type { ListingMarketData } from "@/lib/domain-contracts";
import { marketDate, formatCurrency, formatPercent } from "@/lib/display";

type MarketState = {
  data?: ListingMarketData[];
  error?: string;
  retry: () => void;
};

export function CompanyIdentityHeader({
  detail,
  shared,
  marketState,
  actions,
  detailsAction,
  visitorAction,
  listingId,
  onListingChange,
  fromPortfolio,
  backToModels = false,
  compact = false,
}: {
  detail: CompanyIdentity;
  shared?: CompanyPublication;
  marketState: MarketState;
  actions?: ReactNode;
  detailsAction?: ReactNode;
  visitorAction?: ReactNode;
  listingId: string;
  onListingChange: (id: string) => void;
  fromPortfolio: boolean;
  backToModels?: boolean;
  compact?: boolean;
}) {
  const market = marketState.data?.find(
    (item) => item.listing.id === listingId,
  );
  const listing = detail.listings.find((item) => item.id === listingId);
  const last = shared && publishedPrice(shared)?.points.at(-1);
  const quote =
    market?.latest ??
    (last
      ? {
          market_date: last.day,
          split_adjusted_close: last.value,
          native_close: null,
          currency: listing?.currency,
          provider: null,
          observed_at: undefined,
          data_quality: null,
        }
      : null);
  const currency = quote?.currency ?? listing?.currency ?? null;
  const native =
    quote?.split_adjusted_close == null && quote?.native_close != null;
  const shownPrice = native ? quote?.native_close : quote?.split_adjusted_close;

  const freshness = native ? market?.native_freshness : market?.freshness;
  const return3m = market?.price_regime?.return_3m;
  const movement = return3m == null ? null : Number(return3m);
  const lifecycle = detail.company.lifecycle
    ?.toLowerCase()
    .replaceAll("_", " ");
  const showReportingCurrency =
    detail.company.reporting_currency &&
    (!compact || detail.company.reporting_currency !== listing?.currency);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link
          className="text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
          href={
            shared
              ? visitorHome + "?section=universe"
              : fromPortfolio
                ? "/portfolio/overview#portfolio-holdings"
                : "/portfolio/universe"
          }
        >
          {fromPortfolio ? "← Back to holdings" : "← Back to universe"}
        </Link>
        {visitorAction}
        {fromPortfolio && !compact && (
          <Link
            href="/portfolio/overview#portfolio-allocation"
            className="ml-auto font-medium text-primary hover:underline"
          >
            Review allocation →
          </Link>
        )}
      </div>
      <header className="min-w-0 overflow-hidden rounded-2xl border bg-card">
        <div
          className={`grid px-4 py-3.5 sm:px-5 ${compact ? "grid-cols-[minmax(0,1fr)_auto] items-start gap-2" : "gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"}`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`grid shrink-0 place-items-center rounded-xl bg-primary/10 text-base font-semibold text-primary ${compact ? "size-8 sm:size-9" : "size-9 sm:size-11"}`}
              >
                {listing?.ticker ? (
                  listing.ticker.slice(0, 2)
                ) : (
                  <Building2 className="size-5" />
                )}
              </span>
              <div className="min-w-0">
                <h1 className="break-words text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
                  {detail.company.name}
                </h1>
                {(!compact ||
                  lifecycle ||
                  showReportingCurrency ||
                  detail.company.is_demo) && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {(!compact || lifecycle) && (
                      <span className="capitalize">
                        {lifecycle ?? "Lifecycle unassigned"}
                      </span>
                    )}
                    {showReportingCurrency && (
                      <span>
                        Reports in {detail.company.reporting_currency}
                      </span>
                    )}
                    {detail.company.is_demo && (
                      <Badge variant="secondary">Demo data</Badge>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className={compact ? "mt-1 ms-11 sm:ms-12" : "mt-2"}>
              {compact && detail.listings.length === 1 && listing ? (
                <p className="break-words text-xs font-medium text-muted-foreground">
                  {listing.ticker} · {listing.venue} ·{" "}
                  {listing.currency ?? "Currency unknown"}
                </p>
              ) : detail.listings.length > 0 ? (
                <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="sr-only">Select exact listing</span>
                  <select
                    aria-label="Select exact listing"
                    value={listingId}
                    onChange={(event) => onListingChange(event.target.value)}
                    className="h-8 max-w-full rounded-md border bg-background px-2 text-xs"
                  >
                    {detail.listings.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.ticker} · {item.venue} ·{" "}
                        {item.currency ?? "Currency unknown"}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No listed security available.
                </p>
              )}
            </div>
          </div>
          {compact ? (
            detailsAction
          ) : (
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 border-t pt-2 sm:block sm:border-t-0 sm:pt-0 sm:text-right">
              <p className="col-span-2 text-xs text-muted-foreground">
                {native ? "Unadjusted native close" : "Split-adjusted close"} ·{" "}
                {currency ?? "Unknown"}
              </p>
              <p className="mt-0.5 break-words text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
                {shownPrice == null
                  ? "Unavailable"
                  : formatCurrency(shownPrice, currency, 2)}
              </p>
              {quote && (
                <p className="mt-0.5 text-right text-xs text-muted-foreground">
                  <time dateTime={quote.market_date}>
                    {marketDate(quote.market_date)}
                  </time>
                  {freshness &&
                    freshness !== "FRESH" &&
                    ` · ${freshness.toLowerCase().replaceAll("_", " ")}`}
                  {quote.provider === "EODHD_DEMO" &&
                    " · Indicative test-drive data"}
                </p>
              )}
              {movement != null && Number.isFinite(movement) && (
                <p className="mt-0.5 text-sm">
                  <span
                    className={
                      movement < 0
                        ? "font-semibold text-negative"
                        : movement > 0
                          ? "font-semibold text-positive"
                          : "font-semibold"
                    }
                  >
                    {movement > 0 ? "+" : ""}
                    {formatPercent(return3m ?? null, 1)}
                  </span>{" "}
                  <span className="text-xs text-muted-foreground">
                    in 3 months
                  </span>
                </p>
              )}
              <Link
                className="mt-0.5 inline-flex justify-end text-xs font-medium text-primary underline-offset-4 hover:underline"
                href={
                  shared
                    ? companyHref(shared.issuer, shared.listing, "history")
                    : companyResearchHref(detail.company.id, {
                        listingId,
                        fromPortfolio,
                        backToModels,
                        view: "history",
                      })
                }
              >
                Prices &amp; history
              </Link>
              {marketState.error && (
                <div className="mt-2 sm:ml-auto sm:max-w-sm">
                  <PendingOrError
                    error={marketState.error}
                    retry={marketState.retry}
                  />
                </div>
              )}
            </div>
          )}
          {compact &&
            listing &&
            !market &&
            (marketState.error || marketState.data) && (
              <p className="col-span-full text-xs text-warning" role="status">
                {marketState.error
                  ? "Closing price could not be loaded."
                  : "No closing price recorded for this listing."}
                {marketState.error && (
                  <button
                    type="button"
                    className="ms-2 min-h-8 font-medium text-primary underline"
                    onClick={marketState.retry}
                  >
                    Retry price
                  </button>
                )}
              </p>
            )}
        </div>
        {!compact && !shared && (
          <details className="border-t px-4 text-sm sm:px-5">
            <summary className="w-fit cursor-pointer py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
              Data &amp; refresh
            </summary>
            <div className="space-y-4 pb-4">
              {market ? (
                <DataFreshnessIndicator
                  state={
                    native
                      ? (market.native_freshness ?? "NO_DATA")
                      : market.freshness
                  }
                  observedAt={quote?.observed_at}
                  source={quote?.provider ?? "No quote source"}
                  detail={
                    quote
                      ? `Market date ${marketDate(quote.market_date)} · ${quote.data_quality}${native ? " · Unadjusted native close" : ""}${quote.provider === "EODHD_DEMO" ? " · Indicative test-drive data" : ""}`
                      : "No quote for this listing"
                  }
                />
              ) : marketState.error || marketState.data ? (
                <div className="space-y-2">
                  <StatusIndicator status="UNAVAILABLE" />
                  <p className="text-xs text-muted-foreground">
                    {marketState.error
                      ? "Listing quote state could not be loaded."
                      : "No quote recorded for this exact listing."}
                  </p>
                </div>
              ) : (
                <StatusIndicator
                  status="REFRESHING"
                  label="Loading quote context"
                />
              )}
            </div>
            {actions && <div className="pb-5">{actions}</div>}
          </details>
        )}
      </header>
    </div>
  );
}
