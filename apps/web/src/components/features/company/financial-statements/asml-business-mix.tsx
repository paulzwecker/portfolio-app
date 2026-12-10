"use client";

import { useState } from "react";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isModelInputEvidenceList,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { AsmlIssuerDisclosures } from "./asml-issuer-disclosures";
import { AsmlMixComparison, type AsmlMixPeriod } from "./asml-mix-comparison";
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
  const byPeriod = new Map<string, AsmlMixPeriod & { asOf: string }>();
  for (const rows of bySource.values()) {
    const first = rows[0];
    const slices: AsmlMixPeriod["slices"] = [];
    let issues = 0;
    for (const [id, label] of labels) {
      const observed = rows.filter((entry) => entry.metric === id);
      if (!observed.length) continue;
      const share = Number(observed[0].value);
      if (
        !Number.isFinite(share) ||
        share < 0 ||
        share > 100 ||
        observed.some(
          (entry) => !entry.value.trim() || Number(entry.value) !== share,
        )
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

export function AsmlBusinessMix({
  companyId,
  financialsHref,
}: {
  companyId: string;
  financialsHref: string;
}) {
  const [dimension, setDimension] = useState<Dimension | "revenue">("revenue");
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    dimension !== "revenue",
  );
  const periods =
    dimension === "revenue" ? [] : asmlMixPeriods(state.data ?? [], dimension);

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
      ) : state.error || !state.data ? (
        <div className="rounded-xl border bg-card p-4 sm:p-5">
          <PendingOrError error={state.error} retry={state.retry} />
        </div>
      ) : periods.some((period) => period.slices.length > 0) ? (
        <AsmlMixComparison
          key={dimension}
          title={dimensions[dimension].label}
          basis={`Quarterly · ${dimensions[dimension].basis}`}
          sourceTitle="ASML presentation"
          periods={[...periods].reverse()}
          categories={dimensions[dimension].metrics.map(([id, label]) => ({
            id,
            label,
            href: `${financialsHref}&metric=${encodeURIComponent(id)}&metricPeriod=quarterly`,
          }))}
        />
      ) : (
        <EmptyState
          title="No comparable reported breakdown"
          description={
            periods.some((period) => period.issues > 0)
              ? "The latest sources contain conflicting or invalid shares."
              : undefined
          }
        />
      )}
    </section>
  );
}
