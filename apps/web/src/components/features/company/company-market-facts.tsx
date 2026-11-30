"use client";

import { Badge } from "@/components/ui/badge";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingOrError } from "@/components/app/empty-state";
import type { ListingMarketData } from "@/lib/domain-contracts";
import { PriceHistoryChart } from "./price-history-chart";
import { marketDate, statusLabel } from "@/lib/display";

import {
  formatPrice,
  rateLabel,
} from "@/components/features/company/company-formatters";
type MarketState = {
  data?: ListingMarketData[];
  error?: string;
  retry: () => void;
};

export function MarketFacts({ marketState }: { marketState: MarketState }) {
  return (
    <section
      id="market-facts"
      aria-labelledby="market-facts-title"
      className="mb-8 scroll-mt-5"
    >
      <div className="mb-3">
        <h2 id="market-facts-title" className="text-xl font-semibold">
          Market facts
        </h2>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Closing prices by exchange and trading currency.
        </p>
      </div>
      {!marketState.data ? (
        <PendingOrError error={marketState.error} retry={marketState.retry} />
      ) : marketState.data.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            No supported exchange listing has been recorded.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {marketState.data.map((market) => {
            const regime = market.price_regime;
            const native =
              market.history.length === 0 &&
              (market.native_history?.length ?? 0) > 0;
            const history = native
              ? (market.native_history ?? [])
              : market.history;
            const freshness = native
              ? (market.native_freshness ?? "NO_DATA")
              : market.freshness;
            return (
              <Card key={market.listing.id} className="min-w-0 shadow-none">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">
                      {market.listing.ticker} · {market.listing.venue} ·{" "}
                      {market.listing.currency ?? "Currency unknown"}
                    </CardTitle>
                    <Badge
                      variant={freshness === "FRESH" ? "default" : "secondary"}
                    >
                      {freshness === "FRESH" && market.age_days !== null
                        ? `Fresh · ${market.age_days}d`
                        : statusLabel(freshness).toLowerCase()}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">
                        {native
                          ? "Latest unadjusted native close"
                          : "Latest split-adjusted close"}
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">
                        {formatPrice(
                          native
                            ? (market.latest?.native_close ?? null)
                            : (market.latest?.split_adjusted_close ?? null),
                          market.latest?.currency ??
                            market.listing.currency ??
                            null,
                        )}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {market.latest
                          ? `${marketDate(market.latest.market_date)} · ${market.latest.provider}`
                          : "No dated quote is available for this listing."}
                      </p>
                    </div>
                    {market.latest?.data_quality &&
                      market.latest.data_quality !== "PASS" && (
                        <p className="text-xs text-warning">
                          Quote quality ·{" "}
                          {statusLabel(market.latest.data_quality)}
                        </p>
                      )}
                    {regime && (
                      <p className="text-right text-xs text-muted-foreground">
                        {regime.regime ??
                          regime.trend_state ??
                          "Regime unavailable"}
                        <br />
                        As of {marketDate(regime.as_of)}
                      </p>
                    )}
                  </div>
                  <details className="border-t pt-3">
                    <summary className="cursor-pointer text-xs font-medium">
                      Price history and regime measures (90 sessions)
                    </summary>
                    <div className="mt-3 space-y-3">
                      {" "}
                      {history.length >= 2 ? (
                        <PriceHistoryChart
                          native={native}
                          market={market}
                          observations={history}
                          label={
                            native
                              ? "Recent unadjusted native daily closing prices"
                              : "Recent split-adjusted daily closing prices"
                          }
                        />
                      ) : (
                        <p className="rounded-md bg-secondary/40 px-3 py-4 text-xs text-muted-foreground">
                          Price history is unavailable or too short to chart.
                        </p>
                      )}
                      {native && (
                        <p className="text-xs text-muted-foreground">
                          Unadjusted native prices can jump after splits or
                          distributions; these are not comparable investment
                          returns.{" "}
                          {market.latest?.provider === "EODHD_DEMO" &&
                            "EODHD test-drive data is indicative."}
                        </p>
                      )}
                      {!native && (
                        <dl className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-4">
                          {[
                            [
                              "20-day average",
                              regime?.dma_20
                                ? formatPrice(
                                    regime.dma_20,
                                    market.listing.currency ?? null,
                                  )
                                : "Unavailable",
                            ],
                            [
                              "50-day average",
                              regime?.dma_50
                                ? formatPrice(
                                    regime.dma_50,
                                    market.listing.currency ?? null,
                                  )
                                : "Unavailable",
                            ],
                            [
                              "200-day average",
                              regime?.dma_200
                                ? formatPrice(
                                    regime.dma_200,
                                    market.listing.currency ?? null,
                                  )
                                : "Unavailable",
                            ],
                            [
                              "52-week drawdown",
                              rateLabel(regime?.drawdown_52w ?? null),
                            ],
                            [
                              "1-month return",
                              rateLabel(regime?.return_1m ?? null),
                            ],
                            [
                              "3-month return",
                              rateLabel(regime?.return_3m ?? null),
                            ],
                            [
                              "6-month return",
                              rateLabel(regime?.return_6m ?? null),
                            ],
                            [
                              "20-day realized volatility",
                              rateLabel(regime?.realized_vol_20d ?? null),
                            ],
                          ].map(([label, value]) => (
                            <div key={label} className="min-w-0">
                              <dt className="text-[10px] leading-4 text-muted-foreground">
                                {label}
                              </dt>
                              <dd className="mt-1 break-words text-xs font-medium tabular-nums">
                                {value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {regime?.data_quality === "PASS"
                          ? `Trend: ${regime.trend_state ?? "Unavailable"} · Correction: ${regime.correction_state ?? "Unavailable"}`
                          : (regime?.quality_reason ??
                            "No regime snapshot is available for this listing.")}
                      </p>
                    </div>
                  </details>{" "}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
