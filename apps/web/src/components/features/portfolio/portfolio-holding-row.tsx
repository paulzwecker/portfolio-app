import { ChevronDown } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Overview } from "@/lib/domain-contracts";
import { dateTime, marketDate, quantity, statusLabel } from "@/lib/display";
import { formatGap, type AllocationReviewRow } from "./allocation-review";
import { companyResearchHref } from "../company/company-navigation";
import {
  currency,
  holdingName,
  percent,
  type PortfolioHoldingRow,
} from "./portfolio-data";
import { ValuationFxEvidence } from "./valuation-fx-evidence";

const baseGrid =
  "grid min-w-0 grid-cols-[minmax(0,1fr)_auto_0.875rem] items-center gap-2 px-3 @min-[30rem]/holdings:gap-3 @min-[30rem]/holdings:px-4";
const wideCell = "hidden @min-[42rem]/holdings:block";
const gridLayout = (withReturns: boolean) =>
  `${baseGrid} ${
    withReturns
      ? "@min-[42rem]/holdings:grid-cols-[minmax(0,1.65fr)_minmax(0,.85fr)_minmax(0,1fr)_minmax(0,.6fr)_minmax(0,1.05fr)_0.875rem]"
      : "@min-[42rem]/holdings:grid-cols-[minmax(0,2fr)_minmax(0,.85fr)_minmax(0,1fr)_minmax(0,.6fr)_0.875rem]"
  }`;

export function HoldingsColumns({
  withReturns,
  baseCurrency,
}: {
  withReturns: boolean;
  baseCurrency: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`${gridLayout(withReturns)} border-y bg-muted/45 py-2 text-right text-xs font-medium text-muted-foreground`}
    >
      <span className="text-left">Holding</span>
      <span className={wideCell}>Last price</span>
      <span>Value · {baseCurrency}</span>
      <span className={wideCell}>Weight</span>
      {withReturns && <span className={wideCell}>Reviewed return</span>}
    </div>
  );
}

function PositionReviewLink({
  row,
  ledgerOwned,
  listing,
}: {
  row: PortfolioHoldingRow;
  ledgerOwned: boolean;
  listing: string;
}) {
  let href: string;
  let label: string;
  let accessibleName: string;
  if (row.valuationStatus === "PRICE_UNAVAILABLE" && row.companyId) {
    href = companyResearchHref(row.companyId, {
      listingId: row.listingId,
      fromPortfolio: true,
      view: "history",
    });
    label = "Review company prices";
    accessibleName = `${label}, from ${listing}`;
  } else if (
    row.valuationStatus === "FX_UNAVAILABLE" ||
    row.valuationStatus === "PRICE_UNAVAILABLE"
  ) {
    href = "/operations#market-data-refresh";
    label = "Review global price and FX status";
    accessibleName = `${label}, from ${listing}`;
  } else if (row.valuationStatus === "QUANTITY_UNAVAILABLE") {
    href = ledgerOwned ? "/portfolio/ledger" : "#holdings-confirmation";
    label = ledgerOwned ? "Review ledger" : "Review holdings";
    accessibleName = `${label} for ${listing}`;
  } else {
    return null;
  }
  return (
    <a
      href={href}
      aria-label={accessibleName}
      className="inline-block font-medium text-primary underline underline-offset-2"
    >
      {label}
    </a>
  );
}

function EvidenceGroup({
  title,
  rows,
}: {
  title: string;
  rows: [string, ReactNode][];
}) {
  return (
    <div className="min-w-0">
      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
      <dl className="space-y-1.5 text-xs">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-3"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-right font-medium tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function HoldingRow({
  row,
  overview,
  companyGap,
  withReturns,
}: {
  row: PortfolioHoldingRow;
  overview: Overview;
  companyGap?: AllocationReviewRow;
  withReturns: boolean;
}) {
  const baseCurrency = overview.valuation_currency;
  const company = holdingName(row);
  const listing = [row.ticker, row.venue].filter(Boolean).join(" ") || company;
  const listingLabel = [row.ticker, row.venue, row.listingCurrency]
    .filter(Boolean)
    .join(" · ");
  const reviewed = row.reviewedReturn;
  const reviewedAmount = reviewed ? Number(reviewed.cumulative_return) : null;
  const returnText = reviewed
    ? `${Number(reviewed.cumulative_return) > 0 ? "+" : ""}${percent(reviewed.cumulative_return)}`
    : "—";
  const returnColor =
    reviewedAmount === null || reviewedAmount === 0
      ? "text-muted-foreground"
      : reviewedAmount > 0
        ? "text-positive"
        : "text-negative";
  const value = currency(row.baseMarketValue, baseCurrency);
  const weight = percent(row.portfolioWeight);
  const symbol = row.ticker || company;
  const mark =
    symbol.length <= 5
      ? symbol.toUpperCase()
      : symbol.slice(0, 2).toUpperCase();
  const paletteIndex =
    Array.from(symbol).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) %
    5;
  const ink = `var(--chart-${paletteIndex + 1})`;
  const fieldsId = `holding-values-${row.listingId}`;
  const quoteRows: [string, ReactNode][] = [
    ["Last price", currency(row.latestPrice, row.priceCurrency)],
    ["Price date", row.priceDate ? marketDate(row.priceDate) : "Unavailable"],
    [
      "Quote observed",
      row.priceObservedAt ? dateTime(row.priceObservedAt) : "Time unavailable",
    ],
    ["Price status", statusLabel(row.priceFreshness)],
  ];
  if (row.priceProvider) quoteRows.push(["Price source", row.priceProvider]);
  if (row.valuationPriceBasis === "UNADJUSTED_NATIVE_CLOSE")
    quoteRows.push(["Price basis", "Unadjusted native close"]);
  const holdingRows: [string, ReactNode][] = [
    ["Shares", quantity(row.quantity)],
    ["Market value", value],
    ["Listing weight", weight],
  ];
  if (row.companyId) {
    holdingRows.push(
      ["Company weight", percent(companyGap?.actual ?? null)],
      [
        "Company target",
        companyGap?.target != null
          ? percent(companyGap.target)
          : "No accepted target",
      ],
      ["Gap to company target", formatGap(companyGap?.gap ?? null)],
    );
  }
  return (
    <li className="border-b last:border-0">
      <details className="group">
        <summary
          aria-label={`Position details for ${listing}`}
          aria-describedby={fieldsId}
          className={`${gridLayout(withReturns)} min-h-14 cursor-pointer list-none py-2 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring group-open:bg-muted/45 [&::-webkit-details-marker]:hidden`}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              style={{
                color: ink,
                backgroundColor: `color-mix(in srgb, ${ink} 12%, var(--card))`,
              }}
              className={`grid size-8 shrink-0 place-items-center rounded-full font-bold tracking-tight ${mark.length > 3 ? "text-[.56rem]" : "text-[.68rem]"}`}
            >
              {mark}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">
                {company}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {listingLabel || "Listing unavailable"}
              </span>
              {reviewed && (
                <span
                  className={`mt-0.5 block text-xs tabular-nums @min-[42rem]/holdings:hidden ${returnColor}`}
                >
                  Reviewed {returnText} · {marketDate(reviewed.through)}
                </span>
              )}
              {row.priceFreshness === "STALE" && (
                <span className="block text-xs text-warning">
                  Price needs updating
                </span>
              )}
              {row.priceProvider === "EODHD_DEMO" && (
                <span className="block text-xs text-warning">
                  Indicative test-drive data
                </span>
              )}
            </span>
          </span>
          <span className={`${wideCell} text-right text-sm tabular-nums`}>
            {currency(row.latestPrice, row.priceCurrency)}
          </span>
          <span className="text-right text-sm font-semibold tabular-nums">
            {value}
            <span className="block text-xs font-normal text-muted-foreground @min-[42rem]/holdings:hidden">
              {row.portfolioWeight === null
                ? "Weight unavailable"
                : `${weight} weight`}
            </span>
            {row.valuationStatus !== "VALUED" && (
              <span className="block max-w-32 text-xs font-medium text-warning">
                {statusLabel(row.valuationStatus).toLowerCase()}
              </span>
            )}
          </span>
          <span className={`${wideCell} text-right text-sm tabular-nums`}>
            {weight}
          </span>
          {withReturns && (
            <span
              className={`${wideCell} text-right text-sm font-semibold tabular-nums ${returnColor}`}
            >
              {returnText}
              {reviewed && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {marketDate(reviewed.through)}
                </span>
              )}
            </span>
          )}
          <ChevronDown
            className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
          <span id={fieldsId} className="sr-only">
            {company}. Last price {currency(row.latestPrice, row.priceCurrency)}
            . Position value {value}. Weight {weight}.
            {reviewed &&
              ` Reviewed return ${returnText} through ${marketDate(reviewed.through)}.`}
            {row.priceFreshness === "STALE" && " Price needs updating."}
            {row.priceProvider === "EODHD_DEMO" &&
              " Indicative test-drive data."}
            {row.valuationStatus !== "VALUED" &&
              ` ${statusLabel(row.valuationStatus)}.`}
          </span>
        </summary>
        <div className="space-y-4 border-t bg-muted/20 px-3 py-4 @min-[30rem]/holdings:px-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="min-w-0 break-words font-semibold">
              {row.securityName}
            </h3>
            {row.companyId && (
              <Link
                href={companyResearchHref(row.companyId, {
                  listingId: row.listingId,
                  fromPortfolio: true,
                })}
                className="text-sm font-semibold text-primary hover:underline"
              >
                View {row.companyName}
              </Link>
            )}
          </div>
          <div className="grid gap-5 @min-[36rem]/holdings:grid-cols-2">
            <EvidenceGroup title="Position" rows={holdingRows} />
            <EvidenceGroup title="Market price" rows={quoteRows} />
            <div className="min-w-0">
              <h4 className="mb-2 text-sm font-semibold">
                Currency conversion
              </h4>
              <div className="text-xs leading-5 text-muted-foreground">
                <ValuationFxEvidence
                  sourceCurrency={row.listingCurrency}
                  targetCurrency={baseCurrency}
                  rate={row.fxRate}
                  effectiveAt={row.fxEffectiveAt}
                  syncStatus={row.valuationSyncStatus}
                />
              </div>
            </div>
            {reviewed && (
              <EvidenceGroup
                title="Reviewed holding return"
                rows={[
                  ["Through", marketDate(reviewed.through)],
                  ["Holding return", returnText],
                  ["Shares at close", quantity(reviewed.shares)],
                  [
                    "Purchases",
                    currency(reviewed.purchases, reviewed.currency),
                  ],
                  [
                    "Sale proceeds",
                    currency(reviewed.sales, reviewed.currency),
                  ],
                  [
                    "Cash dividends",
                    currency(reviewed.dividends, reviewed.currency),
                  ],
                  [
                    "Closing value",
                    currency(reviewed.market_value, reviewed.currency),
                  ],
                  [
                    "Total gain / loss",
                    currency(reviewed.gain, reviewed.currency),
                  ],
                  [
                    "Annualized money-weighted return",
                    percent(reviewed.annualized_money_weighted_return),
                  ],
                ]}
              />
            )}
          </div>
          {row.companyId && (
            <Link
              href={`/portfolio/${overview.portfolio.id}/decisions?company=${encodeURIComponent(row.companyId)}`}
              className="inline-block text-sm font-semibold text-primary hover:underline"
            >
              Review allocation and model evidence
            </Link>
          )}
          <PositionReviewLink
            row={row}
            listing={listing}
            ledgerOwned={
              overview.holdings_authority?.source === "ACCEPTED_LEDGER"
            }
          />
          <p className="break-all border-t pt-2 text-xs text-muted-foreground">
            Listing {row.listingId}
          </p>
        </div>
      </details>
    </li>
  );
}
