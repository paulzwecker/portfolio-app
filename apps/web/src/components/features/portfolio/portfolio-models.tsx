"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PendingOrError } from "@/components/app/empty-state";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { useResearch } from "@/hooks/use-research";
import {
  formatCurrency,
  formatPercent,
  marketDate,
  statusLabel,
} from "@/lib/display";
import {
  isHoldingDecisions,
  type HoldingDecision,
} from "@/lib/portfolio-decisions";
import { companyResearchHref } from "../company/company-navigation";

type Model = HoldingDecision["models"][number];
type Entry = { holding: HoldingDecision; model?: Model };

function modelEntries(holdings: HoldingDecision[], search: string) {
  const term = search.trim().toLowerCase();
  return [...holdings]
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((holding): Entry[] => {
      const models = holding.models.length ? holding.models : [undefined];
      return models
        .filter((model) =>
          [
            holding.name,
            ...(model
              ? [model.listing, model.name, model.return_label]
              : holding.positions.map((p) => p.ticker)),
          ].some((value) => value.toLowerCase().includes(term)),
        )
        .map((model) => ({ holding, model }));
    });
}

export function PortfolioModels({ id }: { id: string }) {
  const state = useResearch(
    `portfolios/${encodeURIComponent(id)}/decisions`,
    isHoldingDecisions,
  );
  const [search, setSearch] = useState("");
  const holdings = state.data ?? [];
  const page = useListPage(
    modelEntries(holdings, search),
    JSON.stringify([id, search]),
    8,
  );
  const count = holdings.reduce((n, holding) => n + holding.models.length, 0);
  const covered = holdings.filter(
    (holding) => holding.models.length > 0,
  ).length;
  return (
    <section
      id="portfolio-models"
      aria-labelledby="portfolio-models-heading"
      className="min-w-0 space-y-4 scroll-mt-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="portfolio-models-heading"
            className="text-2xl font-semibold tracking-tight"
          >
            Financial models
          </h2>
          {state.data && (
            <p className="mt-1 text-sm text-muted-foreground">
              {count} {count === 1 ? "listing valuation" : "listing valuations"}{" "}
              across {covered} of {holdings.length} held companies
            </p>
          )}
        </div>
        {holdings.length > 0 && (
          <label className="flex min-h-10 w-full items-center gap-2 rounded-md border bg-card px-3 text-sm focus-within:ring-2 focus-within:ring-ring sm:w-64">
            <Search
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Find a holding or model"
              placeholder="Find a holding or model"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-w-0 flex-1 bg-transparent py-2 outline-none"
            />
          </label>
        )}
      </div>
      {!state.data ? (
        <PendingOrError error={state.error} retry={state.retry} />
      ) : (
        <div className="@container min-w-0 overflow-hidden rounded-xl border bg-card">
          {page.total > 0 ? (
            <>
              <div
                aria-hidden="true"
                className="grid grid-cols-[1fr_auto] items-center gap-3 border-b bg-muted/45 px-4 py-2 text-xs font-medium text-muted-foreground @min-[40rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.15fr)_1rem]"
              >
                <span>Company / model</span>
                <span className="text-right">Fair value / share</span>
                <span className="hidden text-right @min-[40rem]:block">
                  Return
                </span>
              </div>
              <ul className="divide-y">
                {page.items.map(({ holding, model }) => {
                  const position = model
                    ? holding.positions.find(
                        (p) => `${p.venue}:${p.ticker}` === model.listing,
                      )
                    : holding.positions[0];
                  const href =
                    companyResearchHref(holding.company_id, {
                      view: "valuation",
                      modelId: model?.id,
                      listingId: position?.listing_id,
                      fromPortfolio: true,
                      backToModels: true,
                    }) + "#valuation-workspace";
                  return (
                    <li key={model?.id ?? holding.company_id}>
                      <Link
                        href={href}
                        prefetch={false}
                        className="group grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3.5 text-sm hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @min-[40rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.15fr)_1rem]"
                      >
                        <span className="min-w-0">
                          <span className="block font-semibold group-hover:text-primary">
                            {holding.name}
                          </span>
                          <span className="mt-0.5 block break-words text-xs leading-5 text-muted-foreground">
                            {model?.name ??
                              "No valuation returned for the held listing"}
                            {model && (
                              <span className="block text-[11px] tracking-wide">
                                {model.listing}
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="text-right tabular-nums">
                          <span className="block font-semibold">
                            <span className="sr-only">
                              Fair value per share{" "}
                            </span>
                            {model ? (
                              formatCurrency(
                                model.fair_value,
                                model.currency,
                                2,
                                "Unavailable",
                              )
                            ) : (
                              <>
                                <span aria-hidden="true">—</span>
                                <span className="sr-only">Unavailable</span>
                              </>
                            )}
                          </span>
                          {model && (
                            <span className="block text-xs text-muted-foreground">
                              {model.price_status === "FRESH" &&
                              model.price !== null
                                ? `Close ${formatCurrency(model.price, model.currency, 2)}`
                                : `Quote · ${statusLabel(model.price_status)}`}
                            </span>
                          )}
                          {model?.price_date && (
                            <span className="hidden text-xs text-muted-foreground @min-[40rem]:block">
                              {marketDate(model.price_date)}
                            </span>
                          )}
                        </span>
                        {model && (
                          <span className="col-span-2 flex flex-wrap items-center gap-x-2 text-xs tabular-nums @min-[40rem]:col-span-1 @min-[40rem]:block @min-[40rem]:text-right">
                            <span className="text-muted-foreground">
                              {model.return_label}
                              {model.review_date
                                ? ` · ${marketDate(model.review_date)}`
                                : ""}
                            </span>
                            <span className="font-medium @min-[40rem]:block @min-[40rem]:text-sm">
                              {formatPercent(
                                model.modeled_return,
                                1,
                                "Unavailable",
                              )}
                            </span>
                          </span>
                        )}
                        <ChevronRight
                          aria-hidden="true"
                          className="hidden size-4 justify-self-end text-muted-foreground group-hover:text-primary @min-[40rem]:col-start-4 @min-[40rem]:block"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p
              role="status"
              className="px-4 py-8 text-sm text-muted-foreground"
            >
              {search
                ? "No holdings or models match your search."
                : "No held companies to show."}
            </p>
          )}
        </div>
      )}
      <ListPagination list={page} label="financial models" />
    </section>
  );
}
