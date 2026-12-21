"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageSection } from "@/components/app/page-section";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { PaperContext } from "@/components/editor/paper-figures";
import {
  CompanyViewTabs,
  companyViews,
  type CompanyView,
} from "../../company/company-view-tabs";
import type {
  VisitorCompany,
  VisitorIssuer,
  VisitorListing,
} from "@/lib/visitor-portfolio";
import { calendarDate } from "./format";
import { companyHref, linkStyle, pretty, selectStyle } from "./links";
import { Metrics } from "./metrics";
import { Empty, History, Statements, money } from "./charts";
import { Papers, Valuation } from "./valuation";

function Evidence({ data }: { data: VisitorCompany }) {
  const [kind, select] = useState("");
  const items = useListPage(
    data.filings.filter((f) => !kind || f.kind === kind),
    kind,
    12,
  );
  return (
    <PageSection
      title="Filings & evidence"
      description="Up to 200 recent public documents, ordered by publication date."
      actions={
        data.filings.length > 0 && (
          <select
            aria-label="Filing type"
            className={selectStyle}
            value={kind}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All documents</option>
            {[...new Set(data.filings.map((f) => f.kind))].map((k) => (
              <option key={k} value={k}>
                {k.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        )
      }
    >
      {items.total ? (
        <ul className="divide-y rounded-xl border bg-card px-4">
          {items.items.map((f, i) => (
            <li
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              key={i}
            >
              <div>
                <p className="font-medium">{f.kind.replaceAll("_", " ")}</p>
                <p className="text-xs text-muted-foreground">
                  {calendarDate(f.published)}
                  {f.period ? " · Period ending " + calendarDate(f.period) : ""}
                </p>
              </div>
              {f.url && (
                <a
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={
                    linkStyle + " inline-flex min-h-10 items-center gap-1"
                  }
                >
                  Open source <ArrowUpRight aria-hidden className="size-4" />
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No source documents have been shared.</Empty>
      )}
      <ListPagination label="filings" list={items} />
    </PageSection>
  );
}

function Overview({
  data,
  change,
}: {
  data: VisitorCompany;
  change: (view: CompanyView) => void;
}) {
  const model = data.models.length === 1 ? data.models[0] : undefined;
  const prices = data.series.find((s) => s.key.startsWith("price:"));
  const last = prices?.points.at(-1);
  return (
    <>
      <Metrics
        items={[
          {
            label: "Last close",
            value:
              prices && last ? money(last.value, prices.unit) : "Unavailable",
            note: last
              ? calendarDate(last.day) + " · Split-adjusted"
              : "No close on record",
          },
          {
            label: "Fair value per share",
            value: model
              ? money(model.fair_value, model.currency)
              : data.models.length > 1
                ? "Multiple models"
                : "Unavailable",
            note: model
              ? model.method +
                " · " +
                pretty(model.status) +
                " · " +
                calendarDate(model.as_of)
              : data.models.length > 1
                ? "Choose a method in Valuation"
                : "No accepted valuation",
          },
          {
            label: "Investment papers",
            value: String(data.papers.length),
            note: data.papers.length
              ? "Latest · " + calendarDate(data.papers[0].published)
              : "No paper published",
          },
        ]}
      />
      {data.scores.length > 0 && (
        <PageSection title="Investment profile">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {data.scores.map((s) => (
              <div key={s.name} className="rounded-xl border bg-card p-3">
                <dt className="text-sm text-muted-foreground">
                  {
                    {
                      COMPOUNDER_QUALITY: "Compounder quality",
                      DURABILITY_10Y: "Durability · 10 years",
                      EXECUTION: "Execution",
                      RISK: "Risk",
                    }[s.name]
                  }
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {Number(s.score)} / {Number(s.maximum)}
                </dd>
                <dd className="text-xs text-muted-foreground">
                  {s.direction === "HIGHER_IS_RISK"
                    ? "Higher means more risk"
                    : "Higher is better"}{" "}
                  · {calendarDate(s.effective)}
                </dd>
              </div>
            ))}
          </dl>
        </PageSection>
      )}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["valuation", "Explore valuation", !!data.models.length],
            ["thesis", "Read investment paper", !!data.papers.length],
            ["research", "View filings", !!data.filings.length],
          ] as const
        ).map(
          ([v, text, available]) =>
            available && (
              <button
                key={v}
                type="button"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
                onClick={() => change(v)}
              >
                {text} <ArrowUpRight className="size-4" aria-hidden />
              </button>
            ),
        )}
      </div>
      <History series={data.series} />
    </>
  );
}

export function CompanyReader({
  data,
  issuer,
  listing,
}: {
  data: VisitorCompany;
  issuer: VisitorIssuer;
  listing?: VisitorListing;
}) {
  const requested = useSearchParams().get("view");
  const view =
    companyViews.find((v) => v.id === requested && v.id !== "operating")?.id ??
    "overview";
  function change(next: CompanyView) {
    if (next !== view)
      window.history.pushState(null, "", companyHref(issuer, listing, next));
  }
  return (
    <PaperContext.Provider
      value={{
        company_id: data.issuer,
        listing_id: data.listing,
        known_at: data.as_of,
        models: [],
        revision_id: null,
        ticker: listing?.ticker ?? issuer.name,
        series: data.series,
      }}
    >
      {issuer.listings.length > 1 && (
        <nav
          aria-label="Listings"
          className="flex flex-wrap items-center gap-2"
        >
          {issuer.listings.map((l) => (
            <Link
              aria-current={listing?.key === l.key ? "page" : undefined}
              prefetch={false}
              key={l.key}
              href={companyHref(issuer, l, view)}
              className="rounded-lg border bg-card px-3 py-2 text-sm aria-[current=page]:border-primary aria-[current=page]:text-primary"
            >
              {l.ticker} · {l.venue}
            </Link>
          ))}
        </nav>
      )}
      <CompanyViewTabs value={view} onChange={change} />
      <section
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={"company-tab-" + view}
        id="company-view-panel"
        className="min-w-0 space-y-5"
      >
        {view === "overview" && <Overview data={data} change={change} />}
        {view === "financials" && <Statements series={data.series} />}
        {view === "mix" && <Statements series={data.series} mix />}
        {view === "history" && <History series={data.series} />}
        {view === "valuation" && <Valuation data={data} />}
        {view === "thesis" && <Papers papers={data.papers} />}
        {view === "research" && <Evidence data={data} />}
      </section>
    </PaperContext.Provider>
  );
}
