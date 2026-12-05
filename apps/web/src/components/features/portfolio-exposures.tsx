"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { PageSection } from "@/components/app/page-section";
import { SourceReference } from "@/components/app/source-reference";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatCurrency, formatPercent } from "@/lib/display";
import type { Overview } from "@/lib/domain-contracts";
import {
  isPortfolioExposures,
  type ExposureBreakdown,
} from "@/lib/portfolio-exposures";

type Slice = ExposureBreakdown["slices"][number];

const colors = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "color-mix(in oklch, var(--chart-3), var(--chart-4))",
  "color-mix(in oklch, var(--chart-2) 60%, var(--foreground))",
  "color-mix(in oklch, var(--chart-5), var(--chart-1))",
];

function percentage(value: number) {
  return value > 0 && value < 0.001 ? "<0.1%" : formatPercent(String(value), 1);
}

function segments(slices: Slice[]) {
  let start = 0;
  return slices.map((slice, index) => {
    const offset = start;
    start += slice.weight;
    return {
      slice,
      offset,
      color: slice.unknown
        ? "var(--muted-foreground)"
        : colors[index % colors.length],
    };
  });
}

function ExposureChart({
  title,
  description,
  data,
  currency,
}: {
  title: string;
  description: string;
  data: ExposureBreakdown;
  currency: string;
}) {
  const [detailLabel, setDetailLabel] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const detail = data.slices.find((slice) => slice.label === detailLabel);
  const arcs = segments(data.slices);
  const visible = expanded
    ? arcs
    : arcs.filter(({ slice }, index) => index < 4 || slice.unknown);

  return (
    <Card className="@container">
      <CardHeader>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardHeader>
      <CardContent>
        {data.total_value <= 0 || !arcs.length ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Exposure is unavailable until holdings have market values.
          </p>
        ) : (
          <div className="grid items-start gap-3 @min-[26rem]:grid-cols-[minmax(8rem,0.65fr)_minmax(0,1.35fr)]">
            <div className="relative mx-auto aspect-square w-36 max-w-full self-start">
              <svg
                viewBox="0 0 120 120"
                className="size-full"
                aria-hidden="true"
              >
                {arcs.map(({ slice, offset, color }) => (
                  <circle
                    key={slice.label}
                    cx="60"
                    cy="60"
                    r="48"
                    pathLength="1"
                    fill="none"
                    stroke={color}
                    strokeWidth="18"
                    strokeDasharray={`${slice.weight} 1`}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 60 60)"
                    className="cursor-pointer hover:opacity-80"
                    onClick={() => setDetailLabel(slice.label)}
                  >
                    <title>
                      {slice.label} · {percentage(slice.weight)}
                    </title>
                  </circle>
                ))}
              </svg>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
              >
                <span className="text-xl font-semibold tracking-tight tabular-nums">
                  {percentage(data.coverage)}
                </span>
                <span className="text-xs text-muted-foreground">covered</span>
              </div>
              <span className="sr-only">
                {percentage(data.coverage)} of valued holdings covered.
              </span>
            </div>
            <div className="min-w-0">
              <ul
                aria-label={`${title} breakdown`}
                className="divide-y border-y"
              >
                {visible.map(({ slice, color }) => (
                  <li key={slice.label}>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={`${slice.label}, ${percentage(slice.weight)} of valued holdings. View contributors`}
                      onClick={() => setDetailLabel(slice.label)}
                      className="flex min-h-10 w-full items-center gap-2 rounded-sm py-1.5 text-left text-sm hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span className="min-w-0 flex-1 break-words">
                        {slice.label}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {percentage(slice.weight)}
                      </span>
                      <ChevronRight
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
              {(expanded || visible.length < arcs.length) && (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                  className="mt-1 min-h-9 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {expanded
                    ? "Show fewer"
                    : `Show all ${arcs.length} categories`}
                </button>
              )}
            </div>
          </div>
        )}
      </CardContent>
      <DetailDrawer
        open={Boolean(detail)}
        onOpenChange={() => setDetailLabel(null)}
        title={detail?.label ?? title}
        description={title}
      >
        {detail && (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted/50 p-3">
              <div>
                <dt className="text-xs text-muted-foreground">
                  Share of valued holdings
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {percentage(detail.weight)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  Attributed value · {currency}
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {formatCurrency(String(detail.value), currency)}
                </dd>
              </div>
            </dl>
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold">Contributing holdings</h3>
                <span className="text-right text-xs text-muted-foreground">
                  Share of valued holdings
                </span>
              </div>
              <ul className="mt-2 divide-y border-y">
                {detail.contributors.map((holding, index) => (
                  <li
                    key={`${holding.ticker}-${index}`}
                    className="space-y-1 py-3 text-sm"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 break-words font-medium">
                        {holding.name}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          {holding.ticker}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {percentage(holding.weight)}
                      </span>
                    </div>
                    {holding.holding_share != null && (
                      <p className="text-sm">
                        {percentage(holding.holding_share)} of the reported
                        revenue measure
                      </p>
                    )}
                    {holding.basis && (
                      <p className="text-muted-foreground">{holding.basis}</p>
                    )}
                    {(holding.source_url || holding.source_label) && (
                      <SourceReference
                        href={holding.source_url}
                        label={holding.source_label ?? "Issuer disclosure"}
                        reference={holding.period}
                        className="max-w-full"
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </DetailDrawer>
    </Card>
  );
}

export function PortfolioExposures({ overview }: { overview: Overview }) {
  const { exposures, valuation_currency: currency } = overview;
  return (
    <PageSection
      title="Portfolio exposure"
      description="Share of invested market value, excluding cash."
      contentClassName="grid gap-3 xl:grid-cols-2"
    >
      {isPortfolioExposures(exposures) ? (
        <>
          <ExposureChart
            title="Revenue by country"
            description="Country shares based on issuer-reported revenue geography."
            data={exposures.country}
            currency={currency}
          />
          <ExposureChart
            title="Primary business exposure"
            description="Each company’s primary business, weighted by position value."
            data={exposures.technology}
            currency={currency}
          />
          {exposures.country.unvalued_count > 0 && (
            <p className="text-sm text-muted-foreground xl:col-span-2">
              Market value unavailable for {exposures.country.unvalued_count}{" "}
              {exposures.country.unvalued_count === 1 ? "holding" : "holdings"}.
              The charts cover valued holdings only.
            </p>
          )}
        </>
      ) : (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground xl:col-span-2">
          {overview.snapshot?.completeness === "COMPLETE"
            ? "Country and primary business exposure data is unavailable."
            : "Portfolio exposure requires a complete holdings snapshot."}
        </p>
      )}
      <Card className="xl:col-span-2">
        <CardHeader>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="text-base font-semibold">Revenue by product</h3>
            <Badge variant="outline">Soon to monitor</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Portfolio exposure to the products and services companies sell will
            be available once their revenue disclosures are reviewed.
          </p>
        </CardHeader>
      </Card>
    </PageSection>
  );
}
