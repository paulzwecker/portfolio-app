import { ChevronDown } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Overview } from "@/lib/domain-contracts";
import { MaskedValue } from "@/components/app/masked-value";
import { visitorCompanyPath } from "./visitor/links";
import { dateTime, marketDate, quantity, statusLabel } from "@/lib/display";
import { formatGap } from "./allocation-review";
import { companyResearchHref } from "../company/company-navigation";
import {
  currency,
  holdingName,
  percent,
  type PortfolioHoldingRow,
} from "./portfolio-data";
import { ValuationFxEvidence } from "./valuation-fx-evidence";

import {
  holdingCell,
  type HoldingColumn,
  type HoldingEntry,
} from "./holdings-columns";
import { cn } from "@/lib/utils";
import { usePortfolioSession } from "./portfolio-session";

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
    href = "/portfolio/operations#market-data-refresh";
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
  entry,
  overview,
  columns,
  compact,
  onChooseModel,
}: {
  entry: HoldingEntry;
  overview?: Overview;
  columns: HoldingColumn[];
  compact: boolean;
  onChooseModel: (id: string) => void;
}) {
  const { row, gap: companyGap, model, models } = entry;
  const [open, setOpen] = usePortfolioSession(
    `portfolio:holding-row:${overview?.portfolio.id ?? "publication"}:${row.listingId}`,
    false,
  );
  const baseCurrency = overview?.valuation_currency;
  const company = holdingName(row);
  const listing = [row.ticker, row.venue].filter(Boolean).join(" ") || company;
  const listingLabel = [row.ticker, row.venue, row.listingCurrency]
    .filter(Boolean)
    .join(" · ");
  const reviewed = row.reviewedReturn;
  const returnText = reviewed
    ? `${Number(reviewed.cumulative_return) > 0 ? "+" : ""}${percent(reviewed.cumulative_return)}`
    : "—";
  const value = overview ? (
    currency(row.baseMarketValue, overview.valuation_currency)
  ) : (
    <MaskedValue />
  );
  const companyUrl = row.companyId
    ? overview
      ? companyResearchHref(row.companyId, {
          listingId: row.listingId,
          fromPortfolio: true,
        })
      : visitorCompanyPath(row.companyId, row.listingId, "overview")
    : undefined;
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
  const detailsId = `holding-details-${row.listingId}`;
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
    [
      "Shares",
      overview ? (
        quantity(row.quantity)
      ) : (
        <MaskedValue label="Private share count" />
      ),
    ],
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
    <>
      <tr className={cn("border-b hover:bg-muted/20", open && "bg-muted/25")}>
        <th
          scope="row"
          className="sticky left-0 z-[1] w-[10.25rem] min-w-[10.25rem] border-b bg-card p-0 text-left @min-[42rem]/portfolio-table:w-[15rem]"
        >
          <div className="flex items-center">
            <button
              type="button"
              aria-label={`Position details for ${listing}`}
              aria-expanded={open}
              aria-controls={detailsId}
              onClick={() => setOpen(!open)}
              className="flex min-h-14 min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring @min-[42rem]/portfolio-table:px-3"
            >
              <ChevronDown
                className={cn(
                  "size-3.5 shrink-0 text-muted-foreground transition-transform",
                  open && "rotate-180",
                )}
                aria-hidden="true"
              />
              <span
                aria-hidden="true"
                style={{
                  color: ink,
                  backgroundColor: `color-mix(in srgb, ${ink} 12%, var(--card))`,
                }}
                className={`hidden size-8 shrink-0 place-items-center rounded-full font-bold tracking-tight @min-[42rem]/portfolio-table:grid ${mark.length > 3 ? "text-[.56rem]" : "text-[.68rem]"}`}
              >
                {mark}
              </span>
              <span className="min-w-0">
                <span
                  className="block truncate text-sm font-semibold"
                  title={company}
                >
                  {company}
                </span>
                <span className="block truncate text-xs font-normal text-muted-foreground">
                  {listingLabel || "Listing unavailable"}
                </span>
                {row.priceFreshness === "STALE" && (
                  <span className="block text-xs font-normal text-warning">
                    Price needs updating
                  </span>
                )}
                {row.priceProvider === "EODHD_DEMO" && (
                  <span className="block text-xs font-normal text-warning">
                    Indicative test-drive data
                  </span>
                )}
              </span>
            </button>
            {companyUrl && (
              <Link
                href={companyUrl}
                prefetch={false}
                aria-label={company}
                className="shrink-0 p-1 text-primary hover:underline"
              >
                ↗
              </Link>
            )}
            {compact && (
              <span className="min-w-0 max-w-[46%] py-2 pr-2.5 text-right tabular-nums @min-[36rem]/portfolio-table:hidden">
                <span
                  className="block text-sm font-semibold [overflow-wrap:anywhere]"
                  data-testid="holding-summary-value"
                >
                  <span className="sr-only">Market value </span>
                  {value}
                </span>
                <span className="block text-xs font-normal text-muted-foreground">
                  <span className="sr-only">Portfolio weight </span>
                  {weight}
                </span>
              </span>
            )}
          </div>
        </th>
        {columns.slice(1).map((column) => {
          const masked = !overview && ["value", "quantity"].includes(column.id);
          const raw = column.read(entry);
          const amount = raw === null ? 0 : Number(raw);
          return (
            <td
              key={column.id}
              className={cn(
                "relative border-b px-2.5 py-2 text-right text-sm whitespace-nowrap tabular-nums @min-[42rem]/portfolio-table:px-3",
                raw === null && "text-muted-foreground",
                ["value", "reviewed-return"].includes(column.id) &&
                  "font-semibold",
                column.signed && amount > 0 && "text-positive",
                column.signed && amount < 0 && "text-negative",
              )}
              title={
                masked
                  ? undefined
                  : raw === null
                    ? column.group === "model" && models.length > 1
                      ? "Multiple accepted models for this listing"
                      : "Unavailable"
                    : column.group === "model"
                      ? model?.name
                      : undefined
              }
            >
              {masked ? (
                <MaskedValue
                  label={
                    column.id === "quantity"
                      ? "Private share count"
                      : "Private market value"
                  }
                />
              ) : column.id === "model" &&
                row.companyId &&
                models.length > 0 ? (
                <>
                  {models.map((accepted) => (
                    <Link
                      key={accepted.id}
                      prefetch={false}
                      href={
                        companyResearchHref(row.companyId!, {
                          view: "valuation",
                          modelId: accepted.id,
                          listingId: row.listingId,
                          fromPortfolio: true,
                        }) + "#valuation-workspace"
                      }
                      className="block max-w-[15rem] truncate font-medium text-primary underline-offset-2 hover:underline"
                      title={accepted.name}
                    >
                      {accepted.name}
                    </Link>
                  ))}
                  {models.length > 1 && (
                    <select
                      aria-label={`Model for ${listing} metrics`}
                      value={model?.id ?? ""}
                      onChange={(event) => onChooseModel(event.target.value)}
                      className="mt-1 h-7 max-w-[15rem] rounded border border-input bg-background px-1.5 text-xs"
                    >
                      <option value="">Select model for metrics</option>
                      {models.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              ) : raw === null ? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">Unavailable</span>
                </>
              ) : (
                holdingCell(column, entry)
              )}
              {column.id === "value" && row.valuationStatus !== "VALUED" && (
                <span className="block text-xs font-medium whitespace-normal text-warning">
                  {statusLabel(row.valuationStatus).toLowerCase()}
                </span>
              )}
              {column.id === "reviewed-return" && reviewed && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {marketDate(reviewed.through)}
                </span>
              )}
            </td>
          );
        })}
      </tr>
      <tr id={detailsId} hidden={!open}>
        <td colSpan={columns.length} className="border-b bg-muted/20 p-0">
          <div className="sticky left-0 w-[100cqw] max-w-full space-y-4 px-3 py-4 @min-[30rem]/portfolio-table:px-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="min-w-0 break-words font-semibold">
                {row.securityName}
              </h3>
              {companyUrl && (
                <Link
                  prefetch={false}
                  href={companyUrl}
                  className="text-sm font-semibold text-primary hover:underline"
                >
                  View {row.companyName}
                </Link>
              )}
            </div>
            <div className="grid gap-5 @min-[36rem]/portfolio-table:grid-cols-2">
              <EvidenceGroup title="Position" rows={holdingRows} />
              <EvidenceGroup title="Market price" rows={quoteRows} />
              <div className="min-w-0">
                <h4 className="mb-2 text-sm font-semibold">
                  Currency conversion
                </h4>
                <div className="text-xs leading-5 text-muted-foreground">
                  {baseCurrency ? (
                    <ValuationFxEvidence
                      sourceCurrency={row.listingCurrency}
                      targetCurrency={baseCurrency}
                      rate={row.fxRate}
                      effectiveAt={row.fxEffectiveAt}
                      syncStatus={row.valuationSyncStatus}
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Unavailable
                    </span>
                  )}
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
            {overview && (
              <>
                {row.companyId && (
                  <Link
                    href={`/portfolio/${overview?.portfolio.id ?? "publication"}/decisions?company=${encodeURIComponent(row.companyId)}`}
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
              </>
            )}
          </div>
        </td>
      </tr>
    </>
  );
}
