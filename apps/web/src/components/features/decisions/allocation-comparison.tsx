"use client";
import { usePublication } from "@/components/app/publication";
import { useState } from "react";
import type { VisitorSummary } from "@/lib/visitor-portfolio";
import { allocationRows } from "../portfolio/visitor/data";
import { PageSection } from "@/components/app/page-section";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { dateTime, formatPercent, quantity, statusLabel } from "@/lib/display";
import type {
  CompanyPortfolioContext,
  Overview,
  ScoreCurrent,
  UniverseScoreSummary,
} from "@/lib/domain-contracts";
import { allocationPresence, type AllocationPresence } from "./decision-data";
import {
  formatGap,
  overviewGapRows,
  type AllocationReviewRow,
} from "../portfolio/allocation-review";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "../portfolio/portfolio-table";
import { StandaloneAllocation } from "./standalone-allocation";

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

type WeightScore = {
  definition: Pick<
    ScoreCurrent["definition"],
    "maximum_score" | "directionality"
  > & { minimum_score?: string };
  assessment: Pick<
    NonNullable<ScoreCurrent["assessment"]>,
    "status" | "score" | "effective_at"
  > | null;
};
type AllocationEntry = {
  row: {
    company: { name: string; id: string };
    current_weight: string | null;
    target_weight: string | null;
    allocation_status: string;
    positions: { ticker: string }[];
  };
  presence?: AllocationPresence;
  review: AllocationReviewRow | undefined;
  scores: Map<string, WeightScore>;
};

const allocationColumns: TableColumn<AllocationEntry>[] = [
  {
    id: "company",
    label: "Company",
    kind: "text",
    read: ({ row }) =>
      [row.company.name, ...row.positions.map(({ ticker }) => ticker)].join(
        " ",
      ),
    sortValue: ({ row }) => row.company.name,
  },
  {
    id: "gap",
    label: "Gap to target",
    kind: "number",
    unit: "pp",
    read: ({ review }) => review?.gap ?? null,
    title: "Accepted target minus current weight, in percentage points.",
  },
  {
    id: "current",
    label: "Current weight",
    kind: "number",
    unit: "%",
    read: ({ row }) => row.current_weight,
  },
  {
    id: "target",
    label: "Target weight",
    kind: "number",
    unit: "%",
    read: ({ row }) => row.target_weight,
  },
  {
    id: "signal",
    label: "Signal",
    kind: "category",
    read: ({ review }) => review?.label ?? null,
    title: "Allocation review signal based on the accepted target.",
  },
  ...dimensions.map(([id, label]): TableColumn<AllocationEntry> => ({
    id,
    label,
    kind: "number",
    group: "score",
    read: ({ scores }) => {
      const assessment = scores.get(id)?.assessment;
      return assessment?.status === "ASSESSED" ? assessment.score : null;
    },
  })),
];

const defaults = allocationColumns
  .filter(({ id }) => id !== "signal")
  .map(({ id }) => id);

function ScoreCell({
  score,
  value,
}: {
  score: WeightScore | undefined;
  value: string | null;
}) {
  if (value === null || !score?.assessment)
    return (
      <span className="text-xs text-muted-foreground">
        {score?.assessment
          ? statusLabel(score.assessment.status)
          : "Not assessed"}
      </span>
    );

  const low = Number(score.definition.minimum_score);
  const high = Number(score.definition.maximum_score);
  const width = high > low ? ((Number(value) - low) / (high - low)) * 100 : 0;
  return (
    <div title={`Assessed ${dateTime(score.assessment.effective_at)}`}>
      {quantity(value)}{" "}
      <span className="text-muted-foreground">
        / {quantity(score.definition.maximum_score)}
      </span>
      {Number.isFinite(low) && (
        <span
          className="mt-1.5 block h-1 rounded-full bg-muted-foreground/15"
          aria-hidden="true"
        >
          <span
            className={`block h-full rounded-full ${score.definition.directionality === "HIGHER_IS_RISK" ? "bg-warning" : "bg-primary/80"}`}
            style={{ width: `${width}%` }}
          />
        </span>
      )}
    </div>
  );
}

function WeightCell({
  value,
  missing,
  target,
}: {
  value: string | null;
  missing: string;
  target: boolean;
}) {
  if (value === null)
    return <span className="text-xs text-muted-foreground">{missing}</span>;

  const amount = Number(value) * 100;
  return (
    <>
      {formatPercent(value, 2)}
      <span
        className="mt-1.5 block h-1 rounded-full bg-muted-foreground/15"
        aria-hidden="true"
      >
        <span
          className={`block h-full rounded-full ${target ? "bg-chart-2" : "bg-primary"}`}
          style={{ width: `${Math.max(0, Math.min(100, amount))}%` }}
        />
      </span>
    </>
  );
}

function AllocationCell({
  column,
  entry,
  inlineSignal,
  onSelect,
}: {
  column: TableColumn<AllocationEntry>;
  entry: AllocationEntry;
  inlineSignal: boolean;
  onSelect?: () => void;
}) {
  const value = column.read(entry);
  if (column.group === "score")
    return <ScoreCell score={entry.scores.get(column.id)} value={value} />;
  if (column.id === "current" || column.id === "target")
    return (
      <WeightCell
        value={value}
        missing={
          column.id === "target"
            ? "No target"
            : statusLabel(entry.row.allocation_status)
        }
        target={column.id === "target"}
      />
    );
  if (column.id === "gap") {
    const gap = value === null ? null : Number(value);
    if (gap === null)
      return <span className="text-muted-foreground">{formatGap(value)}</span>;
    const direction =
      gap > 0 ? "Below target" : gap < 0 ? "Above target" : "At target";
    return (
      <>
        {onSelect ? (
          <button
            type="button"
            onClick={onSelect}
            aria-label={`Inspect ${entry.row.company.name} target · ${formatGap(value)} · ${direction}`}
            className="rounded-sm font-semibold tabular-nums text-primary hover:underline focus-visible:outline-ring"
          >
            {formatGap(value)}
          </button>
        ) : (
          <span className="font-semibold tabular-nums text-primary">
            {formatGap(value)}
          </span>
        )}
        <span className="block text-xs text-muted-foreground">{direction}</span>
        {inlineSignal && entry.review && entry.review.label !== direction && (
          <span className="block text-xs text-muted-foreground">
            {entry.review.label}
          </span>
        )}
      </>
    );
  }
  return <span className="text-xs">{value ?? "Unavailable"}</span>;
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
  const scoreByCompany = new Map(
    scores?.map((row) => [row.company.id, row.scores]),
  );
  const reviews = new Map(
    overviewGapRows(overview).map((row) => [row.id, row]),
  );
  const entries = rows.map<AllocationEntry>((row) => ({
    row,
    presence: allocationPresence(row, overview),
    review: reviews.get(row.company.id),
    scores: new Map<string, ScoreCurrent>(
      scoreByCompany
        .get(row.company.id)
        ?.map((score) => [score.definition.dimension, score]),
    ),
  }));

  return (
    <WeightsTable entries={entries} overview={overview} onSelect={onSelect} />
  );
}

export function PublishedWeights({ summary }: { summary: VisitorSummary }) {
  const publication = usePublication();
  const entries = allocationRows(summary).map<AllocationEntry>((review) => {
    const issuers = publication?.directory?.issuers.filter(
      (i) => i.name === review.name,
    );
    const scores =
      review.name !== summary.cash.name && issuers?.length === 1
        ? publication?.comparison?.ratings.find(
            (r) => r.issuer === issuers[0].key,
          )?.scores
        : undefined;
    return {
      row: {
        company: { id: review.id, name: review.name },
        positions: [],
        current_weight: review.actual,
        target_weight: review.target,
        allocation_status: review.actual === null ? "UNAVAILABLE" : "VALUED",
      },
      scores: new Map<string, WeightScore>(
        scores?.map((s) => [
          s.name,
          {
            assessment: {
              status: "ASSESSED",
              score: s.score,
              effective_at: s.effective,
            },
            definition: {
              maximum_score: s.maximum,
              directionality: s.direction,
            },
          },
        ]),
      ),
      review,
    };
  });
  return (
    <PageSection
      id="portfolio-allocation"
      title="Allocation"
      contentClassName="space-y-5"
    >
      <WeightsTable entries={entries} />
    </PageSection>
  );
}

function WeightsTable({
  entries,
  overview,
  onSelect,
}: {
  entries: AllocationEntry[];
  overview?: Overview;
  onSelect?: (id: string) => void;
}) {
  const showScores = !!usePublication()?.comparison || !!overview;
  const [targeted, setTargeted] = useState(false);
  const controls = usePortfolioTable(
    `portfolio:allocation-columns:${overview?.portfolio.id ?? "publication"}`,
    defaults,
    "current",
  );
  return (
    <>
      <PageSection
        id="decision-allocation"
        title="Weights and company scores"
        description={
          showScores
            ? "A higher structural risk score indicates more risk."
            : "Current and target weights of held positions and cash."
        }
        actions={
          <button
            aria-pressed={targeted}
            type="button"
            onClick={() => setTargeted(!targeted)}
            className="min-h-10 rounded-lg border bg-card px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:text-primary"
          >
            With targets only
          </button>
        }
      >
        {overview?.holdings_freshness === "STALE" && (
          <p
            role="status"
            className="mb-3 rounded-lg border border-warning/35 bg-warning/10 px-4 py-3 text-sm text-warning"
          >
            Holdings confirmation is stale
            {overview.holdings_age_days != null
              ? ` (${overview.holdings_age_days} days old)`
              : " (age unknown)"}
            . Weights use the most recently confirmed positions.
          </p>
        )}
        {overview?.snapshot?.completeness === "PARTIAL" && (
          <p
            role="status"
            className="mb-3 rounded-lg border border-warning/35 bg-warning/10 px-4 py-3 text-sm text-warning"
          >
            Holdings are partially confirmed. {overview.snapshot.reason}
          </p>
        )}
        {overview && overview.valuation_status !== "VALUED" && (
          <p
            role="status"
            className="mb-3 rounded-lg border border-warning/35 bg-warning/10 px-4 py-3 text-sm text-warning"
          >
            Current portfolio valuation is{" "}
            {statusLabel(overview.valuation_status)}. Some weights and gaps are
            unavailable.
          </p>
        )}
        <PortfolioTable
          controls={controls}
          columns={
            showScores
              ? allocationColumns
              : allocationColumns.filter((c) => c.group !== "score")
          }
          rows={
            targeted
              ? entries.filter((e) => e.row.target_weight != null)
              : entries
          }
          pinned="company"
          groups={[
            ["Allocation", undefined],
            ["Company scores", "score"],
          ]}
          searchLabel="Find a company"
          searchValues={({ row }) => [
            row.company.name,
            ...row.positions.map(({ ticker }) => ticker),
          ]}
          tableLabel="Company weights and scores"
          paginationLabel="companies"
          noMatches="No matching companies."
          empty="No company holdings or targets are available."
          renderRow={(entry, columns) => {
            const { row } = entry;
            const presence = entry.presence;
            const inlineSignal = !columns.some(({ id }) => id === "signal");
            return (
              <tr key={row.company.id} className="hover:bg-muted/20">
                <th
                  scope="row"
                  className="sticky left-0 z-[1] w-36 min-w-36 border-b bg-card px-2.5 py-2 text-left @min-[42rem]/portfolio-table:w-48 @min-[42rem]/portfolio-table:px-3"
                >
                  {onSelect ? (
                    <Button
                      variant="link"
                      size="sm"
                      className="block h-auto max-w-full truncate p-0 text-left font-semibold"
                      onClick={() => onSelect(row.company.id)}
                      aria-label={`Inspect ${row.company.name} decision context`}
                      title={row.company.name}
                    >
                      {row.company.name}
                    </Button>
                  ) : (
                    <span className="font-semibold">{row.company.name}</span>
                  )}
                  {presence && (
                    <StatusIndicator
                      className="mt-1 max-w-full text-[.7rem] font-normal"
                      label={presenceLabels[presence]}
                      status={presence === "HELD" ? "AVAILABLE" : presence}
                    />
                  )}
                </th>
                {columns.slice(1).map((column) => (
                  <td
                    key={column.id}
                    className="border-b px-2.5 py-2 text-right text-sm whitespace-nowrap tabular-nums @min-[42rem]/portfolio-table:px-3"
                  >
                    <AllocationCell
                      column={column}
                      entry={entry}
                      inlineSignal={inlineSignal}
                      onSelect={
                        onSelect ? () => onSelect(row.company.id) : undefined
                      }
                    />
                  </td>
                ))}
              </tr>
            );
          }}
        />
      </PageSection>
      {overview && <StandaloneAllocation overview={overview} />}
    </>
  );
}
