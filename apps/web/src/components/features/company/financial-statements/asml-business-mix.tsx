"use client";

import { useState } from "react";
import Link from "next/link";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { dateOnly, formatNumber } from "@/lib/display";
import {
  isModelInputEvidenceList,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { AsmlIssuerDisclosures } from "./asml-issuer-disclosures";
import { evidenceCadence } from "./metric-outlook";

const dimensions = {
  technology: {
    label: "Technology",
    basis: "Issuer-reported share of net system sales",
    metrics: [
      ["asml.euv_share", "EUV"],
      ["asml.arfi_share", "ArF immersion"],
      ["asml.arf_dry_share", "ArF dry"],
      ["asml.krf_share", "KrF"],
      ["asml.i_line_share", "I-line"],
      ["asml.metrology_inspection_share", "Metrology and inspection"],
    ],
  },
  endMarket: {
    label: "End market",
    basis: "Issuer-reported share of net system sales",
    metrics: [
      ["asml.logic_share", "Logic"],
      ["asml.memory_share", "Memory"],
    ],
  },
  shipTo: {
    label: "Shipment destination",
    basis: "Issuer-reported ship-to share of net system sales",
    metrics: [
      ["asml.ship_to_south_korea_share", "South Korea"],
      ["asml.ship_to_taiwan_share", "Taiwan"],
      ["asml.ship_to_china_share", "Mainland China"],
      ["asml.ship_to_us_share", "United States"],
      ["asml.ship_to_japan_share", "Japan"],
      ["asml.ship_to_rest_of_asia_share", "Rest of Asia"],
    ],
  },
} as const;

type Dimension = keyof typeof dimensions;
type MixSlice = { id: string; label: string; share: number };
type MixPeriod = {
  end: string;
  period: string;
  asOf: string;
  source: string;
  slices: MixSlice[];
  issues: number;
};

/** Combine observations only when they were published together on the same basis. */
export function asmlMixPeriods(
  observations: ModelInputEvidence[],
  dimension: Dimension,
) {
  const { basis, metrics } = dimensions[dimension];
  const labels = new Map<string, string>(metrics);
  const bySource = new Map<string, ModelInputEvidence[]>();
  for (const row of observations) {
    if (
      row.kind !== "REPORTED_ACTUAL" ||
      !labels.has(row.metric) ||
      row.unit !== "%" ||
      row.basis !== basis ||
      evidenceCadence(row.fiscal_period) !== "quarterly" ||
      !/^ASML(?: Holding N\.V\.)?$/i.test(row.publisher) ||
      !/^https:\/\//.test(row.source_url) ||
      /quarantin/i.test(row.locator)
    )
      continue;
    const key = JSON.stringify([
      row.period_end,
      row.fiscal_period,
      row.as_of,
      row.source_url,
    ]);
    const entries = bySource.get(key) ?? [];
    entries.push(row);
    bySource.set(key, entries);
  }
  const byPeriod = new Map<string, MixPeriod>();
  for (const rows of bySource.values()) {
    const first = rows[0];
    const slices: MixSlice[] = [];
    let issues = 0;
    for (const [id, label] of labels) {
      const observed = rows.filter((entry) => entry.metric === id);
      if (!observed.length) continue;
      const share = Number(observed[0].value);
      if (
        !observed[0].value.trim() ||
        !Number.isFinite(share) ||
        share < 0 ||
        share > 100 ||
        observed.some((entry) => Number(entry.value) !== share)
      ) {
        issues += 1;
        continue;
      }
      slices.push({ id, label, share });
    }
    const period = {
      end: first.period_end,
      period: first.fiscal_period,
      asOf: first.as_of,
      source: first.source_url,
      slices: slices.sort((a, b) => b.share - a.share),
      issues,
    };
    const current = byPeriod.get(period.end);
    if (
      !current ||
      period.asOf > current.asOf ||
      (period.asOf === current.asOf &&
        period.source !== current.source &&
        period.slices.length > current.slices.length)
    )
      byPeriod.set(period.end, period);
  }
  return [...byPeriod.values()].sort((a, b) => b.end.localeCompare(a.end));
}

function Bars({
  period,
  financialsHref,
}: {
  period: MixPeriod;
  financialsHref: string;
}) {
  const covered = period.slices.reduce((sum, slice) => sum + slice.share, 0);
  return (
    <>
      <ul className="space-y-3" aria-label="Share of net system sales">
        {period.slices.map((slice) => (
          <li key={slice.id}>
            <Link
              href={`${financialsHref}&metric=${encodeURIComponent(slice.id)}&metricPeriod=quarterly`}
              className="block rounded-md py-1 focus-visible:outline-2 focus-visible:outline-ring"
              aria-label={`View ${slice.label} historical trend, ${formatNumber(String(slice.share), 1)}% of net system sales`}
            >
              <span className="flex items-baseline justify-between gap-3 text-sm hover:text-primary">
                <span>{slice.label}</span>
                <span className="font-semibold tabular-nums">
                  {formatNumber(String(slice.share), 1)}%
                </span>
              </span>
              <span
                aria-hidden="true"
                className="mt-1.5 block h-1.5 rounded-full bg-muted"
              >
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${slice.share}%` }}
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs leading-5 text-muted-foreground">
        The stored categories cover {formatNumber(String(covered), 1)}% of net
        system sales. Issuer shares may be rounded.
        {period.issues > 0 &&
          ` ${period.issues} categories have conflicting or invalid figures.`}
      </p>
      <a
        href={period.source}
        target="_blank"
        rel="noreferrer"
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        ASML presentation · {dateOnly(period.asOf)}
      </a>
    </>
  );
}

export function AsmlBusinessMix({
  companyId,
  financialsHref,
}: {
  companyId: string;
  financialsHref: string;
}) {
  const [dimension, setDimension] = useState<Dimension | "revenue">("revenue");
  const [periodEnd, setPeriodEnd] = useState("");
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    dimension !== "revenue",
  );
  const periods =
    dimension === "revenue" ? [] : asmlMixPeriods(state.data ?? [], dimension);
  const period = periods.find((entry) => entry.end === periodEnd) ?? periods[0];

  return (
    <section
      id="business-mix"
      aria-labelledby="business-mix-title"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2
          id="business-mix-title"
          className="text-xl font-semibold tracking-tight"
        >
          Business mix
        </h2>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Breakdown
          <select
            value={dimension}
            className="min-h-11 rounded-lg border bg-card px-3 text-sm text-foreground"
            onChange={(event) => {
              const next = event.target.value;
              if (next === "revenue" || Object.hasOwn(dimensions, next)) {
                setDimension(next as Dimension | "revenue");
                setPeriodEnd("");
              }
            }}
          >
            <option value="revenue">Revenue geography</option>
            {Object.entries(dimensions).map(([id, value]) => (
              <option key={id} value={id}>
                {value.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {dimension === "revenue" ? (
        <AsmlIssuerDisclosures />
      ) : (
        <section
          className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
          aria-label={dimensions[dimension].label}
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-semibold">{dimensions[dimension].label}</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Quarterly share of net system sales
              </p>
            </div>
            {period && (
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                Reported period
                <select
                  value={period.end}
                  onChange={(event) => setPeriodEnd(event.target.value)}
                  className="min-h-11 rounded-lg border bg-background px-3 text-sm text-foreground"
                >
                  {periods.map((entry) => (
                    <option key={entry.end} value={entry.end}>
                      {entry.period}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {state.error || !state.data ? (
            <PendingOrError error={state.error} retry={state.retry} />
          ) : period?.slices.length ? (
            <Bars period={period} financialsHref={financialsHref} />
          ) : (
            <EmptyState
              title="No comparable reported breakdown"
              description={
                period?.issues
                  ? "The selected source contains conflicting or invalid shares."
                  : undefined
              }
            />
          )}
        </section>
      )}
    </section>
  );
}
