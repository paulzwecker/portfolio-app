import { useState } from "react";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { gapDirection, gapSize } from "./allocation-gap-chart";
import { Button } from "@/components/ui/button";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { PageSection } from "@/components/app/page-section";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Card, CardContent } from "@/components/ui/card";
import {
  dateTime,
  formatCurrency,
  formatPercent,
  quantity,
  statusLabel,
} from "@/lib/display";
import type {
  CompanyPortfolioContext,
  Overview,
  ScoreCurrent,
  UniverseScoreSummary,
} from "@/lib/domain-contracts";
import {
  allocationPresence,
  type AllocationPresence,
} from "@/components/features/decisions/decision-data";

const presenceLabels: Record<AllocationPresence, string> = {
  HELD: "Held position",
  TARGET_ONLY: "Target only",
  NO_POSITION: "No position or target",
  HOLDINGS_UNCONFIRMED: "Position unconfirmed",
};

const dimensions = [
  ["DURABILITY_10Y", "Durability"],
  ["COMPOUNDER_QUALITY", "Quality"],
  ["EXECUTION", "Execution"],
  ["RISK", "Structural risk"],
] as const;

function ScoreCell({ score }: { score: ScoreCurrent | undefined }) {
  const assessment = score?.assessment;
  if (
    !score ||
    !assessment ||
    assessment.status !== "ASSESSED" ||
    assessment.score === null
  )
    return (
      <span className="text-xs text-muted-foreground">
        {assessment ? statusLabel(assessment.status) : "Not assessed"}
      </span>
    );
  const low = Number(score.definition.minimum_score);
  const high = Number(score.definition.maximum_score);
  const width =
    high > low ? ((Number(assessment.score) - low) / (high - low)) * 100 : 0;
  const risk = score.definition.directionality === "HIGHER_IS_RISK";
  return (
    <div title={`Assessed ${dateTime(assessment.effective_at)}`}>
      <span className="tabular-nums">
        {assessment.score}{" "}
        <span className="text-muted-foreground">
          / {score.definition.maximum_score}
        </span>
      </span>
      <span
        className="mt-1.5 block h-1 rounded-full bg-muted-foreground/15"
        aria-hidden="true"
      >
        <span
          className={`block h-full rounded-full ${risk ? "bg-warning" : "bg-primary/80"}`}
          style={{ width: `${width}%` }}
        />
      </span>
    </div>
  );
}

function barWidth(value: string | null) {
  if (value === null) return "0%";
  const percentage = Number(value) * 100;
  if (!Number.isFinite(percentage)) return "0%";
  return `${Math.max(0, Math.min(100, percentage))}%`;
}

function WeightCell({
  value,
  missing,
  label,
  target = false,
}: {
  value: string | null;
  missing: string;
  label: string;
  target?: boolean;
}) {
  return (
    <div className="min-w-24">
      <p className="tabular-nums">
        {value === null ? missing : formatPercent(value, 2, missing)}
      </p>
      {value === null ? null : Number(value) === 0 ? (
        <div
          className="mt-1 h-1.5 border-l-2 border-primary"
          aria-hidden="true"
        />
      ) : (
        <div
          className="mt-1 h-1.5 rounded-full bg-primary/20"
          aria-hidden="true"
        >
          <div
            className={`h-full rounded-full ${target ? "bg-chart-2" : "bg-primary"}`}
            style={{ width: barWidth(value) }}
          />
        </div>
      )}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function AllocationComparison({
  overview,
  rows,
  scores,
  onSelect,
}: {
  overview: Overview;
  rows: CompanyPortfolioContext[];
  scores: UniverseScoreSummary[] | undefined;
  onSelect: (companyId: string) => void;
}) {
  const [companyFilter, setCompanyFilter] = useState("");
  const [sort, setSort] = useState("gap");
  const scoreByCompany = new Map(
    scores?.map((row) => [row.company.id, row.scores]),
  );
  const scoreFor = (id: string, dimension: string) =>
    scoreByCompany
      .get(id)
      ?.find((score) => score.definition.dimension === dimension);
  function orderValue(row: CompanyPortfolioContext) {
    if (sort === "gap")
      return row.allocation_gap === null
        ? -Infinity
        : Math.abs(Number(row.allocation_gap));
    const value =
      sort === "weight"
        ? row.current_weight
        : scoreFor(row.company.id, sort)?.assessment?.score;
    return value == null ? -Infinity : Number(value);
  }
  const filtered = rows
    .filter((row) =>
      [
        row.company.name,
        ...row.positions.map((position) => position.ticker),
      ].some((label) =>
        label.toLowerCase().includes(companyFilter.trim().toLowerCase()),
      ),
    )
    .sort(
      (a, b) =>
        orderValue(b) - orderValue(a) ||
        a.company.name.localeCompare(b.company.name),
    );
  const companies = useListPage(filtered, companyFilter + "/" + sort, 6);
  const columns = [
    {
      id: "company",
      header: "Company",
      className: "w-[23%]",
      render: (row: CompanyPortfolioContext) => {
        const presence = allocationPresence(row, overview);
        return (
          <div className="min-w-0 space-y-1">
            <Button
              variant="link"
              size="sm"
              className="h-auto max-w-full justify-start truncate p-0 font-medium"
              onClick={() => onSelect(row.company.id)}
              aria-label={`Inspect ${row.company.name} decision context`}
            >
              {row.company.name}
            </Button>
            <StatusIndicator
              label={presenceLabels[presence]}
              status={presence === "HELD" ? "AVAILABLE" : presence}
            />
          </div>
        );
      },
    },
    {
      id: "current",
      header: "Current",
      render: (row: CompanyPortfolioContext) => (
        <WeightCell
          value={row.current_weight}
          missing={statusLabel(row.allocation_status)}
          label="Current portfolio weight"
        />
      ),
    },
    {
      id: "target",
      header: "Target",
      render: (row: CompanyPortfolioContext) => (
        <WeightCell
          value={row.target_weight}
          missing="No target"
          label="Strategic target weight"
          target
        />
      ),
    },
    {
      id: "gap",
      header: "Gap",
      render: (row: CompanyPortfolioContext) =>
        row.allocation_gap === null ? (
          <span className="text-muted-foreground">Unavailable</span>
        ) : (
          <span className="font-medium tabular-nums">
            {gapSize(row.allocation_gap)}
            <span className="block text-xs font-normal text-muted-foreground">
              {gapDirection(row.allocation_gap)}
            </span>
          </span>
        ),
    },
    ...dimensions.map(([dimension, label]) => ({
      id: dimension,
      header: label,
      render: (row: CompanyPortfolioContext) =>
        scores ? (
          <ScoreCell score={scoreFor(row.company.id, dimension)} />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    })),
  ];

  return (
    <PageSection
      id="decision-allocation"
      title="Weights and company scores"
      description="Compare each company’s weight and target with its assessments. A higher structural risk score indicates more risk."
    >
      {overview.holdings_freshness === "STALE" && (
        <div
          role="status"
          className="rounded-lg border border-warning/35 bg-warning/10 px-4 py-3 text-sm text-warning"
        >
          Holdings confirmation is stale
          {overview.holdings_age_days !== null &&
          overview.holdings_age_days !== undefined
            ? ` (${overview.holdings_age_days} days old)`
            : " (age unknown)"}
          . Weights use the most recently confirmed positions.
        </div>
      )}
      {overview.snapshot?.completeness === "PARTIAL" && (
        <div
          role="status"
          className="rounded-lg border border-warning/35 bg-warning/10 px-4 py-3 text-sm text-warning"
        >
          Holdings are partially confirmed. {overview.snapshot.reason}
        </div>
      )}
      {overview.valuation_status !== "VALUED" && (
        <div
          role="status"
          className="rounded-lg border border-warning/35 bg-warning/10 px-4 py-3 text-sm text-warning"
        >
          Current portfolio valuation is{" "}
          {statusLabel(overview.valuation_status)}. Some weights and gaps are
          unavailable.
        </div>
      )}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="block w-full max-w-sm text-xs font-medium sm:flex-1">
            Find a company
            <input
              type="search"
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={companyFilter}
              onChange={(event) => setCompanyFilter(event.target.value)}
              placeholder="Company or ticker"
            />
          </label>
          <label className="block text-xs font-medium">
            Sort by
            <select
              className="mt-1 block h-10 rounded-md border bg-background px-2.5 text-sm"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="gap">Largest target gaps</option>
              <option value="weight">Current weight</option>
              {dimensions.map(([dimension, label]) => (
                <option key={dimension} value={dimension}>
                  {label} score
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <ResponsiveDataTable
        caption="Current versus strategic allocation"
        rows={companies.items}
        getRowKey={(row) => row.company.id}
        columns={columns}
        mobileSummary={["current", "target", "gap"]}
        mobileDetailsLabel="Company scores"
      />
      <ListPagination list={companies} label="allocation companies" />
      <details className="space-y-2 rounded-xl border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">
          Cash by currency
        </summary>
        {overview.cash_valuations.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No cash balance is present in the accepted holdings snapshot.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {overview.cash_valuations.map((cash) => (
              <Card key={cash.currency} className="shadow-none">
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{cash.currency} cash</p>
                    <StatusIndicator status={cash.valuation_status} />
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="text-muted-foreground">Balance</dt>
                      <dd className="mt-1 tabular-nums">
                        {formatCurrency(cash.balance, cash.currency, 2)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        Base-currency mark
                      </dt>
                      <dd className="mt-1 tabular-nums">
                        {formatCurrency(
                          cash.base_market_value,
                          overview.valuation_currency,
                          2,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Current weight</dt>
                      <dd className="mt-1 tabular-nums">
                        {cash.portfolio_weight === null ||
                        cash.portfolio_weight === undefined
                          ? "Unavailable"
                          : formatPercent(cash.portfolio_weight, 2)}
                      </dd>
                    </div>
                    {cash.fx_rate !== null && cash.fx_rate !== undefined && (
                      <div>
                        <dt className="text-muted-foreground">FX rate</dt>
                        <dd className="mt-1 tabular-nums">
                          {quantity(cash.fx_rate)} · effective{" "}
                          {dateTime(cash.fx_effective_at)}
                        </dd>
                      </div>
                    )}
                  </dl>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </details>
      {overview.standalone_positions.length > 0 && (
        <section
          aria-labelledby="standalone-exposure-title"
          className="space-y-2"
        >
          <h3 id="standalone-exposure-title" className="text-sm font-semibold">
            Standalone securities
          </h3>
          <p className="text-xs text-muted-foreground">
            These accepted positions do not have company strategic targets in
            this view.
          </p>
          <ResponsiveDataTable
            caption="Standalone security allocation context"
            rows={overview.standalone_positions}
            getRowKey={(position) => position.listing_id}
            columns={[
              {
                id: "listing",
                header: "Exact listing",
                render: (position) => (
                  <span className="font-medium">
                    {position.ticker} · {position.venue} ·{" "}
                    {position.currency ?? "currency unknown"}
                  </span>
                ),
              },
              {
                id: "quantity",
                header: "Quantity",
                render: (position) => quantity(position.quantity),
              },
              {
                id: "weight",
                header: "Current weight",
                render: (position) =>
                  position.portfolio_weight === null ||
                  position.portfolio_weight === undefined
                    ? "Unavailable"
                    : formatPercent(position.portfolio_weight, 2),
              },
              {
                id: "value",
                header: "Base value",
                render: (position) =>
                  formatCurrency(
                    position.base_market_value,
                    overview.valuation_currency,
                    2,
                  ),
              },
              {
                id: "quality",
                header: "Valuation state",
                render: (position) => statusLabel(position.valuation_status),
              },
            ]}
          />
        </section>
      )}
    </PageSection>
  );
}
