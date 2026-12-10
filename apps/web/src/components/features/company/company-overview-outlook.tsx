"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyFinancialStatements,
  isModelInputEvidenceList,
} from "@/lib/domain-contracts";
import {
  asmlGuidanceBounds,
  asmlMetricData,
} from "./financial-statements/asml-metric-data";
import { useAsmlCalendarOverlay } from "./financial-statements/use-asml-calendar-overlay";
import { MetricHistoryChart } from "./metric-history-chart";

const overviewKinds = new Set(["actual", "guidance", "consensus", "model"]);

export function CompanyOverviewOutlook({
  companyId,
  listingId,
  modelId,
  financialsHref,
}: {
  companyId: string;
  listingId: string;
  modelId?: string | null;
  financialsHref: string;
}) {
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const companyPath = `companies/${encodeURIComponent(companyId)}`;
  const evidence = useResearch(
    `${companyPath}/model-input-evidence`,
    isModelInputEvidenceList,
  );
  const statements = useResearch(
    `${companyPath}/financial-statements?period_type=ANNUAL&period_limit=8`,
    isCompanyFinancialStatements,
  );
  const annualStatements =
    statements.data?.company_id === companyId &&
    statements.data.period_type === "ANNUAL"
      ? statements.data
      : undefined;
  const evidenceRows = evidence.data ?? [];
  const { data, alignment } = useAsmlCalendarOverlay({
    companyId,
    listingId,
    modelId,
    metric: "revenue",
    cadence: "annual",
    data: asmlMetricData("revenue", "annual", evidenceRows, annualStatements),
    evidence: evidenceRows,
  });

  const latestActual = data.series
    .flatMap((line) =>
      line.kind === "actual" ? line.points.map((point) => point.periodEnd) : [],
    )
    .sort()
    .at(-1);
  if (!latestActual) return null;

  const latestYear = Number(latestActual.slice(0, 4));
  const firstYear = `${latestYear - 2}-01-01`;
  const lastYear = `${latestYear + 4}-12-31`;
  const series = data.series
    .filter((line) => overviewKinds.has(line.kind))
    .flatMap((line) => {
      const points = line.points.filter(
        (point) => point.periodEnd >= firstYear && point.periodEnd <= lastYear,
      );
      return points.length ? [{ ...line, points }] : [];
    });
  if (
    !series.some(
      (line) =>
        line.kind !== "actual" &&
        line.points.some((point) => point.periodEnd > latestActual),
    )
  )
    return null;

  const points = series.flatMap((line) => line.points);
  const selectedDate =
    pickedDate && points.some((point) => point.periodEnd === pickedDate)
      ? pickedDate
      : latestActual;
  const values = new Map(points.map((point) => [point.id, point.value]));
  const guidanceRanges = asmlGuidanceBounds(
    data.observations.filter((row) => values.has(row.id)),
  ).map(({ low, high }) => ({
    periodEnd: low.periodEnd,
    low: values.get(low.id)!,
    high: values.get(high.id)!,
  }));
  const financials = new URL(financialsHref, "https://portfolio.internal");
  financials.searchParams.set("metric", "revenue");
  financials.searchParams.set("metricPeriod", "annual");
  financials.searchParams.set("metricDate", selectedDate);
  if (alignment) {
    financials.searchParams.set("assumedModelYear1", String(alignment.year));
    financials.searchParams.set("assumedModelRevision", alignment.revisionId);
  }
  return (
    <MetricHistoryChart
      title="Net sales outlook"
      description={
        alignment ? `Model Year 1 assumed FY${alignment.year}` : undefined
      }
      action={
        <Link
          href={financials.pathname + financials.search + financials.hash}
          className="inline-flex min-h-9 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
        >
          Explore Financials{" "}
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      }
      unit={data.unit}
      cadence="annual"
      series={series}
      guidanceRanges={guidanceRanges}
      periodSelection={{
        periodEnd: selectedDate,
        onSelect: setPickedDate,
      }}
    />
  );
}
