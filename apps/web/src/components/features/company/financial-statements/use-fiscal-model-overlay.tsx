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
  companyMetricData,
  type CompanyMetricDataResult,
  type CompanyMetricObservation,
} from "./company-metric-data";
import {
  acceptedDcfModel,
  modelProgression,
  modelScenarioLabels,
} from "./model-progression";

type FiscalCalendar = { year: number; month: number };

function fiscalPeriodEnd(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** Use only observed, fixed month-end fiscal periods for an assumed alignment. */
export function observedFiscalCalendar(
  data: CompanyMetricDataResult,
  metric: string,
  cadence: MetricHistoryCadence,
): FiscalCalendar | null {
  const comparable =
    metric === "ebit_margin"
      ? data.unit === "%"
      : (metric === "revenue" || metric === "operating_income") &&
        /^[A-Z]{3} million$/.test(data.unit);
  if (cadence !== "annual" || !comparable) return null;
  const actualIds = new Set(
    data.series
      .filter((series) => series.kind === "actual")
      .flatMap((series) => series.points.map((point) => point.id)),
  );
  const annualRows = data.observations.filter(
    (row) =>
      row.kind === "actual" &&
      row.metric === metric &&
      actualIds.has(row.id) &&
      /\b(?:consolidated|group)\b/i.test(row.basis) &&
      /\b(?:US GAAP|IFRS)\b/i.test(row.basis) &&
      !/\b(?:non[- ](?:gaap|ifrs|interest)|adjusted|constant.currency|segment|regional|geograph\w*)\b/i.test(
        row.basis,
      ),
  );
  let calendar: FiscalCalendar | null = null;
  for (const row of annualRows) {
    const label = /^(?:FY\s*(\d{4})|(\d{4})\s*FY)$/i.exec(
      row.periodLabel.trim(),
    );
    const year = Number(label?.[1] ?? label?.[2]);
    const month = Number(row.periodEnd.slice(5, 7));
    if (
      !Number.isInteger(year) ||
      year < 1900 ||
      year > 9998 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      row.periodEnd !== fiscalPeriodEnd(year, month) ||
      (calendar && month !== calendar.month)
    )
      return null;
    if (!calendar || year > calendar.year) calendar = { year, month };
  }
  return calendar;
}

export function fiscalModelReference(
  evidence: ModelInputEvidence[],
  model: FinancialModel,
) {
  const revision = model.current_revision;
  const cutoff = (revision.effective_at ?? revision.recorded_at).slice(0, 10);
  const knownSales = companyMetricData(
    "revenue",
    "annual",
    evidence.filter(
      (row) =>
        row.kind === "REPORTED_ACTUAL" &&
        row.revision_id === revision.id &&
        row.as_of &&
        row.as_of.slice(0, 10) <= cutoff,
    ),
    undefined,
    { reportingCurrency: model.model_currency },
  );
  return knownSales.unit === `${model.model_currency} million`
    ? observedFiscalCalendar(knownSales, "revenue", "annual")
    : null;
}

export function appendFiscalModelSeries(
  data: CompanyMetricDataResult,
  model: FinancialModel,
  metric: string,
  reference: FiscalCalendar,
  assumedYear: number,
  href: (point: {
    scenario: DcfScenario;
    year: number;
    field?: DcfAssumption["field"];
  }) => string | undefined,
): CompanyMetricDataResult {
  const calendar = observedFiscalCalendar(data, metric, "annual");
  if (
    calendar?.month !== reference.month ||
    (data.unit !== "%" && data.unit !== `${model.model_currency} million`) ||
    !acceptedDcfModel([model], { companyId: model.company_id }) ||
    !Number.isInteger(assumedYear) ||
    assumedYear < reference.year ||
    assumedYear > reference.year + 3
  )
    return data;
  const revision = model.current_revision;
  const observations: CompanyMetricObservation[] = [];
  const series: MetricHistorySeries[] = [];
  for (const scenario of ["BEAR", "BASE", "BULL"] as const) {
    const progression = modelProgression(model, metric, scenario);
    if (!progression) continue;
    const scenarioLabel = modelScenarioLabels[scenario];
    const sourceRows: CompanyMetricObservation[] = progression.points.map(
      (point) => {
        const fiscal = assumedYear + point.year - 1;
        return {
          id: `${revision.id}:${scenario}:${metric}:${point.year}`,
          metric,
          kind: "model",
          value: point.value,
          unit: progression.unit,
          periodEnd: fiscalPeriodEnd(fiscal, reference.month),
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
      },
    );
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

export function useFiscalModelOverlay({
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
  data: CompanyMetricDataResult;
  evidence: ModelInputEvidence[];
}) {
  const search = useSearchParams();
  const calendar = observedFiscalCalendar(data, metric, cadence);
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-models`,
    isFinancialModels,
    0,
    calendar !== null,
  );
  if (!calendar) return { data, controls: null, alignment: null };
  const accepted =
    state.data &&
    acceptedDcfModel(state.data, {
      companyId,
      listingId,
      modelId,
      revisionId,
    });
  const reference = accepted ? fiscalModelReference(evidence, accepted) : null;
  const referenceYear = reference?.year ?? null;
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
    accepted && reference && year !== null
      ? appendFiscalModelSeries(
          data,
          accepted,
          metric,
          reference,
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
          title={`Default follows FY${referenceYear} reported revenue, known at the revision date`}
        >
          Assumed fiscal alignment · Accepted revision{" "}
          {accepted.current_revision.revision_number}
        </p>
      </div>
    ),
  };
}
