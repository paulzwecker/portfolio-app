"use client";

import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import {
  isFinancialModels,
  type DcfScenario,
  type FinancialModel,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { shiftDecimal } from "@/lib/model-decimal";
import {
  modelAssumptionWhatIfHref,
  type DcfAssumption,
} from "../model-evidence-review-link";
import type {
  MetricHistoryCadence,
  MetricHistorySeries,
} from "../metric-history-chart";
import {
  asmlMetricData,
  type AsmlMetricDataResult,
  type AsmlObservation,
} from "./asml-metric-data";
import {
  acceptedAsmlModel,
  asmlModelProgression,
  asmlScenarioLabels,
} from "./asml-model-progression";

const comparableUnit: Record<string, string> = {
  revenue: "EUR million",
  operating_income: "EUR million",
  ebit_margin: "%",
};

/** The exploratory ASML overlay uses the issuer's observed December year end. */
export function asmlCalendarEligibility(
  data: AsmlMetricDataResult,
  metric: string,
  cadence: MetricHistoryCadence,
) {
  if (
    cadence !== "annual" ||
    !Object.hasOwn(comparableUnit, metric) ||
    data.unit !== comparableUnit[metric]
  )
    return null;
  const actualIds = new Set(
    data.series
      .filter((series) => series.kind === "actual")
      .flatMap((series) => series.points.map((point) => point.id)),
  );
  const annualRows = data.observations.filter(
    (row) =>
      row.metric === metric &&
      actualIds.has(row.id) &&
      /^ASML(?: Holding N\.V\.)?$/i.test(row.publisher) &&
      /\bconsolidated US GAAP\b/i.test(row.basis) &&
      /^FY\s*\d{4}$/i.test(row.periodLabel),
  );
  if (
    annualRows.length === 0 ||
    annualRows.some(
      (row) => row.periodEnd !== `${/\d{4}/.exec(row.periodLabel)?.[0]}-12-31`,
    )
  )
    return null;
  return Math.max(
    ...annualRows.map((row) => Number(row.periodEnd.slice(0, 4))),
  );
}

export function asmlModelReferenceYear(
  evidence: ModelInputEvidence[],
  model: FinancialModel,
) {
  const revision = model.current_revision;
  const cutoff = (revision.effective_at ?? revision.recorded_at).slice(0, 10);
  const knownSales = asmlMetricData(
    "revenue",
    "annual",
    evidence.filter(
      (row) =>
        row.kind === "REPORTED_ACTUAL" &&
        row.as_of &&
        row.as_of.slice(0, 10) <= cutoff,
    ),
  );
  return asmlCalendarEligibility(knownSales, "revenue", "annual");
}

export function asmlFiscalModelSeries(
  data: AsmlMetricDataResult,
  model: FinancialModel,
  metric: string,
  referenceYear: number,
  assumedYear: number,
  href: (point: {
    scenario: DcfScenario;
    year: number;
    field?: DcfAssumption["field"];
  }) => string | undefined,
): AsmlMetricDataResult {
  if (
    asmlCalendarEligibility(data, metric, "annual") === null ||
    model.source_model_key !== "P-ASML" ||
    !acceptedAsmlModel([model], { companyId: model.company_id }) ||
    !Number.isInteger(assumedYear) ||
    assumedYear < referenceYear ||
    assumedYear > referenceYear + 3
  )
    return data;
  const revision = model.current_revision;
  const observations: AsmlObservation[] = [];
  const series: MetricHistorySeries[] = [];
  for (const scenario of ["BEAR", "BASE", "BULL"] as const) {
    const progression = asmlModelProgression(model, metric, scenario);
    if (!progression) continue;
    const scenarioLabel = asmlScenarioLabels[scenario];
    const sourceRows: AsmlObservation[] = progression.points.map((point) => {
      const fiscal = assumedYear + point.year - 1;
      return {
        id: `${revision.id}:${scenario}:${metric}:${point.year}`,
        metric,
        kind: "model",
        value: point.value,
        unit: progression.unit,
        periodEnd: `${fiscal}-12-31`,
        periodLabel: `FY${fiscal}`,
        asOf: revision.effective_at ?? revision.recorded_at,
        publisher: "Accepted DCF",
        basis: `${progression.basis} · assumed Year 1 = FY${assumedYear}`,
        url: null,
        locator: `Revision ${revision.revision_number} · ${scenario} · model year ${point.year}`,
        revisionId: revision.id,
        flagged: false,
        modelScenario: scenario,
        modelHref: href({
          scenario,
          year: point.year,
          field: progression.assumption,
        }),
      };
    });
    observations.push(...sourceRows);
    series.push({
      id: `${revision.id}:${scenario}:${metric}:assumed-calendar`,
      kind: "model",
      label: `Model · ${scenarioLabel}`,
      modelScenario: scenario,
      points: sourceRows.map((row) => ({
        id: row.id,
        periodEnd: row.periodEnd,
        periodLabel: row.periodLabel,
        value:
          progression.unit === "%" ? row.value : shiftDecimal(row.value, 3),
        asOf: row.asOf,
        asOfLabel: "Model revision",
        source: row.publisher,
      })),
    });
  }
  return {
    ...data,
    observations: [...data.observations, ...observations],
    series: [...data.series, ...series],
  };
}

export function useAsmlCalendarOverlay({
  companyId,
  listingId,
  modelId,
  revisionId,
  metric,
  cadence,
  data,
  evidence,
}: {
  companyId: string;
  listingId?: string | null;
  modelId?: string | null;
  revisionId?: string | null;
  metric: string;
  cadence: MetricHistoryCadence;
  data: AsmlMetricDataResult;
  evidence: ModelInputEvidence[];
}) {
  const search = useSearchParams();
  const eligible = asmlCalendarEligibility(data, metric, cadence) !== null;
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-models`,
    isFinancialModels,
    0,
    eligible,
  );
  if (!eligible) return { data, controls: null, alignment: null };
  const model =
    state.data &&
    acceptedAsmlModel(state.data, {
      companyId,
      listingId,
      modelId,
      revisionId,
    });
  const accepted = model?.source_model_key === "P-ASML" ? model : null;
  const referenceYear = accepted
    ? asmlModelReferenceYear(evidence, accepted)
    : null;
  const selectedRevision = search?.get("assumedModelRevision");
  const chosenYear = search?.get("assumedModelYear1");
  const numericYear = Number(chosenYear);
  const year =
    referenceYear === null
      ? null
      : accepted &&
          selectedRevision === accepted.current_revision_id &&
          chosenYear != null &&
          /^\d{4}$/.test(chosenYear) &&
          numericYear >= referenceYear &&
          numericYear <= referenceYear + 3
        ? numericYear
        : referenceYear + 1;
  const combined =
    accepted && referenceYear !== null && year !== null
      ? asmlFiscalModelSeries(
          data,
          accepted,
          metric,
          referenceYear,
          year,
          ({ scenario, year, field }) =>
            field
              ? modelAssumptionWhatIfHref(
                  companyId,
                  {
                    modelId: accepted.id,
                    listingId: accepted.valuation_listing.id,
                    revisionId: accepted.current_revision_id,
                    scenario,
                    year,
                    field,
                  },
                  search,
                )
              : undefined,
        )
      : data;
  if (
    !accepted ||
    referenceYear === null ||
    year === null ||
    combined.series.length === data.series.length
  ) {
    return {
      data,
      alignment: null,
      controls: (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <p role="status">
            {state.error
              ? "Accepted model could not be loaded."
              : !state.data
                ? "Loading accepted model…"
                : accepted && referenceYear === null
                  ? "Model comparison needs a comparable annual sales result published by the accepted revision date."
                  : "No comparable accepted model projections for this metric and listing."}
          </p>
          {state.error && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={state.retry}
            >
              Retry model read
            </Button>
          )}
        </div>
      ),
    };
  }
  function chooseCalendar(next: string, revision: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("assumedModelYear1", next);
    url.searchParams.set("assumedModelRevision", revision);
    url.searchParams.delete("assumedModelScenario");
    window.history.replaceState(null, "", url);
  }
  return {
    data: combined,
    alignment: {
      year,
      revisionId: accepted.current_revision_id,
    },
    controls: (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <label className="flex items-center gap-2">
          Model Year 1
          <select
            className="min-h-9 rounded-lg border bg-background px-2 text-sm text-foreground"
            value={year}
            onChange={(event) =>
              chooseCalendar(event.target.value, accepted.current_revision_id)
            }
          >
            {[0, 1, 2, 3].map((offset) => (
              <option key={offset} value={referenceYear + offset}>
                FY{referenceYear + offset}
              </option>
            ))}
          </select>
        </label>
        <p
          title={`Default follows FY${referenceYear} net sales, known at the revision date`}
        >
          Assumed fiscal alignment · Accepted revision{" "}
          {accepted.current_revision.revision_number}
        </p>
      </div>
    ),
  };
}
