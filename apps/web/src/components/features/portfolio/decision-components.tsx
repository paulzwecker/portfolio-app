"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  EstimateMomentumSummary,
  Overview,
  RankingCurrent,
  RankingType,
  UniverseEstimateMomentumSummary,
  UniverseExecutionPaceSummary,
  UniverseModelOutputSummary,
  UniverseRankingSummary,
  UniverseScoreSummary,
} from "@/lib/domain-contracts";

export function readable(
  value: string | null | undefined,
  missing = "Unavailable",
) {
  return value ? value.replaceAll("_", " ") : missing;
}

export function rankingFor(
  rows: UniverseRankingSummary[] | undefined,
  companyId: string,
  type: RankingType,
): RankingCurrent | undefined {
  return rows
    ?.find((item) => item.company.id === companyId)
    ?.rankings.find((item) => item.definition.ranking_type === type);
}

export function momentumFor(
  rows: UniverseEstimateMomentumSummary[] | undefined,
  companyId: string,
): EstimateMomentumSummary | undefined {
  return rows?.find((item) => item.company.id === companyId)?.estimate_momentum;
}

function momentumLabel(signal: EstimateMomentumSummary | undefined) {
  if (!signal) return "Loading";
  if (signal.direction) return readable(signal.direction);
  return readable(signal.availability);
}

export function MomentumSummary({
  signal,
}: {
  signal: EstimateMomentumSummary | undefined;
}) {
  if (!signal)
    return (
      <div>
        <p className="font-medium">Estimate Momentum</p>
        <p className="mt-1 text-muted-foreground">Loading.</p>
      </div>
    );
  return (
    <div>
      <p className="font-medium">Estimate Momentum</p>
      <p className="mt-1">
        {momentumLabel(signal)} · {readable(signal.availability)}
      </p>
      <p className="mt-1 text-muted-foreground">
        {readable(signal.freshness)} · {readable(signal.data_quality)} ·{" "}
        {readable(signal.confidence_band)} confidence · {signal.coverage_count}/
        {signal.coverage_total} periods
      </p>
      <p className="mt-1 text-muted-foreground">
        {signal.latest_snapshot_date
          ? `Latest estimate ${signal.latest_snapshot_date}`
          : "No dated estimate observation"}
        {signal.reason ? ` · ${signal.reason}` : ""}
      </p>
    </div>
  );
}

export function DataQualityCard({
  overview,
  modelRows,
  scoreRows,
  momentumRows,
  paceRows,
  rankingRows,
}: {
  overview: Overview;
  modelRows: UniverseModelOutputSummary[] | undefined;
  scoreRows: UniverseScoreSummary[] | undefined;
  momentumRows: UniverseEstimateMomentumSummary[] | undefined;
  paceRows: UniverseExecutionPaceSummary[] | undefined;
  rankingRows: UniverseRankingSummary[] | undefined;
}) {
  const issues: { id: string; label: string; detail: string; href?: string }[] =
    [];
  for (const gap of overview.valuation_gaps) {
    issues.push({
      id: `valuation-${gap.identity}`,
      label: gap.identity,
      detail: readable(gap.reason),
    });
  }
  for (const row of overview.companies) {
    const href = `/portfolio/company/${row.company.id}`;
    if (row.allocation_status !== "VALUED") {
      issues.push({
        id: `allocation-${row.company.id}`,
        label: row.company.name,
        detail: `Allocation ${readable(row.allocation_status)}`,
        href,
      });
    }
    for (const position of row.positions) {
      if (
        position.price_freshness !== "FRESH" ||
        position.valuation_status !== "VALUED"
      ) {
        issues.push({
          id: `price-${position.listing_id}`,
          label: `${position.venue}:${position.ticker}`,
          detail: `${readable(position.price_freshness)} price · ${readable(position.valuation_status)}`,
          href,
        });
      }
    }
    const outputs = modelRows?.find(
      (item) => item.company.id === row.company.id,
    )?.outputs;
    if (
      outputs &&
      (outputs.status !== "AVAILABLE" ||
        outputs.models.some((model) => model.status !== "PUBLISHED"))
    ) {
      issues.push({
        id: `model-${row.company.id}`,
        label: row.company.name,
        detail: `Model outputs ${readable(outputs.status)}`,
        href,
      });
    }
    const currentScores = scoreRows?.find(
      (item) => item.company.id === row.company.id,
    )?.scores;
    const missingScores = currentScores
      ? currentScores.filter((score) => score.assessment?.status !== "ASSESSED")
      : Array.from({ length: 4 });
    if (scoreRows && missingScores.length > 0) {
      issues.push({
        id: `scores-${row.company.id}`,
        label: row.company.name,
        detail: `${missingScores.length} of 4 score dimensions missing or unavailable`,
        href,
      });
    }
    const momentum = momentumFor(momentumRows, row.company.id);
    if (
      momentum &&
      (momentum.freshness !== "FRESH" ||
        !["AVAILABLE", "DIRECTION_ONLY"].includes(momentum.availability))
    ) {
      issues.push({
        id: `momentum-${row.company.id}`,
        label: row.company.name,
        detail: `Estimate Momentum ${readable(momentum.availability)} · ${readable(momentum.freshness)}`,
        href,
      });
    }
    const pace = paceRows?.find(
      (item) => item.company.id === row.company.id,
    )?.decision;
    if (pace?.decision.decision_status === "REVIEW") {
      issues.push({
        id: `pace-${row.company.id}`,
        label: row.company.name,
        detail: `Execution Pace review · ${pace.decision.reason}`,
        href,
      });
    }
    const rank = rankingFor(rankingRows, row.company.id, "PORTFOLIO");
    if (rank?.entry && rank.entry.status !== "RANKED") {
      issues.push({
        id: `rank-${row.company.id}`,
        label: row.company.name,
        detail: `Portfolio Rank ${readable(rank.entry.status)} · ${rank.entry.reason}`,
        href,
      });
    }
  }
  for (const row of rankingRows ?? []) {
    if (row.company.lifecycle !== "WATCHLIST") continue;
    const href = `/portfolio/company/${row.company.id}`;
    const outputs = modelRows?.find(
      (item) => item.company.id === row.company.id,
    )?.outputs;
    if (
      outputs &&
      (outputs.status !== "AVAILABLE" ||
        outputs.models.some((model) => model.status !== "PUBLISHED"))
    ) {
      issues.push({
        id: `model-${row.company.id}`,
        label: row.company.name,
        detail: `Model outputs ${readable(outputs.status)}`,
        href,
      });
    }
    const currentScores = scoreRows?.find(
      (item) => item.company.id === row.company.id,
    )?.scores;
    const missingScores = currentScores
      ? currentScores.filter((score) => score.assessment?.status !== "ASSESSED")
      : Array.from({ length: 4 });
    if (scoreRows && missingScores.length > 0) {
      issues.push({
        id: `scores-${row.company.id}`,
        label: row.company.name,
        detail: `${missingScores.length} of 4 score dimensions missing or unavailable`,
        href,
      });
    }
    const momentum = momentumFor(momentumRows, row.company.id);
    if (
      momentum &&
      (momentum.freshness !== "FRESH" ||
        !["AVAILABLE", "DIRECTION_ONLY"].includes(momentum.availability))
    ) {
      issues.push({
        id: `momentum-${row.company.id}`,
        label: row.company.name,
        detail: `Estimate Momentum ${readable(momentum.availability)} · ${readable(momentum.freshness)}`,
        href,
      });
    }
    const rank = row.rankings.find(
      (item) => item.definition.ranking_type === "WATCHLIST",
    );
    if (rank?.entry && rank.entry.status !== "RANKED") {
      issues.push({
        id: `watchlist-rank-${row.company.id}`,
        label: row.company.name,
        detail: `Watchlist Rank ${readable(rank.entry.status)} · ${rank.entry.reason}`,
        href,
      });
    }
  }
  const uniqueIssues = [
    ...new Map(issues.map((issue) => [issue.id, issue])).values(),
  ].slice(0, 8);
  const stillLoading =
    !modelRows || !scoreRows || !momentumRows || !paceRows || !rankingRows;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Data and model checks</CardTitle>
        <p className="text-sm text-muted-foreground">
          Coverage blockers remain visible; missing inputs never become neutral
          signals or zero values.
        </p>
      </CardHeader>
      <CardContent>
        {uniqueIssues.length === 0 ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            {stillLoading
              ? "Checking current prices, model outputs, scores and decision inputs."
              : "No portfolio-specific coverage issues were returned by the loaded canonical summaries."}
          </p>
        ) : (
          <ul className="space-y-2">
            {uniqueIssues.map((issue) => (
              <li
                key={issue.id}
                className="flex flex-col gap-1 rounded-md border px-3 py-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
              >
                {issue.href ? (
                  <Link
                    href={issue.href}
                    className="text-sm font-medium hover:text-primary"
                  >
                    {issue.label}
                  </Link>
                ) : (
                  <span className="text-sm font-medium">{issue.label}</span>
                )}
                <span className="text-xs text-muted-foreground sm:text-right">
                  {issue.detail}
                </span>
              </li>
            ))}
          </ul>
        )}
        {overview.snapshot?.completeness === "PARTIAL" && (
          <p className="mt-3 rounded-md bg-amber-50 p-3 text-xs leading-5 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
            Holdings snapshot is partial: {overview.snapshot.reason}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function ReviewAction({
  title,
  description,
  label,
  reason,
  onReason,
  pending,
  error,
  onSubmit,
  buttonLabel,
  disabled = false,
  disabledReason,
}: {
  title: string;
  description: string;
  label: string;
  reason: string;
  onReason: (reason: string) => void;
  pending: boolean;
  error: string;
  onSubmit: () => void;
  buttonLabel: string;
  disabled?: boolean;
  disabledReason?: string;
}) {
  return (
    <div className="rounded-lg border p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        {description}
      </p>
      <label className="mt-3 block text-xs font-medium">
        {label}
        <input
          value={reason}
          onChange={(event) => onReason(event.target.value)}
          maxLength={1000}
          className="mt-1.5 block h-10 w-full rounded-md border bg-background px-3 text-sm"
        />
      </label>
      <Button
        type="button"
        className="mt-3 w-full sm:w-auto"
        variant="outline"
        onClick={onSubmit}
        disabled={pending || !reason.trim() || disabled}
      >
        {pending ? "Recording…" : buttonLabel}
      </Button>
      {disabled && disabledReason && (
        <p className="mt-2 text-xs text-warning">{disabledReason}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
