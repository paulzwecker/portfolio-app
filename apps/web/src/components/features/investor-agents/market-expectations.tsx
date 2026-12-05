"use client";

import { AnalystPanel } from "./analyst-panel";
import { isMarketHistory, type MarketAnalysis } from "@/lib/investor-agents";
import {
  dateOnly,
  formatCurrency,
  formatPercent,
  marketDate,
} from "@/lib/display";
import { sourceLink } from "@/lib/model-narrative";
import {
  evidenceAmount,
  textLink,
} from "@/components/features/company/earnings-expectations/capture-form";

const kinds = {
  REPORTED_ACTUAL: "Reported actual",
  ANALYST_ESTIMATE: "Analyst estimate",
  ANALYST_CONSENSUS: "Analyst consensus",
  MANAGEMENT_GUIDANCE: "Management guidance",
};
const percent = (v: string | null | undefined) =>
  formatPercent(v ?? null, 2, "Unavailable");

function DriverChart({
  result,
  previous,
}: {
  result: MarketAnalysis;
  previous: MarketAnalysis | null;
}) {
  const values = result.drivers.flatMap((d) => [
    Number(d.accepted),
    ...(d.required == null ? [] : [Number(d.required)]),
  ]);
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values);
  const x = (n: number) =>
    high === low ? 50 : 2 + (96 * (n - low)) / (high - low);
  return (
    <figure
      aria-label="Accepted and price-implied assumptions"
      className="space-y-3 rounded-lg border p-3 sm:p-4"
    >
      <figcaption className="text-sm font-semibold">
        What the price requires
      </figcaption>
      <p className="text-xs text-muted-foreground">
        Each comparison changes one base-case driver and holds the other inputs
        fixed.
      </p>
      <ul className="divide-y">
        {result.drivers.map((row) => {
          const before = previous?.drivers.find(
            (d) => d.field === row.field && d.years === row.years,
          );
          return (
            <li className="space-y-2 py-3" key={row.field}>
              <h4 className="text-sm font-medium">{row.label}</h4>
              <div className="relative mx-1 h-4" aria-hidden="true">
                <span className="absolute inset-x-0 top-1/2 border-t" />
                {high !== low && (
                  <span
                    className="absolute inset-y-0 border-l border-dashed border-muted-foreground/60"
                    style={{ left: x(0) + "%" }}
                  />
                )}
                <span
                  className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-foreground bg-card"
                  style={{ left: x(Number(row.accepted)) + "%" }}
                />
                {row.required != null && (
                  <span
                    className="absolute top-1/2 size-2.5 -translate-1/2 rotate-45 bg-primary"
                    style={{ left: x(Number(row.required)) + "%" }}
                  />
                )}
              </div>
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs tabular-nums">
                <span>
                  <span
                    aria-hidden="true"
                    className="mr-1 inline-block size-2 rounded-full border border-foreground"
                  />
                  Accepted {percent(row.accepted)}
                </span>
                <strong>
                  <span
                    aria-hidden="true"
                    className="mr-1 inline-block size-2 rotate-45 bg-primary"
                  />
                  {row.required != null
                    ? "Implied " + percent(row.required)
                    : row.status === "NO_SOLUTION"
                      ? "No solution in range"
                      : "Unavailable"}
                </strong>
              </div>
              {row.reason && (
                <p className="text-xs text-muted-foreground">{row.reason}</p>
              )}
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">
                  Calculation details
                </summary>
                <p className="mt-1">
                  Tested range {percent(row.lower)} to {percent(row.upper)}.{" "}
                  {row.years > 1
                    ? "The same change is applied across " +
                      row.years +
                      " forecast years. Values shown are for Year 1."
                    : "Year 1 assumption."}
                </p>
                {before && (
                  <p>
                    Previously implied {percent(before.required)} · Accepted{" "}
                    {percent(before.accepted)}
                  </p>
                )}
              </details>
            </li>
          );
        })}
      </ul>
      <div
        aria-hidden="true"
        className="flex justify-between border-t pt-1 text-xs tabular-nums text-muted-foreground"
      >
        <span>{percent(String(low))}</span>
        <span>Year 1 rate</span>
        <span>{percent(String(high))}</span>
      </div>
    </figure>
  );
}

function Result({
  result,
  previous,
}: {
  result: MarketAnalysis;
  previous: MarketAnalysis | null;
}) {
  const quote = result.market_price,
    providerLink = sourceLink(quote?.source_ref);
  const basis =
    result.return_basis === "ENTERPRISE"
      ? "Enterprise return"
      : result.return_basis === "SHAREHOLDER"
        ? "Shareholder return"
        : "Return basis unavailable";
  return (
    <div className="space-y-4">
      <dl className="grid gap-3 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Listing price</dt>
          <dd className="font-semibold tabular-nums">
            {formatCurrency(
              quote?.quote ?? null,
              quote?.quote_currency ?? null,
              2,
              "Unavailable",
            )}
          </dd>
          {quote?.status === "AVAILABLE" &&
            quote.model_reference_price != null &&
            quote.model_currency &&
            quote.quote != null &&
            (Number(quote.model_reference_price) !== Number(quote.quote) ||
              quote.model_currency !== quote.quote_currency) && (
              <dd className="text-xs text-muted-foreground">
                Split-adjusted price used in model ·{" "}
                {formatCurrency(
                  quote.model_reference_price,
                  quote.model_currency,
                  2,
                )}
              </dd>
            )}
          {previous?.market_price?.quote != null &&
            previous.market_price.quote_currency === quote?.quote_currency && (
              <dd className="text-xs text-muted-foreground">
                Previously{" "}
                {formatCurrency(
                  previous.market_price.quote,
                  previous.market_price.quote_currency,
                  2,
                )}
              </dd>
            )}
          {quote?.effective_at && (
            <dd className="text-xs text-muted-foreground">
              {marketDate(quote.effective_at)} · {quote.provider}
              {providerLink && (
                <>
                  {" "}
                  ·{" "}
                  <a
                    className={textLink}
                    href={providerLink}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Source
                  </a>
                </>
              )}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Required return</dt>
          <dd className="font-semibold tabular-nums">
            {percent(result.required_return)}
          </dd>
          <dd className="text-xs text-muted-foreground">{basis}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">
            Accepted model return at this price
          </dt>
          <dd className="font-semibold tabular-nums">
            {percent(result.accepted_return)}
          </dd>
        </div>
      </dl>
      {(result.reason || result.status !== "AVAILABLE") && (
        <p className="text-sm text-warning">
          {result.status === "UNAVAILABLE"
            ? "Analysis unavailable. "
            : result.status === "PARTIAL"
              ? "Partial result. "
              : ""}
          {result.reason}
        </p>
      )}
      {result.drivers.length > 0 && (
        <DriverChart result={result} previous={previous} />
      )}
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          Evidence for this model ({result.evidence.length})
        </summary>
        {result.evidence.length === 0 ? (
          <p className="mt-2 text-muted-foreground">
            No sourced observations were available for this model.
          </p>
        ) : (
          <ul className="mt-2 max-h-96 divide-y overflow-y-auto">
            {result.evidence.map((row) => (
              <li key={row.id} className="space-y-1 py-2">
                <p className="font-semibold">
                  {row.metric.replaceAll("_", " ")} ·{" "}
                  {evidenceAmount(row.value, row.unit)}
                </p>
                <p className="text-xs">
                  {kinds[row.kind]} · {row.fiscal_period} · {row.basis}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.comparison}
                  {row.difference_from_required != null && (
                    <>
                      {" "}
                      Source minus required ·{" "}
                      {formatPercent(row.difference_from_required, 2).replace(
                        "%",
                        "",
                      )}{" "}
                      percentage points.
                    </>
                  )}
                </p>
                <p className="break-words text-xs text-muted-foreground">
                  <a
                    className={textLink}
                    href={row.source_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {row.publisher}
                  </a>{" "}
                  · As of {dateOnly(row.as_of)} · {row.locator}
                </p>
                <p className="text-xs text-muted-foreground">
                  Period ending {dateOnly(row.period_end)} · Retrieved{" "}
                  {dateOnly(row.retrieved_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}

export function MarketExpectations({
  modelId,
  companyId,
  revisionId,
  listingId,
  detailsHref,
}: {
  modelId: string;
  companyId: string;
  revisionId: string;
  listingId: string;
  detailsHref?: string;
}) {
  return (
    <AnalystPanel
      title="What’s priced in?"
      question="Which growth or margin would earn the required return at this price?"
      action="Analyze current price"
      path={"financial-models/" + modelId + "/agents/market-expectations"}
      validate={isMarketHistory}
      detailsLink={
        detailsHref
          ? { href: detailsHref, label: "View price analysis" }
          : undefined
      }
      matchesResult={
        detailsHref
          ? (result) =>
              result.company_id === companyId && result.listing_id === listingId
          : undefined
      }
    >
      {(run, prior) =>
        run.result.company_id !== companyId ||
        run.result.listing_id !== listingId ? (
          <p role="status">
            This saved analysis belongs to a different listing.
          </p>
        ) : (
          <>
            {run.result.revision_id !== revisionId && (
              <p role="status" className="rounded-md bg-muted p-3 text-sm">
                This analysis used an earlier model revision. Run it again for
                the current assumptions.
              </p>
            )}
            <Result
              result={run.result}
              previous={
                prior?.result.listing_id === listingId &&
                prior.result.revision_id === run.result.revision_id &&
                prior.result.model_type === run.result.model_type &&
                prior.result.methodology === run.result.methodology &&
                prior.result.return_basis === run.result.return_basis &&
                prior.result.required_return === run.result.required_return
                  ? prior.result
                  : null
              }
            />
          </>
        )
      }
    </AnalystPanel>
  );
}
