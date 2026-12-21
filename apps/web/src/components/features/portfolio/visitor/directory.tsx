"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageSection } from "@/components/app/page-section";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { TableSearch } from "@/components/app/table-search";
import type {
  VisitorDirectory,
  VisitorIssuer,
  VisitorListing,
} from "@/lib/visitor-portfolio";
import type { CompanyView } from "../../company/company-view-tabs";
import { calendarDate } from "./format";
import { companyHref, linkStyle, pretty, selectStyle } from "./links";

type Publication = {
  issuer: VisitorIssuer;
  listing?: VisitorListing;
  kind: "Model" | "Investment paper" | "Filing";
  day: string;
  view: CompanyView;
};
function publications(issuers: VisitorIssuer[]) {
  const entries: Publication[] = [];
  for (const issuer of issuers) {
    if (issuer.filing_date)
      entries.push({
        issuer,
        kind: "Filing",
        day: issuer.filing_date,
        view: "research",
      });
    if (issuer.paper_date)
      entries.push({
        issuer,
        listing: issuer.listings.find(
          (l) => l.paper_date === issuer.paper_date,
        ),
        kind: "Investment paper",
        day: issuer.paper_date,
        view: "thesis",
      });
    for (const listing of issuer.listings) {
      if (listing.model_date)
        entries.push({
          issuer,
          listing,
          kind: "Model",
          day: listing.model_date,
          view: "valuation",
        });
    }
  }
  return entries.sort((a, b) => b.day.localeCompare(a.day));
}
const filters = [
  "All companies",
  "Portfolio",
  "Watchlist",
  "Candidate",
  "Modeled",
  "With paper",
];
function companyMatches(issuer: VisitorIssuer, q: string) {
  return (
    !q ||
    [
      issuer.name,
      ...issuer.listings.flatMap((l) => [l.security, l.ticker, l.venue]),
    ].some((v) => v.toLowerCase().includes(q))
  );
}
export function Directory({
  directory,
  area,
}: {
  directory: VisitorDirectory;
  area: "universe" | "research" | "modeling";
}) {
  const [query, search] = useState("");
  const [filter, select] = useState("");
  const q = query.toLowerCase().trim();
  const universe = area === "universe";
  const modeling = area === "modeling";
  const options = universe
    ? filters
    : ["All publications", "Investment paper", "Model", "Filing"];
  const title = universe
    ? "Company directory"
    : modeling
      ? "Accepted models"
      : "Latest publications";
  const issuers = directory.issuers.filter(
    (i) =>
      companyMatches(i, q) &&
      (!universe ||
        !filter ||
        (filter === "Modeled"
          ? i.listings.some((l) => l.model_date)
          : filter === "With paper"
            ? i.paper_date
            : i.lifecycle === filter.toUpperCase())),
  );
  if (universe) {
    // Surface companies with material to explore first. Preserve name order within each group.
    const rank = (i: VisitorIssuer) =>
      i.paper_date
        ? 0
        : i.listings.some((l) => l.model_date)
          ? 1
          : i.listings.length
            ? 2
            : 3;
    issuers.sort((a, b) => rank(a) - rank(b));
  }
  const base = universe
    ? []
    : publications(directory.issuers).filter(
        (p) => !modeling || p.kind === "Model",
      );
  const feed = base.filter(
    (p) => companyMatches(p.issuer, q) && (!filter || p.kind === filter),
  );
  const results = universe ? issuers.length : feed.length;
  const scope = JSON.stringify([q, filter, area]);
  const companies = useListPage(issuers, scope, 15);
  const items = useListPage(feed, scope, 12);
  return (
    <PageSection
      title={title}
      description={
        universe
          ? "Choose a company to explore its results, valuation and investment case."
          : modeling
            ? "Open a listing to compare scenarios, assumptions and model reasoning."
            : "Most recent paper and filing by company, plus accepted models by listing."
      }
      actions={
        <>
          <TableSearch
            label="Search companies"
            placeholder="Company or ticker"
            value={query}
            onChange={search}
            resultCount={results}
            totalCount={universe ? directory.issuers.length : base.length}
          />
          {!modeling && (
            <select
              aria-label={universe ? "Company filter" : "Publication type"}
              value={filter}
              onChange={(e) => select(e.target.value)}
              className={selectStyle}
            >
              {options.map((f, i) => (
                <option key={f} value={i ? f : ""}>
                  {f}
                </option>
              ))}
            </select>
          )}
        </>
      }
    >
      {!results ? (
        <p
          role="status"
          className="rounded-xl border bg-card p-5 text-sm text-muted-foreground"
        >
          No matching {universe ? "companies" : "publications"}.
        </p>
      ) : universe ? (
        <ResponsiveDataTable
          rows={companies.items}
          caption="Company directory"
          getRowKey={(i) => i.key}
          columns={[
            {
              id: "company",
              header: "Company",
              className: "w-[34%]",
              render: (i) => (
                <>
                  <Link
                    className={linkStyle}
                    prefetch={false}
                    href={companyHref(i)}
                  >
                    {i.name}
                  </Link>
                  {i.listings.length > 0 && (
                    <div className="mt-1 text-xs text-muted-foreground">
                      {i.listings.map((l) => l.ticker).join(" · ")}
                    </div>
                  )}
                </>
              ),
            },
            {
              id: "stage",
              header: "Universe",
              render: (i) => (i.lifecycle ? pretty(i.lifecycle) : "—"),
            },
            {
              id: "model",
              header: "Valuation",
              render: (i) => {
                const l = i.listings.find((l) => l.model_date);
                return l?.model_date ? (
                  <Link
                    prefetch={false}
                    className={linkStyle}
                    href={companyHref(i, l, "valuation")}
                  >
                    {calendarDate(l.model_date)}
                  </Link>
                ) : (
                  "—"
                );
              },
            },
            {
              id: "paper",
              header: "Paper",
              render: (i) =>
                i.paper_date ? (
                  <Link
                    className={linkStyle}
                    prefetch={false}
                    href={companyHref(
                      i,
                      i.listings.find((l) => l.paper_date === i.paper_date),
                      "thesis",
                    )}
                  >
                    {calendarDate(i.paper_date)}
                  </Link>
                ) : (
                  "—"
                ),
            },
            {
              id: "filings",
              header: "Last filing",
              render: (i) =>
                i.filing_date ? (
                  <Link
                    className={linkStyle}
                    prefetch={false}
                    href={companyHref(i, undefined, "research")}
                  >
                    {calendarDate(i.filing_date)}
                  </Link>
                ) : (
                  "—"
                ),
            },
          ]}
        />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {items.items.map((p) => (
            <li key={p.issuer.key + p.kind + (p.listing?.key ?? "")}>
              <Link
                prefetch={false}
                href={companyHref(p.issuer, p.listing, p.view)}
                className="group flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/50"
              >
                <div className="min-w-0 flex-1">
                  <span className="block font-medium wrap-anywhere group-hover:text-primary">
                    {p.issuer.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {p.kind}
                    {p.listing
                      ? " · " + p.listing.ticker + " · " + p.listing.venue
                      : ""}
                  </span>
                </div>
                <time
                  dateTime={p.day}
                  className="text-xs text-muted-foreground tabular-nums sm:text-sm"
                >
                  {calendarDate(p.day)}
                </time>
                <ArrowUpRight aria-hidden className="size-4 text-primary" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ListPagination
        label={universe ? "companies" : "publications"}
        list={universe ? companies : items}
      />
    </PageSection>
  );
}
