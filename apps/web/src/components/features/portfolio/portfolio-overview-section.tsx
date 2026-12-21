"use client";

import type { VisitorSummary } from "@/lib/visitor-portfolio";
import { useId, useState } from "react";
import { Info } from "lucide-react";
import Link from "next/link";
import { DataFreshnessIndicator } from "@/components/app/data-freshness-indicator";
import { MetricCard } from "@/components/app/metric-card";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PortfolioSnapshotCard } from "./portfolio-snapshot-card";
import { PortfolioMarketRefreshAction } from "./portfolio-market-refresh-action";
import {
  ReviewCountLink,
  ReviewLinks,
  useReviewQueue,
} from "../research/review-hub";
import { ExecutionPriorities } from "../decisions/execution-review";
import { ValuationFxEvidence } from "@/components/features/portfolio/valuation-fx-evidence";
import type { Overview } from "@/lib/domain-contracts";
import { dateTime, marketDate, statusLabel } from "@/lib/display";
import {
  countNote,
  currency,
  nullableNumber,
  percent,
  portfolioCoverageTone,
  type PortfolioHoldingRow,
} from "@/components/features/portfolio/portfolio-data";

export function PortfolioOverviewSection({
  overview,
  summary,
  rows,
}: (
  | { overview: Overview; summary?: never }
  | { summary: VisitorSummary; overview?: never }
) & { rows: PortfolioHoldingRow[] }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();
  const portfolio = overview?.portfolio.id ?? "publication";
  const queue = useReviewQueue(portfolio);
  // Use the effective positions, including bookings since the last snapshot.
  const held = new Set(
    rows
      .filter((row) => (nullableNumber(row.quantity) ?? 0) > 0)
      .map((row) => row.companyId),
  );
  const missingTargets =
    overview?.companies.filter(
      ({ company, target_weight }) =>
        held.has(company.id) && target_weight === null,
    ) ?? [];
  const targetWarning = missingTargets.length
    ? `${missingTargets.length} ${missingTargets.length === 1 ? "company needs" : "companies need"} a target`
    : null;
  const staleHolding =
    overview?.snapshot?.completeness === "COMPLETE" &&
    overview.holdings_freshness === "STALE";
  const unresolvedCount = overview?.valuation_gaps.length ?? 0;

  return (
    <section aria-labelledby="portfolio-overview" className="min-w-0 space-y-3">
      {overview && <ReviewLinks portfolio={portfolio} queue={queue} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <h2
            id="portfolio-overview"
            className="scroll-mt-20 text-xl font-semibold tracking-tight"
          >
            Portfolio at a glance
          </h2>
          {overview && (
            <Button
              type="button"
              variant="ghost"
              size={targetWarning ? "sm" : "icon"}
              aria-label="Valuation details"
              aria-description={targetWarning ?? undefined}
              aria-expanded={detailsOpen}
              aria-controls={detailsId}
              title="Valuation details"
              onClick={() => setDetailsOpen(!detailsOpen)}
              className={
                targetWarning
                  ? "min-h-10 text-warning"
                  : "size-10 rounded-full text-muted-foreground"
              }
            >
              <Info aria-hidden="true" />
              {targetWarning}
            </Button>
          )}
        </div>
        {overview && !overview.portfolio.is_demo && (
          <PortfolioMarketRefreshAction portfolioId={overview.portfolio.id} />
        )}
      </div>
      {overview && (
        <>
          <div
            id={detailsId}
            hidden={!detailsOpen}
            className="rounded-lg border bg-card"
          >
            <div className="border-b px-4 py-3">
              <h3 className="text-sm font-semibold">Valuation details</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {[
                  staleHolding && "Holdings need confirmation",
                  unresolvedCount > 0 &&
                    countNote(unresolvedCount, "missing valuation input"),
                  overview.snapshot?.completeness === "PARTIAL" &&
                    "Incomplete holdings",
                ]
                  .filter(Boolean)
                  .join(" · ") ||
                  "Pricing dates, cash balances and valuation sources"}
              </p>
            </div>
            <div className="space-y-3 p-3">
              <p className="text-sm text-muted-foreground">
                {(overview.applied_transaction_count ?? 0) > 0
                  ? "Current security positions"
                  : "Recorded security positions"}{" "}
                · {rows.length}
                {(overview.applied_transaction_count ?? 0) > 0 && (
                  <>
                    {" "}
                    · {countNote(
                      overview.applied_transaction_count,
                      "booking",
                    )}{" "}
                    since confirmation
                  </>
                )}
              </p>
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
                <Card className="shadow-none">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      Data timing and completeness
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <DataFreshnessIndicator
                      state={
                        overview.holdings_freshness ??
                        (overview.snapshot ? "UNKNOWN" : "NO_DATA")
                      }
                      observedAt={overview.snapshot?.effective_at}
                      source="Holdings snapshot"
                      timeLabel="Effective"
                      detail={
                        overview.holdings_age_days === undefined ||
                        overview.holdings_age_days === null
                          ? "Age unknown"
                          : `${overview.holdings_age_days} days old`
                      }
                    />
                    <DataFreshnessIndicator
                      state={
                        overview.market_data_through
                          ? "AVAILABLE"
                          : "UNAVAILABLE"
                      }
                      observedAt={overview.market_data_through}
                      source="Latest selected price"
                      timeLabel="Session date"
                      timeKind="market-date"
                    />
                    <DataFreshnessIndicator
                      state={
                        overview.fx_data_through ? "AVAILABLE" : "UNAVAILABLE"
                      }
                      observedAt={overview.fx_data_through}
                      source="Latest selected FX"
                      timeLabel="Effective"
                    />
                    <p className="text-xs text-muted-foreground">
                      Latest selected dates do not establish complete or current
                      coverage for every position.
                    </p>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/portfolio/operations#market-data-refresh">
                        Review prices and FX
                      </Link>
                    </Button>
                    <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
                      <StatusIndicator
                        status={overview.valuation_status}
                        tone={portfolioCoverageTone(overview.valuation_status)}
                      />
                      <span>{statusLabel(overview.valuation_mode)}</span>
                      {overview.snapshot && (
                        <span>
                          Snapshot recorded{" "}
                          {dateTime(overview.snapshot.recorded_at)}
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card className="shadow-none">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      Portfolio exceptions
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {!overview.snapshot && (
                      <p className="rounded-md border border-warning/35 bg-warning/10 p-3 text-warning">
                        No accepted holdings snapshot is available. Position
                        quantities, value and weights remain unavailable.
                      </p>
                    )}
                    {overview.snapshot &&
                      overview.snapshot.completeness !== "COMPLETE" && (
                        <p className="rounded-md border border-warning/35 bg-warning/10 p-3 text-warning">
                          This snapshot is incomplete; recorded positions may
                          not include all holdings.
                        </p>
                      )}
                    {staleHolding && (
                      <p className="rounded-md border border-warning/35 bg-warning/10 p-3 text-warning">
                        {overview.holdings_age_days === null ||
                        overview.holdings_age_days === undefined
                          ? "Holdings snapshot age is unknown."
                          : `Holdings snapshot is ${overview.holdings_age_days} days old.`}{" "}
                        Confirm the positions before reviewing allocation
                        decisions.
                      </p>
                    )}
                    {missingTargets.length > 0 && (
                      <div className="rounded-md border p-3">
                        <p className="font-medium">
                          Strategic targets need investor review
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          No target is inferred for{" "}
                          {missingTargets
                            .map((item) => item.company.name)
                            .join(", ")}
                          .
                        </p>
                      </div>
                    )}
                    {unresolvedCount > 0 && (
                      <div className="rounded-md border p-3">
                        <p className="font-medium">
                          {unresolvedCount} valuation input
                          {unresolvedCount === 1 ? "" : "s"} unresolved
                        </p>
                        <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                          {overview.valuation_gaps
                            .slice(0, 4)
                            .map((gap, index) => (
                              <li
                                key={`${gap.identity}-${gap.reason}-${index}`}
                                className="flex justify-between gap-2"
                              >
                                <span>{gap.identity}</span>
                                <span className="text-right">
                                  {statusLabel(gap.reason)}
                                </span>
                              </li>
                            ))}
                        </ul>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Market status in Operations is global, not specific to
                          a listing. Opening review does not start a refresh.
                        </p>
                        {overview.valuation_gaps.length > 4 && (
                          <details className="mt-2 text-xs text-muted-foreground">
                            <summary className="cursor-pointer font-medium">
                              Show remaining{" "}
                              {overview.valuation_gaps.length - 4} valuation
                              inputs
                            </summary>
                            <ul className="mt-1 space-y-1">
                              {overview.valuation_gaps
                                .slice(4)
                                .map((gap, index) => (
                                  <li
                                    key={`${gap.identity}-${gap.reason}-${index}`}
                                    className="flex justify-between gap-2"
                                  >
                                    <span>{gap.identity}</span>
                                    <span className="text-right">
                                      {statusLabel(gap.reason)}
                                    </span>
                                  </li>
                                ))}
                            </ul>
                          </details>
                        )}
                      </div>
                    )}
                    {overview.snapshot?.completeness === "COMPLETE" &&
                      !staleHolding &&
                      missingTargets.length === 0 &&
                      unresolvedCount === 0 && (
                        <p className="text-xs text-muted-foreground">
                          No portfolio-specific valuation or target exception
                          was returned.
                        </p>
                      )}
                    <p className="text-xs text-muted-foreground">
                      {overview.snapshot
                        ? `${
                            rows.filter(
                              (row) =>
                                row.priceFreshness !== "FRESH" ||
                                row.valuationStatus !== "VALUED",
                            ).length
                          } recorded listing marks need freshness or valuation review.`
                        : "Listing marks cannot be assessed without a holdings snapshot."}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {(overview.snapshot?.cash_positions ?? []).map((cash) => {
                  const valuation = overview.cash_valuations.find(
                    (item) => item.currency === cash.currency,
                  );
                  return (
                    <MetricCard
                      key={cash.currency}
                      label={`${cash.currency} cash`}
                      value={currency(cash.balance, cash.currency)}
                      detail={
                        <div className="space-y-1">
                          <ValuationFxEvidence
                            sourceCurrency={cash.currency}
                            targetCurrency={overview.valuation_currency}
                            rate={valuation?.fx_rate ?? null}
                            effectiveAt={valuation?.fx_effective_at ?? null}
                          />
                          {valuation?.valuation_status === "FX_UNAVAILABLE" && (
                            <Link
                              href="/portfolio/operations#market-data-refresh"
                              aria-label={`Review global price and FX status, from ${cash.currency} cash`}
                              className="block w-fit text-primary underline underline-offset-2"
                            >
                              Review global price and FX status
                            </Link>
                          )}
                          {valuation?.valuation_status ===
                            "BALANCE_UNAVAILABLE" && (
                            <a
                              href={
                                overview.holdings_authority?.source ===
                                "ACCEPTED_LEDGER"
                                  ? "/portfolio/ledger"
                                  : "#holdings-confirmation"
                              }
                              aria-label={`Review ${overview.holdings_authority?.source === "ACCEPTED_LEDGER" ? "ledger" : "holdings"} for ${cash.currency} cash`}
                              className="block w-fit text-primary underline underline-offset-2"
                            >
                              {overview.holdings_authority?.source ===
                              "ACCEPTED_LEDGER"
                                ? "Review ledger"
                                : "Review holdings"}
                            </a>
                          )}
                        </div>
                      }
                      note={
                        valuation?.valuation_status === "VALUED"
                          ? `${currency(valuation.base_market_value, overview.valuation_currency)} at portfolio valuation · weight ${percent(valuation.portfolio_weight ?? null)}`
                          : `Base-currency value ${statusLabel(valuation?.valuation_status ?? "UNAVAILABLE").toLowerCase()}`
                      }
                    />
                  );
                })}
              </div>

              <details className="rounded-xl border bg-card p-4">
                <summary className="cursor-pointer text-sm font-semibold">
                  Valuation and holdings audit details
                </summary>
                <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 xl:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Valuation basis</dt>
                    <dd className="mt-1 font-medium">
                      {statusLabel(overview.valuation_mode)} · as of{" "}
                      {dateTime(overview.valuation_as_of)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Holdings snapshot</dt>
                    <dd className="mt-1 break-all font-mono">
                      {overview.snapshot?.id ?? "No accepted snapshot"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Snapshot actor / source
                    </dt>
                    <dd className="mt-1">
                      {overview.snapshot
                        ? `${statusLabel(overview.snapshot.actor)} · ${overview.snapshot.source ?? "Source not recorded"}`
                        : "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Snapshot reason</dt>
                    <dd className="mt-1">
                      {overview.snapshot?.reason ??
                        "No snapshot rationale recorded"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Snapshot effective / recorded
                    </dt>
                    <dd className="mt-1">
                      {overview.snapshot
                        ? `${dateTime(overview.snapshot.effective_at)} / ${dateTime(overview.snapshot.recorded_at)}`
                        : "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Accepted target revision
                    </dt>
                    <dd className="mt-1 break-all font-mono">
                      {overview.target_revision?.id ??
                        "No accepted target revision"}
                      {overview.target_revision && (
                        <span className="mt-1 block font-sans text-muted-foreground">
                          recorded{" "}
                          {dateTime(overview.target_revision.recorded_at)}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Latest selected price session / FX effective time
                    </dt>
                    <dd className="mt-1">
                      {overview.market_data_through
                        ? marketDate(overview.market_data_through)
                        : "Unavailable"}{" "}
                      / {dateTime(overview.fx_data_through)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Quote provider provenance
                    </dt>
                    <dd className="mt-1 text-muted-foreground">
                      Open a holding’s details to see its price source and
                      market session.
                    </dd>
                  </div>
                </dl>
              </details>
            </div>
          </div>
        </>
      )}
      {overview ? (
        <PortfolioSnapshotCard overview={overview}>
          <ReviewCountLink
            portfolio={portfolio}
            count={queue.data?.items.length ?? 0}
          />
        </PortfolioSnapshotCard>
      ) : (
        <PortfolioSnapshotCard
          summary={summary}
          allocationHref="/portfolio/visitor?tab=allocation"
        />
      )}
      {overview && !overview.portfolio.is_demo && (
        <ExecutionPriorities portfolioId={overview.portfolio.id} />
      )}
    </section>
  );
}
