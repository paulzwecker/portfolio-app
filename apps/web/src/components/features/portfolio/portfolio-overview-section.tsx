import Link from "next/link";
import { DataFreshnessIndicator } from "@/components/app/data-freshness-indicator";
import { MetricCard } from "@/components/app/metric-card";
import { PageSection } from "@/components/app/page-section";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { allocationItems } from "./portfolio-allocation-data";
import { ValuationFxEvidence } from "@/components/features/portfolio/valuation-fx-evidence";
import type { Overview } from "@/lib/domain-contracts";
import { dateTime, marketDate, statusLabel } from "@/lib/display";
import {
  countNote,
  currency,
  percent,
  portfolioCoverageTone,
  type PortfolioHoldingRow,
} from "@/components/features/portfolio/portfolio-data";

export function PortfolioSnapshotCard({
  overview,
  allocationHref = "#portfolio-allocation",
}: {
  overview: Overview;
  allocationHref?: string;
}) {
  const allocation = allocationItems(overview);
  const exposures = allocation.filter((item) => Number(item.weight) > 0);
  const top = exposures.slice(0, 3);
  const plotAvailable =
    overview.valuation_status === "VALUED" &&
    top.length > 0 &&
    overview.snapshot?.completeness === "COMPLETE" &&
    allocation.every(
      (item) => item.weight !== null && Number(item.weight) >= 0,
    ) &&
    Math.abs(
      exposures.reduce((sum, item) => sum + Number(item.weight), 0) - 1,
    ) < 0.001;
  const segments = [];
  let start = 0;
  for (const [index, item] of exposures.entries()) {
    const length = Number(item.weight) * 100;
    segments.push({
      ...item,
      start,
      length,
      color: `var(--chart-${(index % 5) + 1})`,
    });
    start += length;
  }
  const cashCount = overview.snapshot?.cash_positions.length ?? 0;
  const portfolioValue = currency(
    overview.base_market_value,
    overview.valuation_currency,
  );
  return (
    <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-2">
      <div className="flex min-w-0 flex-col justify-center gap-3 p-5 sm:p-6">
        <div
          className={
            plotAvailable
              ? "relative mx-auto aspect-[2/1] w-full max-w-80"
              : "py-4"
          }
        >
          {plotAvailable && (
            <svg
              viewBox="0 0 200 100"
              className="absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {segments.map((segment) => {
                const gap = Math.min(0.35, segment.length * 0.12);
                return (
                  <path
                    key={segment.key}
                    d="M 7 98 A 93 93 0 0 1 193 98"
                    pathLength="100"
                    fill="none"
                    stroke={segment.color}
                    strokeWidth="12"
                    strokeDasharray={`0 ${segment.start + gap / 2} ${segment.length - gap} 101`}
                  />
                );
              })}
            </svg>
          )}
          <div
            className={
              plotAvailable ? "absolute inset-x-[8%] bottom-0 text-center" : ""
            }
          >
            <p className="text-xs font-medium text-muted-foreground">
              Portfolio value · {overview.valuation_currency}
            </p>
            <p className="mt-1 break-words text-3xl font-semibold tracking-tight tabular-nums lg:text-4xl">
              {portfolioValue}
            </p>
          </div>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          {overview.valuation_status === "VALUED"
            ? `Valued ${dateTime(overview.valuation_as_of)}`
            : `Portfolio total ${statusLabel(overview.valuation_status).toLowerCase()}`}
        </p>
        <div className="flex flex-wrap justify-center gap-x-3 border-t pt-3 text-sm">
          <span>
            <strong className="font-semibold tabular-nums">
              {overview.snapshot?.positions.length ?? "—"}
            </strong>{" "}
            holdings
          </span>
          <span className="text-muted-foreground">
            {!overview.snapshot
              ? "No accepted holdings snapshot"
              : cashCount
                ? countNote(cashCount, "cash balance")
                : "No cash recorded"}
          </span>
        </div>
      </div>
      <div className="flex min-w-0 flex-col justify-center border-t bg-muted/25 p-5 sm:p-6 md:border-t-0 md:border-l">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">
            {plotAvailable ? "Largest exposures" : "Available exposures"}
          </h3>
          <a
            href={allocationHref}
            className="shrink-0 text-xs font-semibold text-primary hover:underline"
          >
            Full allocation →
          </a>
        </div>
        {!top.length ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Allocation weights are unavailable.
          </p>
        ) : (
          <ul className="mt-3 divide-y">
            {segments.slice(0, 3).map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-2 py-2 text-sm"
              >
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: item.color }}
                />
                <span className="min-w-0 flex-1 break-words">{item.name}</span>
                <strong className="font-medium tabular-nums">
                  {percent(item.weight)}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function PortfolioOverviewSection({
  overview,
  rows,
}: {
  overview: Overview;
  rows: PortfolioHoldingRow[];
}) {
  const missingTargets = overview.companies.filter(
    (company) =>
      company.company.lifecycle === "PORTFOLIO" &&
      company.target_weight === null,
  );
  const staleHolding = overview.holdings_freshness === "STALE";
  const unresolvedCount = overview.valuation_gaps.length;

  return (
    <PageSection
      id="portfolio-overview"
      title="Portfolio at a glance"
      contentClassName="space-y-3"
    >
      <PortfolioSnapshotCard overview={overview} />
      <details className="group rounded-lg border bg-card">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
          Valuation details
          <span className="mt-1 block font-normal text-muted-foreground">
            {[
              staleHolding && "Holdings need confirmation",
              unresolvedCount > 0 &&
                countNote(unresolvedCount, "missing valuation input"),
              overview.snapshot?.completeness === "PARTIAL" &&
                "Incomplete holdings",
              missingTargets.length > 0 &&
                `${missingTargets.length} ${missingTargets.length === 1 ? "company needs" : "companies need"} a target`,
            ]
              .filter(Boolean)
              .join(" · ") ||
              "Pricing dates, cash balances and valuation sources"}
          </span>
        </summary>
        <div className="space-y-3 border-t p-3">
          <p className="text-sm text-muted-foreground">
            Recorded security positions · {rows.length}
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
                    overview.market_data_through ? "AVAILABLE" : "UNAVAILABLE"
                  }
                  observedAt={overview.market_data_through}
                  source="Latest selected price"
                  timeLabel="Session date"
                  timeKind="market-date"
                />
                <DataFreshnessIndicator
                  state={overview.fx_data_through ? "AVAILABLE" : "UNAVAILABLE"}
                  observedAt={overview.fx_data_through}
                  source="Latest selected FX"
                  timeLabel="Effective"
                />
                <p className="text-xs text-muted-foreground">
                  Latest selected dates do not establish complete or current
                  coverage for every position.
                </p>
                <Button asChild variant="outline" size="sm">
                  <Link href="/operations#market-data-refresh">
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
                <CardTitle className="text-sm">Portfolio exceptions</CardTitle>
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
                      This snapshot is incomplete; recorded positions may not
                      include all holdings.
                    </p>
                  )}
                {staleHolding && (
                  <p className="rounded-md border border-warning/35 bg-warning/10 p-3 text-warning">
                    {overview.holdings_age_days === null ||
                    overview.holdings_age_days === undefined
                      ? "Holdings snapshot age is unknown."
                      : `Holdings snapshot is ${overview.holdings_age_days} days old.`}{" "}
                    Confirm the positions before reviewing allocation decisions.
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
                      {overview.valuation_gaps.slice(0, 4).map((gap, index) => (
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
                      Market status in Operations is global, not specific to a
                      listing. Opening review does not start a refresh.
                    </p>
                    {overview.valuation_gaps.length > 4 && (
                      <details className="mt-2 text-xs text-muted-foreground">
                        <summary className="cursor-pointer font-medium">
                          Show remaining {overview.valuation_gaps.length - 4}{" "}
                          valuation inputs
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
                      No portfolio-specific valuation or target exception was
                      returned.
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
                          href="/operations#market-data-refresh"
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
                      recorded {dateTime(overview.target_revision.recorded_at)}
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
                  Open a holding’s details to see its price source and market
                  session.
                </dd>
              </div>
            </dl>
          </details>
        </div>
      </details>
    </PageSection>
  );
}
