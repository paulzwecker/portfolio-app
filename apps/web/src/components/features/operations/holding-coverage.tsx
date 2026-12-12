"use client";
import { useState } from "react";
import { useResearch } from "@/hooks/use-research";
import Link from "next/link";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { CompanyRefreshAction } from "./company-refresh-action";
import { earningsReviewHref } from "../portfolio/portfolio-review-data";
import { dateTime } from "@/lib/display";
import {
  isOverview,
  isPortfolios,
  isOperationsCoverage,
  isModelInputEvidenceList,
  type RecurringOperationsStatus,
  type OperationsCoverage,
} from "@/lib/domain-contracts";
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
const fields = {
  financials: [
    "Financials",
    "Statement period",
    "Verify issuer reports and the provider mapping.",
  ],
  kpis: [
    "KPIs",
    "Reported period",
    "Check the KPI definition and latest issuer release.",
  ],
  guidance: [
    "Guidance",
    "Issued",
    "Check active guidance against the issuer outlook.",
  ],
  consensus: [
    "Consensus",
    "Snapshot",
    "Check provider coverage and estimate period.",
  ],
  research: ["Research", "Observed", "Review the latest published research."],
  models: [
    "Models",
    "Effective",
    "Compare accepted inputs with the latest release.",
  ],
} as const;
type Field = keyof typeof fields;
type Row = OperationsCoverage["rows"][number];
function points(row: Row, key: Field) {
  const value = row[key];
  return Array.isArray(value) ? value : value ? [value] : [];
}
export function HoldingCoverage({
  jobs,
  coverage,
}: {
  jobs: RecurringOperationsStatus["jobs"];
  coverage: ReturnType<typeof useHoldingCoverage>;
}) {
  const { portfolios, overview, rows, id, setSelected, fresh } = coverage;
  const details = useResearch(
    `portfolios/${id}/operations-coverage`,
    isOperationsCoverage,
    60000,
    !!id,
  );
  const data =
    details.data?.portfolio_id === id &&
    details.data?.snapshot_id === (overview.data?.snapshot?.id ?? null)
      ? details.data
      : undefined;
  const byListing = new Map(data?.rows.map((row) => [row.listing_id, row]));
  const [selection, select] = useState<{ listing: string; field: Field }>();
  const selected = selection && byListing.get(selection.listing);
  const field = selection?.field;
  const kind =
    field === "guidance"
      ? "MANAGEMENT_GUIDANCE"
      : field === "consensus"
        ? "ANALYST_CONSENSUS"
        : field === "kpis"
          ? "REPORTED_ACTUAL"
          : undefined;
  const evidence = useResearch(
    `companies/${selected?.company_id}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    Boolean(kind && selected?.company_id),
  );
  const latest = evidence.data
    ?.filter((e) => e.kind === kind)
    .sort((a, b) => b.as_of.localeCompare(a.as_of))[0];
  const job = jobs.find(
    (j) =>
      j.job_name ===
      (field === "financials" && selected?.sec_mapped
        ? "SEC_FUNDAMENTALS"
        : field === "consensus"
          ? "FMP_CONSENSUS"
          : null),
  );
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
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>
              Snapshot ·{" "}
              {overview.data.snapshot?.effective_at.slice(0, 10) ?? "—"}
            </span>
            <span>Activity export · {data?.export_through ?? "—"}</span>
            <span>● Recorded</span>
            <span className="text-amber-700 dark:text-amber-400">
              ! Missing
            </span>
            <span>— Standalone</span>
          </div>
          {!data && (
            <div className="text-sm">
              <button
                className="underline"
                onClick={() => {
                  details.retry();
                  overview.retry();
                }}
              >
                {details.error || details.data
                  ? "Coverage unavailable · Retry"
                  : "Loading coverage…"}
              </button>
            </div>
          )}
          <div className="divide-y rounded-xl border bg-card">
            {rows.map((r) => {
              const entry = byListing.get(r.listingId);
              const row = entry?.company_id === r.companyId ? entry : undefined;
              return (
                <div
                  key={r.listingId}
                  className="grid grid-cols-2 items-center gap-2 p-3 text-sm md:grid-cols-5"
                >
                  <div className="min-w-0 break-words">
                    <strong>{r.ticker ?? r.securityName}</strong>
                    <p className="text-xs text-muted-foreground">
                      {r.quantity ?? "—"} units
                    </p>
                  </div>
                  <StatusIndicator status={r.priceFreshness} />
                  <span>
                    <span className="block text-xs text-muted-foreground">
                      {r.priceProvider ?? "Valuation"}
                    </span>{" "}
                    Price · {r.priceDate ? marketDate(r.priceDate) : "—"}
                    <span className="block text-xs text-muted-foreground">
                      Close · {row?.daily_close?.as_of ?? "—"}{" "}
                      {row?.daily_close?.source !== r.priceProvider &&
                        row?.daily_close?.source}
                    </span>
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
                  <div className="col-span-full grid grid-cols-3 gap-1 sm:grid-cols-6">
                    {row
                      ? (Object.keys(fields) as Field[]).map((key) => {
                          const list = points(row, key);
                          const standalone = !row.company_id && !list.length;
                          const point = list[0];
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={standalone}
                              onClick={() =>
                                select({ listing: r.listingId, field: key })
                              }
                              aria-label={`${r.ticker ?? r.securityName} · ${fields[key][0]} · ${point?.as_of ?? (standalone ? "Standalone" : "Missing")}`}
                              className={`min-h-12 rounded-md py-1 text-xs tabular-nums hover:ring-1 hover:ring-current ${point ? "bg-primary/10 text-primary" : standalone ? "bg-muted text-muted-foreground" : "bg-amber-500/10 text-amber-700 dark:text-amber-400"}`}
                            >
                              <span className="block font-medium">
                                {fields[key][0]}
                              </span>
                              {point
                                ? `● ${point.as_of}${list.length > 1 ? " +" : ""}`
                                : standalone
                                  ? "—"
                                  : "! Missing"}
                            </button>
                          );
                        })
                      : data && (
                          <span className="col-span-full">
                            Coverage changed · Refresh
                          </span>
                        )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Last booking · {row?.last_booking ?? "—"}
                  </span>
                  {row?.company_id && (
                    <Link
                      className="text-xs font-medium text-primary underline"
                      href={earningsReviewHref(id, r.listingId)}
                    >
                      Review earnings →
                    </Link>
                  )}
                </div>
              );
            })}
            {!rows.length && (
              <p className="p-3 text-sm">No recorded holdings.</p>
            )}
          </div>
          {selected && field && (
            <DetailDrawer
              open
              onOpenChange={(open) => {
                if (!open) select(undefined);
              }}
              title={fields[field][0]}
              description={
                rows.find((r) => r.listingId === selected.listing_id)
                  ?.companyName
              }
            >
              <div className="space-y-4 break-words text-sm">
                {!points(selected, field).length && (
                  <strong>No qualifying record</strong>
                )}
                {points(selected, field).map((p, i) => (
                  <div key={i}>
                    <strong>{p.source}</strong>
                    <p>
                      {fields[field][1]} · {p.as_of}
                    </p>
                    <p>Recorded · {dateTime(p.recorded_at)}</p>
                  </div>
                ))}
                {latest && (
                  <div className="rounded-lg border p-3">
                    <strong>Separate company model evidence</strong>
                    <p>
                      {latest.metric} · {latest.fiscal_period}
                    </p>
                    <a
                      className="text-primary underline"
                      href={latest.source_url}
                    >
                      {latest.publisher} · {latest.as_of}
                    </a>
                  </div>
                )}
                {field === "models" &&
                  selected.financials &&
                  selected.models.some(
                    (m) =>
                      m.recorded_at.slice(0, 10) < selected.financials!.as_of,
                  ) && (
                    <p className="text-amber-700 dark:text-amber-400">
                      Review required · A model predates the reported period
                      end.
                    </p>
                  )}
                {field === "financials" && !selected.sec_mapped && (
                  <p>No SEC mapping · Check issuer filings</p>
                )}
                {job ? (
                  <div className="rounded-lg bg-muted p-3">
                    <strong>
                      {job.job_name} · {job.status}
                    </strong>
                    <p>
                      Last full or partial success ·{" "}
                      {dateTime(job.last_successful_at)}
                    </p>
                    <p>Next attempt · {dateTime(job.next_attempt_at)}</p>
                    <p>{job.failure_message ?? job.failure_code}</p>
                  </div>
                ) : (
                  <p>No verified schedule</p>
                )}
                <p>{fields[field][2]}</p>
                {selected.company_id && (
                  <Link
                    className="block text-primary underline"
                    href={`/company/${selected.company_id}`}
                  >
                    Open company →
                  </Link>
                )}
                <Link
                  className="block text-primary underline"
                  href={earningsReviewHref(id, selected.listing_id)}
                >
                  Review earnings →
                </Link>
                {field === "financials" &&
                  selected.company_id &&
                  selected.sec_mapped && (
                    <CompanyRefreshAction
                      companyId={selected.company_id}
                      secOnly
                    />
                  )}
              </div>
            </DetailDrawer>
          )}
        </>
      )}
    </section>
  );
}
