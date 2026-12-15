"use client";

import { useState } from "react";
import Link from "next/link";
import { ModelValueSignals } from "./model-value-signals";
import { AllocationGapSummary, GapFilter } from "./allocation-gap-summary";
import {
  allocationKind,
  rankByGap,
  type AllocationFilter,
} from "./allocation-review";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { PageHeader } from "@/components/app/page-header";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isHoldingDecisions,
  type HoldingDecision,
} from "@/lib/portfolio-decisions";
import { formatCurrency, statusLabel, marketDate } from "@/lib/display";

const amount = (v: string | null, c: string | null) =>
  formatCurrency(v, c, 2, "Unavailable");
function weightsFor(row: HoldingDecision) {
  return { actual: row.actual_weight, target: row.target_weight, gap: row.gap };
}

function DecisionRow({ row }: { row: HoldingDecision }) {
  const [selection, setSelection] = useState("");
  const model = row.models.find((m) => m.id === selection) ?? row.models[0];
  const pos = row.positions[0];
  const reason = row.reasons[0];
  const quote = model
    ? row.positions.find(
        (position) => model.listing === `${position.venue}:${position.ticker}`,
      )
    : pos;
  const query = new URLSearchParams({ view: "valuation", from: "portfolio" });
  if (model) query.set("model", model.id);
  if (quote?.listing_id) query.set("listing", quote.listing_id);
  const href = `/portfolio/company/${encodeURIComponent(row.company_id)}?${query}#valuation-workspace`;
  function evidence(item: HoldingDecision["reasons"][number]) {
    return /^https?:\/\//i.test(item.evidence) ? (
      <a className="underline underline-offset-2" href={item.evidence}>
        {item.title}
      </a>
    ) : (
      <span>
        {item.title} · {item.evidence}
      </span>
    );
  }
  return (
    <article
      aria-label={row.name}
      className="grid min-w-0 gap-4 border-b px-4 py-5 text-sm last:border-0 sm:px-5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1.35fr)]"
    >
      <div>
        <h2 className="text-base font-semibold">
          <Link className="hover:text-primary hover:underline" href={href}>
            {row.name}
          </Link>
        </h2>
        <p className="text-muted-foreground">
          {model?.listing ?? row.positions.map((p) => p.ticker).join(", ")}
        </p>
        {row.models.length === 1 && (
          <p className="mt-1 text-xs text-muted-foreground">{model.name}</p>
        )}
        {row.models.length > 1 && (
          <select
            className="mt-2 max-w-full rounded border bg-background p-1"
            aria-label={`Valuation model for ${row.name}`}
            value={model?.id}
            onChange={(e) => setSelection(e.target.value)}
          >
            {row.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <AllocationGapSummary weights={weightsFor(row)} />
      <div className="min-w-0 break-words">
        <p className="mb-1 text-xs font-medium text-muted-foreground md:hidden">
          Review reason
        </p>
        {reason ? (
          <>
            {evidence(reason)}
            {reason.date && (
              <p className="text-xs text-muted-foreground">
                {marketDate(reason.date)}
              </p>
            )}
            {row.reasons.length > 1 && (
              <details className="mt-1">
                <summary>{row.reasons.length - 1} more to review</summary>
                {row.reasons.slice(1).map((r) => (
                  <p key={r.title + r.evidence}>
                    {evidence(r)}
                    {r.date && ` · ${marketDate(r.date)}`}
                  </p>
                ))}
              </details>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">No open review signal</span>
        )}
      </div>
      <div className="min-w-0 space-y-1 tabular-nums">
        <p>
          Price{" "}
          <strong>
            {model
              ? amount(model.price, model.currency)
              : amount(pos?.latest_price ?? null, pos?.price_currency ?? null)}
          </strong>
        </p>
        <p className="text-xs text-muted-foreground">
          {(model ? model.price_date : pos?.price_date)?.slice(0, 10) ??
            "Undated"}{" "}
          ·{" "}
          {statusLabel(
            model?.price_status ?? pos?.price_freshness,
          ).toLowerCase()}
        </p>
        {model ? (
          <>
            <Link className="underline" href={href}>
              Fair value {amount(model.fair_value, model.currency)}
            </Link>
            <ModelValueSignals model={model} />
          </>
        ) : (
          <p>Valuation unavailable</p>
        )}
      </div>
    </article>
  );
}
export function PortfolioDecisions({
  id,
  companyId,
}: {
  id: string;
  companyId?: string;
}) {
  const state = useResearch(`portfolios/${id}/decisions`, isHoldingDecisions);
  const [company, setCompany] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [allocationFilter, setAllocationFilter] =
    useState<AllocationFilter>("all");
  const [sort, setSort] = useState<"gap" | "evidence">("gap");
  const rows = state.data ?? [];
  const matched = rows.filter(
    (row) =>
      (!companyId || row.company_id === companyId) &&
      (!reviewOnly || row.reasons.length > 0) &&
      (allocationFilter === "all" ||
        allocationKind(weightsFor(row)) === allocationFilter) &&
      row.name.toLowerCase().includes(company.trim().toLowerCase()),
  );
  const holdings =
    sort === "gap"
      ? rankByGap(matched, weightsFor, (row) => row.name)
      : matched;
  const page = useListPage(
    holdings,
    JSON.stringify([
      company,
      reviewOnly,
      allocationFilter,
      sort,
      id,
      companyId,
    ]),
    5,
  );
  return (
    <>
      <Link
        className="text-sm underline"
        href="/portfolio/overview#portfolio-allocation"
      >
        Back to allocation
      </Link>
      <PageHeader
        title="Portfolio decision view"
        description="Compare each holding’s accepted target, selected valuation model and latest evidence."
      />
      {!state.data ? (
        <PendingOrError error={state.error} retry={state.retry} />
      ) : (
        <section>
          {companyId ? (
            <Link
              className="mb-3 inline-flex text-sm font-medium text-primary underline"
              href={`/portfolio/${encodeURIComponent(id)}/decisions`}
            >
              Show all holdings
            </Link>
          ) : (
            <p className="mb-3 font-medium">
              {state.data.length} held companies ·{" "}
              {state.data.filter((r) => r.reasons.length > 0).length} with
              evidence to review
            </p>
          )}
          {!companyId && Boolean(state.data.length) && (
            <div className="mb-3 flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-xs font-medium">
                Find a holding
                <input
                  type="search"
                  className="min-h-10 rounded-md border bg-background px-3 text-sm"
                  value={company}
                  onChange={(event) => setCompany(event.target.value)}
                  placeholder="Company name"
                />
              </label>
              <GapFilter
                value={allocationFilter}
                onChange={setAllocationFilter}
              />
              <label className="grid gap-1 text-xs font-medium">
                Sort by
                <select
                  className="min-h-10 rounded-md border bg-card px-2 text-sm"
                  value={sort}
                  onChange={(event) =>
                    setSort(
                      event.target.value === "evidence" ? "evidence" : "gap",
                    )
                  }
                >
                  <option value="gap">Largest absolute gap</option>
                  <option value="evidence">Evidence priority</option>
                </select>
              </label>
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={reviewOnly}
                  onChange={(event) => setReviewOnly(event.target.checked)}
                />
                With evidence to review
              </label>
            </div>
          )}
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="hidden border-b bg-muted/65 px-5 py-3 text-xs font-semibold text-muted-foreground md:grid md:grid-cols-[1.15fr_1fr_1.25fr_1.35fr] md:gap-4">
              <span>Company</span>
              <span>Target − current</span>
              <span>Review reason</span>
              <span>Valuation</span>
            </div>
            {state.data.length === 0 && (
              <p className="p-5 text-sm text-muted-foreground">
                There are no company holdings to review.
              </p>
            )}
            {page.items.map((r) => (
              <DecisionRow key={r.company_id} row={r} />
            ))}
          </div>
          {state.data.length > 0 && !holdings.length && (
            <p className="rounded-md border border-dashed p-3 text-sm">
              {companyId
                ? "This company has no matching held-company review."
                : "No holdings match this view."}
            </p>
          )}
          <ListPagination list={page} label="holdings to review" />
        </section>
      )}
    </>
  );
}
