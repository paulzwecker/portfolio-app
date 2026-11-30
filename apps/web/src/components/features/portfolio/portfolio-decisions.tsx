"use client";

import { useState } from "react";
import Link from "next/link";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { PageHeader } from "@/components/app/page-header";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isHoldingDecisions,
  type HoldingDecision,
} from "@/lib/portfolio-decisions";
import {
  formatCurrency,
  formatPercent,
  statusLabel,
  marketDate,
} from "@/lib/display";

const pct = (v: string | null) => formatPercent(v, 1, "Unavailable");
const amount = (v: string | null, c: string | null) =>
  formatCurrency(v, c, 2, "Unavailable");
function DecisionRow({ row }: { row: HoldingDecision }) {
  const [selection, setSelection] = useState("");
  const model = row.models.find((m) => m.id === selection) ?? row.models[0];
  const pos = row.positions[0];
  const reason = row.reasons[0];
  const href = `/company/${row.company_id}?view=valuation${model ? "&model=" + model.id : ""}#valuation-workspace`;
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
      className="grid min-w-0 gap-4 border-b px-4 py-5 text-sm last:border-0 sm:px-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]"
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
            <p>
              {model.return_label} <strong>{pct(model.modeled_return)}</strong>
            </p>
            {model.review_date && (
              <p className="text-xs">Reviewed {model.review_date}</p>
            )}
            {model.hurdle_met !== null && (
              <p className="text-xs">
                {model.hurdle_met ? "Meets" : "Below"} 15% equity hurdle
              </p>
            )}
          </>
        ) : (
          <p>Valuation unavailable</p>
        )}
      </div>
      <div className="min-w-0 space-y-1 tabular-nums">
        <p>
          Current weight <strong>{pct(row.actual_weight)}</strong>
        </p>
        <p>Target weight {pct(row.target_weight)}</p>
        <p className="text-muted-foreground">
          Target − actual{" "}
          {row.gap === null
            ? "unavailable"
            : (Number(row.gap) * 100).toLocaleString("en", {
                maximumFractionDigits: 2,
                signDisplay: "exceptZero",
              }) + " pp"}
        </p>
      </div>
    </article>
  );
}
export function PortfolioDecisions({ id }: { id: string }) {
  const state = useResearch(`portfolios/${id}/decisions`, isHoldingDecisions);
  const [company, setCompany] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const holdings = (state.data ?? []).filter(
    (row) =>
      (!reviewOnly || row.reasons.length > 0) &&
      row.name.toLowerCase().includes(company.trim().toLowerCase()),
  );
  const page = useListPage(
    holdings,
    JSON.stringify([company, reviewOnly, id]),
    5,
  );
  return (
    <>
      <Link className="text-sm underline" href="/portfolio">
        Portfolio overview
      </Link>
      <PageHeader
        title="Portfolio decision view"
        description="Held companies in review order. Open the evidence or inspect the selected valuation."
      />
      {!state.data ? (
        <PendingOrError error={state.error} retry={state.retry} />
      ) : (
        <section>
          <p className="mb-3 font-medium">
            {state.data.length} held companies ·{" "}
            {state.data.filter((r) => r.reasons.length > 0).length} with
            evidence to review
          </p>
          {Boolean(state.data.length) && (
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
            <div className="hidden border-b bg-muted/65 px-5 py-3 text-xs font-semibold text-muted-foreground md:grid md:grid-cols-[1.2fr_1.5fr_1fr_1fr] md:gap-4">
              <span>Company</span>
              <span>Review reason</span>
              <span>Valuation</span>
              <span>Exposure</span>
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
              No holdings match this view.
            </p>
          )}
          <ListPagination list={page} label="holdings to review" />
        </section>
      )}
    </>
  );
}
