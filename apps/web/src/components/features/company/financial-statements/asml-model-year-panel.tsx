"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChartAxes, chartBounds } from "@/components/app/chart-axes";
import { ChartContainer } from "@/components/app/chart-container";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import {
  DraftScenarioSwitch,
  ForecastYear,
} from "@/components/features/modeling/assumption-editor-controls";
import { useChartWidth } from "@/hooks/use-chart-width";
import { useResearch } from "@/hooks/use-research";
import { dateOnly, formatNumber } from "@/lib/display";
import { isFinancialModels, type DcfScenario } from "@/lib/domain-contracts";
import {
  dcfAssumptionLabels,
  modelAssumptionWhatIfHref,
} from "../model-evidence-review-link";
import {
  acceptedAsmlModel,
  asmlModelProgression,
} from "./asml-model-progression";

export function AsmlModelYearPanel({
  companyId,
  listingId,
  modelId,
  revisionId,
  metric,
  title,
}: {
  companyId: string;
  listingId?: string | null;
  modelId?: string | null;
  revisionId?: string | null;
  metric: string;
  title: string;
}) {
  const search = useSearchParams();
  const [scenario, setScenario] = useState<DcfScenario>("BASE");
  const [selectedYear, setSelectedYear] = useState(1);
  const { containerRef, width } = useChartWidth();
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-models`,
    isFinancialModels,
  );
  if (!state.data) return <PendingOrError {...state} />;

  const model = acceptedAsmlModel(state.data, {
    companyId,
    listingId,
    modelId,
    revisionId,
  });
  const progression = model && asmlModelProgression(model, metric, scenario);
  if (!model || !progression)
    return (
      <EmptyState
        title="Model trajectory unavailable"
        description="This metric needs a current accepted EUR model for the selected ASML Amsterdam listing."
      />
    );

  const { points, unit } = progression;
  const start = points[0].year;
  const end = points.at(-1)!.year;
  const selected =
    points.find((point) => point.year === selectedYear) ?? points[0];
  const selectedIndex = points.indexOf(selected);
  const height = 200;
  const left = 54;
  const right = 24;
  const top = 29;
  const bottom = 32;
  const { low, high } = chartBounds(points.map((point) => Number(point.value)));
  const x = (year: number) =>
    left +
    (end === start ? 0.5 : (year - start) / (end - start)) *
      (width - left - right);
  const y = (value: string) =>
    top + ((high - Number(value)) / (high - low)) * (height - top - bottom);
  const tickStride = width < 500 && points.length > 5 ? 2 : 1;
  const periodTicks = points.flatMap(({ year }, index) =>
    index === 0 ||
    index === points.length - 1 ||
    (index % tickStride === 0 && end - year >= tickStride)
      ? [{ time: year, label: `Year ${year}`, alignedAt: x(year) }]
      : [],
  );
  const path = points
    .map((point, index) => {
      const startSegment =
        index === 0 || point.year !== points[index - 1].year + 1;
      return `${startSegment ? "M" : "L"} ${x(point.year)} ${y(point.value)}`;
    })
    .join(" ");
  const revision = model.current_revision;
  const assumption = progression.assumption;
  const formatValue = (value: string) =>
    `${formatNumber(value, 3)}${unit === "%" ? "%" : ` ${unit}`}`;

  return (
    <ChartContainer
      title={progression.label || title}
      description="Accepted model years. This revision has no issuer fiscal-year mapping."
      className="rounded-none border-0 p-0 shadow-none sm:p-0"
      source={
        <div className="space-y-1">
          <p>Revision {revision.revision_number} · ASML · Amsterdam · EUR</p>
          <p>
            {revision.effective_at
              ? `Effective ${dateOnly(revision.effective_at.slice(0, 10))}`
              : `Recorded ${dateOnly(revision.recorded_at.slice(0, 10))}`}
          </p>
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          {progression.basis}
        </p>
        <DraftScenarioSwitch
          label="Accepted model scenario"
          value={scenario}
          onChange={setScenario}
        />
      </div>
      <div ref={containerRef} className="min-w-0">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full cursor-crosshair touch-pan-y rounded-md focus-visible:outline-2 focus-visible:outline-ring"
          tabIndex={0}
          role="slider"
          aria-label={`Inspect modeled ${progression.label.toLowerCase()} by year`}
          aria-valuemin={start}
          aria-valuemax={end}
          aria-valuenow={selected.year}
          aria-valuetext={`Year ${selected.year}, ${formatValue(selected.value)}`}
          onKeyDown={(event) => {
            const step =
              event.key === "ArrowRight" || event.key === "ArrowUp"
                ? 1
                : event.key === "ArrowLeft" || event.key === "ArrowDown"
                  ? -1
                  : 0;
            const index =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? points.length - 1
                  : step
                    ? Math.min(
                        points.length - 1,
                        Math.max(0, selectedIndex + step),
                      )
                    : null;
            if (index === null) return;
            event.preventDefault();
            setSelectedYear(points[index].year);
          }}
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const location =
              ((event.clientX - bounds.left) / bounds.width) * width;
            const closest = points.reduce((nearest, point) =>
              Math.abs(x(point.year) - location) <
              Math.abs(x(nearest.year) - location)
                ? point
                : nearest,
            );
            setSelectedYear(closest.year);
          }}
        >
          <ChartAxes
            width={width}
            height={height}
            left={left}
            right={right}
            top={top}
            bottom={bottom}
            low={low}
            high={high}
            start={start}
            end={end}
            unit={unit}
            periodTicks={periodTicks}
          />
          <line
            x1={x(selected.year)}
            x2={x(selected.year)}
            y1={top}
            y2={height - bottom}
            stroke="var(--muted-foreground)"
            strokeDasharray="2 4"
          />
          <path
            d={path}
            fill="none"
            stroke="var(--chart-5)"
            strokeWidth="2.5"
            strokeDasharray="9 4"
          />
          {points.map((point) => (
            <circle
              key={point.year}
              cx={x(point.year)}
              cy={y(point.value)}
              r={point.year === selected.year ? 4.5 : 3}
              fill={
                point.year === selected.year ? "var(--chart-5)" : "var(--card)"
              }
              stroke="var(--chart-5)"
              strokeWidth="2"
            />
          ))}
        </svg>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-y py-2">
        <ForecastYear
          value={selected.year}
          years={points.map((point) => point.year)}
          onChange={setSelectedYear}
        />
        <p className="text-sm font-semibold tabular-nums">
          {formatValue(selected.value)}
        </p>
        {assumption && (
          <Link
            href={modelAssumptionWhatIfHref(
              companyId,
              {
                modelId: model.id,
                listingId: model.valuation_listing.id,
                revisionId: revision.id,
                scenario,
                year: selected.year,
                field: assumption,
              },
              search,
            )}
            className="text-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            Test {dcfAssumptionLabels[assumption].toLowerCase()}
          </Link>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-center text-xs tabular-nums">
          <caption className="sr-only">
            {progression.label} by model year
          </caption>
          <thead>
            <tr>
              <th scope="col" className="px-2 py-2 text-left">
                Model
              </th>
              {points.map(({ year }) => (
                <th scope="col" key={year} className="px-2 font-medium">
                  <button
                    type="button"
                    aria-current={year === selected.year ? "true" : undefined}
                    className="min-h-10 rounded px-2 focus-visible:outline-2 aria-[current=true]:bg-primary/10"
                    onClick={() => setSelectedYear(year)}
                  >
                    Year {year}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t">
              <th
                scope="row"
                className="px-2 py-2 text-left font-medium capitalize"
              >
                {scenario.toLowerCase()}
              </th>
              {points.map(({ year, value }) => (
                <td
                  key={year}
                  className={
                    year === selected.year ? "bg-primary/10" : undefined
                  }
                >
                  {formatValue(value)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </ChartContainer>
  );
}
