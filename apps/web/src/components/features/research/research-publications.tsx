"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageSection } from "@/components/app/page-section";

import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { TableSearch } from "@/components/app/table-search";
import type {
  VisitorDirectory,
  VisitorIssuer,
  VisitorListing,
} from "@/lib/visitor-portfolio";
import type { CompanyView } from "../company/company-view-tabs";
import { calendarDate } from "../portfolio/visitor/format";
import { companyHref, selectStyle } from "../portfolio/visitor/links";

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
function companyMatches(issuer: VisitorIssuer, q: string) {
  return (
    !q ||
    [
      issuer.name,
      ...issuer.listings.flatMap((l) => [l.security, l.ticker, l.venue]),
    ].some((v) => v.toLowerCase().includes(q))
  );
}
export function ResearchPublications({
  directory,
  area,
}: {
  directory: VisitorDirectory;
  area: "research" | "modeling";
}) {
  const [query, search] = useState("");
  const [filter, select] = useState("");
  const q = query.toLowerCase().trim();
  const modeling = area === "modeling";
  const options = ["All publications", "Investment paper", "Model", "Filing"];
  const title = modeling ? "Accepted models" : "Latest publications";
  const base = publications(directory.issuers).filter(
    (p) => !modeling || p.kind === "Model",
  );
  const feed = base.filter(
    (p) => companyMatches(p.issuer, q) && (!filter || p.kind === filter),
  );
  const results = feed.length;
  const scope = JSON.stringify([q, filter, area]);

  const items = useListPage(feed, scope, 12);
  return (
    <PageSection
      title={title}
      description={
        modeling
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
            totalCount={base.length}
          />
          {!modeling && (
            <select
              aria-label={"Publication type"}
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
          No matching {"publications"}.
        </p>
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
      <ListPagination label={"publications"} list={items} />
    </PageSection>
  );
}
