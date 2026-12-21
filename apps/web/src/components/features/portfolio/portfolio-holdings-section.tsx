"use client";

import type { VisitorSummary } from "@/lib/visitor-portfolio";
import { allocationRows } from "./visitor/data";
import { useMemo } from "react";
import { PageSection } from "@/components/app/page-section";
import { useResearch } from "@/hooks/use-research";
import type { Overview } from "@/lib/domain-contracts";
import { isHoldingDecisions } from "@/lib/portfolio-decisions";
import { HoldingsConfirmation } from "./holdings-confirmation";
import { overviewGapRows } from "./allocation-review";
import { HoldingRow } from "./portfolio-holding-row";
import { countNote, type PortfolioHoldingRow } from "./portfolio-data";
import { holdingsColumns, type HoldingEntry } from "./holdings-columns";
import { PortfolioTable, usePortfolioTable } from "./portfolio-table";
import { usePortfolioSession } from "./portfolio-session";

const defaultColumns = [
  "holding",
  "value",
  "price",
  "weight",
  "reviewed-return",
  "model",
  "model-type",
];

export function PortfolioHoldingsSection({
  overview,
  summary,
  rows,
  onConfirmed,
  active = true,
}: (
  | { overview: Overview; onConfirmed: () => void; summary?: never }
  | { overview?: never; summary?: VisitorSummary; onConfirmed?: never }
) & {
  rows: PortfolioHoldingRow[];
  active?: boolean;
}) {
  const id = overview?.portfolio.id ?? "publication";
  const controls = usePortfolioTable(
    `portfolio:holdings-columns:${id}`,
    defaultColumns,
    overview ? "value" : "weight",
  );
  const { selected, filters } = controls;
  const [chosenModels, setChosenModels] = usePortfolioSession<
    Record<string, string>
  >(`portfolio:holding-models:${id}`, {});
  const columns = useMemo(
    () => holdingsColumns(overview?.valuation_currency ?? ""),
    [overview?.valuation_currency],
  );
  const needsModels =
    !!overview &&
    active &&
    rows.some(({ companyId }) => companyId !== null) &&
    columns.some(
      ({ id, group }) =>
        group === "model" && (selected.includes(id) || filters[id]),
    );
  const modelState = useResearch(
    `portfolios/${encodeURIComponent(id)}/decisions`,
    isHoldingDecisions,
    0,
    needsModels,
  );
  const entries = useMemo<HoldingEntry[]>(() => {
    const gaps = new Map(
      overview ? overviewGapRows(overview).map((gap) => [gap.id, gap]) : [],
    );
    const targets = summary ? allocationRows(summary) : [];
    const decisions = new Map(
      modelState.data?.map(({ company_id, models }) => [company_id, models]),
    );
    return rows.map((row) => {
      const companyId = row.companyId;
      const models = (companyId ? (decisions.get(companyId) ?? []) : []).filter(
        (model) =>
          model.listing_id
            ? model.listing_id === row.listingId
            : model.listing === `${row.venue}:${row.ticker}`,
      );
      const matches = targets.filter((t) => t.name === row.companyName);
      return {
        row,
        models,
        model:
          models.length === 1
            ? models[0]
            : models.find(({ id }) => id === chosenModels[row.listingId]),
        gap: overview
          ? companyId
            ? gaps.get(companyId)
            : undefined
          : matches.length === 1
            ? matches[0]
            : undefined,
      };
    });
  }, [overview, summary, modelState.data, rows, chosenModels]);

  const expectedMetrics = entries.some(({ models }) =>
    models.some((model) => !model.metrics || !model.model_type),
  );

  return (
    <PageSection
      id="portfolio-holdings"
      title="Holdings"
      description={
        !overview || overview.snapshot
          ? countNote(rows.length, "listing position")
          : "Holdings are unavailable."
      }
      contentClassName="space-y-4"
    >
      <PortfolioTable
        controls={controls}
        mobileSummary
        columns={columns}
        rows={entries}
        pinned="holding"
        groups={[
          ["Position", undefined],
          ["Model and scenarios", "model"],
        ]}
        searchLabel="Find a position"
        searchValues={({ row, models }) => [
          row.companyName,
          row.securityName,
          row.ticker,
          row.venue,
          row.listingCurrency,
          row.listingId,
          ...models.map(({ name }) => name),
        ]}
        tableLabel="Portfolio holdings and current valuation"
        paginationLabel="holdings"
        noMatches="No matching holdings."
        empty={
          !overview || overview.snapshot
            ? "No positions recorded in this snapshot."
            : "A holdings snapshot has not been recorded."
        }
        status={
          needsModels &&
          (!modelState.data || expectedMetrics) && (
            <p
              role="status"
              className="border-t px-3 py-2 text-xs text-muted-foreground"
            >
              {modelState.error ? (
                <>
                  Model data is unavailable.{" "}
                  <button
                    className="font-medium text-primary underline"
                    onClick={modelState.retry}
                  >
                    Retry
                  </button>
                </>
              ) : expectedMetrics ? (
                "Model types and metrics require the current API."
              ) : (
                "Loading accepted models…"
              )}
            </p>
          )
        }
        renderRow={(entry, visible, compact) => (
          <HoldingRow
            key={entry.row.listingId}
            entry={entry}
            overview={overview}
            columns={visible}
            compact={compact}
            onChooseModel={(modelId) =>
              setChosenModels((current) => ({
                ...current,
                [entry.row.listingId]: modelId,
              }))
            }
          />
        )}
      />
      {overview && (
        <div id="holdings-confirmation" className="scroll-mt-6">
          <HoldingsConfirmation
            key={overview.snapshot?.id ?? "no-snapshot"}
            id="holdings-confirmation-details"
            overview={overview}
            onSaved={onConfirmed}
          />
        </div>
      )}
    </PageSection>
  );
}
