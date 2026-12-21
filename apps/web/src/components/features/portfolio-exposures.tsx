"use client";

import { useId, useRef, useState } from "react";
import { usePortfolioSession } from "./portfolio/portfolio-session";
import { ChevronRight } from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { PageSection } from "@/components/app/page-section";
import { SourceReference } from "@/components/app/source-reference";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency, formatPercent } from "@/lib/display";
import type { Overview } from "@/lib/domain-contracts";
import {
  isPortfolioExposures,
  type ExposureBreakdown,
} from "@/lib/portfolio-exposures";

import { MaskedValue } from "@/components/app/masked-value";
import type { VisitorSummary } from "@/lib/visitor-portfolio";
import { fraction } from "./portfolio/visitor/data";

type Contributor = ExposureBreakdown["slices"][number]["contributors"][number];
type Slice = {
  label: string;
  unknown: boolean;
  weight: number;
  value?: number;
  contributors: (Partial<Contributor> & Pick<Contributor, "ticker">)[];
};
type Breakdown = {
  slices: Slice[];
  coverage?: number;
  total_value?: number;
  unvalued_count?: number;
};
function publishedSlices(rows: VisitorSummary["country"]): Breakdown {
  return {
    slices: rows.flatMap((r) =>
      r.weight === null
        ? []
        : [
            {
              label: r.label,
              weight: Number(fraction(r.weight)),
              unknown: r.label === "Unknown",
              contributors: r.tickers.map((ticker) => ({ ticker })),
            },
          ],
    ),
  };
}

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
  data: Breakdown;
  currency?: string;
}) {
  const [detailLabel, setDetailLabel] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const detail = data.slices.find((slice) => slice.label === detailLabel);
  const arcs = segments(data.slices);
  const visible = expanded
    ? arcs
    : arcs.filter(({ slice }, index) => index < 4 || slice.unknown);

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">{description}</p>
      {(data.total_value != null && data.total_value <= 0) || !arcs.length ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          Exposure is unavailable until holdings have market values.
        </p>
      ) : (
        <div className="grid items-center gap-5 @min-[38rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] @min-[38rem]:gap-8">
          <div className="relative mx-auto aspect-square w-full max-w-72 @min-[38rem]:max-w-80">
            <svg viewBox="0 0 120 120" className="size-full" aria-hidden="true">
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
                    {slice.label + " · " + percentage(slice.weight)}
                  </title>
                </circle>
              ))}
            </svg>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
            >
              <span className="text-3xl font-semibold tracking-tight tabular-nums">
                {data.coverage != null
                  ? percentage(data.coverage)
                  : data.slices.length}
              </span>
              <span className="text-xs text-muted-foreground">
                {data.coverage != null
                  ? "of valued holdings mapped"
                  : "exposures"}
              </span>
            </div>
            <span className="sr-only">
              {data.coverage != null &&
                percentage(data.coverage) + " of valued holdings covered."}
            </span>
          </div>
          <div className="min-w-0">
            <ul aria-label={`${title} breakdown`} className="divide-y border-y">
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
                {expanded ? "Show fewer" : `Show all ${arcs.length} categories`}
              </button>
            )}
          </div>
        </div>
      )}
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
                  Attributed value {currency && "· " + currency}
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {currency && detail.value != null ? (
                    formatCurrency(String(detail.value), currency)
                  ) : (
                    <MaskedValue />
                  )}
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
                        {holding.weight != null && percentage(holding.weight)}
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
    </>
  );
}

const exposureViews = [
  { id: "country", label: "Revenue by country" },
  { id: "technology", label: "Primary business exposure" },
  { id: "product", label: "Revenue by product" },
] as const;

export function PortfolioExposures({
  overview,
  summary,
}:
  | { overview: Overview; summary?: never }
  | { summary: VisitorSummary; overview?: never }) {
  const exposures = overview?.exposures;
  const currency = overview?.valuation_currency;
  const [selected, setSelected] = usePortfolioSession(
    `portfolio:exposure:${overview?.portfolio.id ?? "publication"}:tab`,
    0,
  );
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const view = exposureViews[selected];
  const data: Breakdown | null =
    summary && view.id !== "product"
      ? publishedSlices(summary[view.id])
      : isPortfolioExposures(exposures) && view.id !== "product"
        ? exposures[view.id]
        : null;

  return (
    <PageSection
      title="Portfolio exposure"
      description="Share of invested market value, excluding cash."
    >
      <Card className="@container">
        <div
          role="tablist"
          aria-label="Portfolio exposure views"
          className="grid grid-cols-3 border-b px-1 sm:flex sm:px-4"
        >
          {exposureViews.map((item, index) => (
            <button
              key={item.id}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              id={`${id}-${item.id}`}
              type="button"
              role="tab"
              aria-controls={`${id}-panel`}
              aria-selected={index === selected}
              tabIndex={index === selected ? 0 : -1}
              onClick={() => setSelected(index)}
              onKeyDown={(event) => {
                const count = exposureViews.length;
                const next = {
                  ArrowLeft: (index + count - 1) % count,
                  ArrowRight: (index + 1) % count,
                  Home: 0,
                  End: count - 1,
                }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                setSelected(next);
                tabs.current[next]?.focus();
              }}
              className="min-w-0 border-b-2 border-transparent px-1.5 py-3 text-sm font-medium leading-tight text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-selected:border-primary aria-selected:text-primary sm:px-4"
            >
              {item.label}
            </button>
          ))}
        </div>
        <CardContent
          id={`${id}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-${view.id}`}
          tabIndex={0}
          className="pt-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          {view.id === "product" ? (
            <div className="space-y-2">
              <Badge variant="outline">Soon to monitor</Badge>
              <p className="text-sm text-muted-foreground">
                Portfolio exposure to the products and services companies sell
                will be available once their revenue disclosures are reviewed.
              </p>
            </div>
          ) : data ? (
            <>
              <ExposureChart
                key={view.id}
                title={view.label}
                description={
                  view.id === "country"
                    ? "Country shares based on issuer-reported revenue geography."
                    : "Each company’s primary business, weighted by position value."
                }
                data={data}
                currency={currency}
              />
              {data.unvalued_count != null && data.unvalued_count > 0 && (
                <p className="mt-4 text-sm text-muted-foreground">
                  Market value unavailable for {data.unvalued_count}{" "}
                  {data.unvalued_count === 1 ? "holding" : "holdings"}. The
                  chart covers valued holdings only.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {overview?.snapshot?.completeness === "COMPLETE"
                ? "Country and primary business exposure data is unavailable."
                : "Portfolio exposure requires a complete holdings snapshot."}
            </p>
          )}
        </CardContent>
      </Card>
    </PageSection>
  );
}
