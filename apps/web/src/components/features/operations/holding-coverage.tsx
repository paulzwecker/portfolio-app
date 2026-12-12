"use client";
import { useState } from "react";
import { useResearch } from "@/hooks/use-research";
import { isOverview, isPortfolios } from "@/lib/domain-contracts";
import { portfolioHoldingRows } from "../portfolio/portfolio-data";
import { PortfolioMarketRefreshAction } from "../portfolio/portfolio-market-refresh-action";
import { PendingOrError } from "@/components/app/empty-state";
import { StatusIndicator } from "@/components/app/status-indicator";
import { marketDate, formatPercent } from "@/lib/display";
export function useHoldingCoverage() {
  const portfolios = useResearch("portfolios", isPortfolios);
  const [selected, setSelected] = useState("");
  const id =
    portfolios.data?.find((p) => p.id === selected)?.id ??
    portfolios.data?.[0]?.id;
  const overview = useResearch(
    `portfolios/${id}/overview`,
    isOverview,
    0,
    !!id,
  );
  const rows = overview.data ? portfolioHoldingRows(overview.data) : [];
  return {
    portfolios,
    overview,
    rows,
    id,
    setSelected,
    fresh: rows.filter((r) => r.priceFreshness === "FRESH").length,
  };
}
export function HoldingCoverage({
  coverage,
}: {
  coverage: ReturnType<typeof useHoldingCoverage>;
}) {
  const { portfolios, overview, rows, id, setSelected, fresh } = coverage;
  if (!portfolios.data)
    return <PendingOrError error={portfolios.error} retry={portfolios.retry} />;
  if (!id) return <p>No portfolio available.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <select
          aria-label="Portfolio"
          value={id}
          className="max-w-full rounded-lg border bg-card p-2 text-sm"
          onChange={(e) => setSelected(e.target.value)}
        >
          {portfolios.data.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <PortfolioMarketRefreshAction key={id} portfolioId={id} />
      </div>
      {!overview.data ? (
        <PendingOrError error={overview.error} retry={overview.retry} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            Holdings{" "}
            <StatusIndicator
              status={overview.data.holdings_freshness ?? "NO_DATA"}
            />{" "}
            · {fresh} / {rows.length} fresh prices
          </div>
          <div className="divide-y rounded-xl border bg-card">
            {rows.map((r) => (
              <div
                key={r.listingId}
                className="grid grid-cols-2 items-center gap-2 p-3 text-sm sm:grid-cols-5"
              >
                <strong>{r.ticker ?? r.securityName}</strong>
                <StatusIndicator status={r.priceFreshness} />
                <span>
                  Close · {r.priceDate ? marketDate(r.priceDate) : "—"}
                </span>
                <span>
                  FX ·{" "}
                  {r.fxEffectiveAt
                    ? marketDate(r.fxEffectiveAt)
                    : r.valuationSyncStatus === "NOT_REQUIRED"
                      ? "N/A"
                      : "—"}
                </span>
                <span>
                  Target ·{" "}
                  {r.targetWeight === null
                    ? "—"
                    : formatPercent(r.targetWeight)}
                </span>
              </div>
            ))}
            {!rows.length && (
              <p className="p-3 text-sm">No recorded holdings.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
