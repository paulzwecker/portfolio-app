"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DraftScenarioSwitch } from "@/components/features/modeling/assumption-editor-controls";
import { useResearch } from "@/hooks/use-research";
import {
  isFinancialModels,
  type DcfScenario,
  type FinancialModel,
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
import type { AsmlMetricDataResult, AsmlObservation } from "./asml-metric-data";
import {
  acceptedAsmlModel,
  asmlModelProgression,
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

export function asmlFiscalModelSeries(
  data: AsmlMetricDataResult,
  model: FinancialModel,
  metric: string,
  scenario: DcfScenario,
  assumedYear: number,
  href: (point: {
    year: number;
    field?: DcfAssumption["field"];
  }) => string | undefined,
): AsmlMetricDataResult {
  const latest = asmlCalendarEligibility(data, metric, "annual");
  if (
    latest === null ||
    model.source_model_key !== "P-ASML" ||
    !acceptedAsmlModel([model], { companyId: model.company_id }) ||
    !Number.isInteger(assumedYear) ||
    assumedYear < latest ||
    assumedYear > latest + 3
  )
    return data;
  const progression = asmlModelProgression(model, metric, scenario);
  if (!progression) return data;
  const revision = model.current_revision;
  const label = `Model · ${scenario[0] + scenario.slice(1).toLowerCase()} · assumed calendar`;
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
      modelHref: href({ year: point.year, field: progression.assumption }),
    };
  });
  const series: MetricHistorySeries = {
    id: `${revision.id}:${scenario}:${metric}:assumed-calendar`,
    kind: "model",
    label,
    points: sourceRows.map((row) => ({
      id: row.id,
      periodEnd: row.periodEnd,
      periodLabel: row.periodLabel,
      value: progression.unit === "%" ? row.value : shiftDecimal(row.value, 3),
      asOf: row.asOf,
      asOfLabel: "Model revision",
      source: row.publisher,
    })),
  };
  return {
    ...data,
    observations: [...data.observations, ...sourceRows],
    series: [...data.series, series],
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
}: {
  companyId: string;
  listingId?: string | null;
  modelId?: string | null;
  revisionId?: string | null;
  metric: string;
  cadence: MetricHistoryCadence;
  data: AsmlMetricDataResult;
}) {
  const search = useSearchParams();
  const [exploring, setExploring] = useState(false);
  const selectedRevision = search?.get("assumedModelRevision");
  const chosenYear = search?.get("assumedModelYear1");
  const selectedScenario = search?.get("assumedModelScenario");
  const scenario =
    selectedScenario === "BEAR" || selectedScenario === "BULL"
      ? selectedScenario
      : "BASE";
  const enabled = exploring || Boolean(selectedRevision && chosenYear);
  const latest = asmlCalendarEligibility(data, metric, cadence);
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-models`,
    isFinancialModels,
    0,
    enabled && latest !== null,
  );
  if (latest === null) return { data, controls: null };
  const model =
    state.data &&
    acceptedAsmlModel(state.data, {
      companyId,
      listingId,
      modelId,
      revisionId,
    });
  const accepted = model?.source_model_key === "P-ASML" ? model : null;
  const numericYear = Number(chosenYear);
  const year =
    accepted &&
    selectedRevision === accepted.current_revision_id &&
    chosenYear != null &&
    /^\d{4}$/.test(chosenYear) &&
    numericYear >= latest &&
    numericYear <= latest + 3
      ? numericYear
      : null;
  function chooseCalendar(
    next: number | null,
    nextScenario: DcfScenario = scenario,
  ) {
    const url = new URL(window.location.href);
    if (next !== null && accepted) {
      url.searchParams.set("assumedModelYear1", String(next));
      url.searchParams.set(
        "assumedModelRevision",
        accepted.current_revision_id,
      );
      url.searchParams.set("assumedModelScenario", nextScenario);
    } else {
      for (const key of [
        "assumedModelYear1",
        "assumedModelRevision",
        "assumedModelScenario",
      ])
        url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
  }
  const combined =
    accepted && year !== null
      ? asmlFiscalModelSeries(
          data,
          accepted,
          metric,
          scenario,
          year,
          ({ year, field }) =>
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
  const controls = (
    <div className="space-y-2">
      {enabled ? (
        <div className="flex flex-wrap items-end gap-2">
          {accepted && (
            <>
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                Assume model Year 1 is
                <select
                  className="min-h-10 rounded-lg border bg-background px-2 text-sm text-foreground"
                  value={year ?? ""}
                  onChange={(event) => {
                    setExploring(true);
                    chooseCalendar(
                      event.target.value ? Number(event.target.value) : null,
                    );
                  }}
                >
                  <option value="">Choose a fiscal year</option>
                  {[0, 1, 2, 3].map((offset) => (
                    <option key={offset} value={latest + offset}>
                      FY{latest + offset}
                    </option>
                  ))}
                </select>
              </label>
              {year !== null && (
                <DraftScenarioSwitch
                  label="Calendar overlay scenario"
                  value={scenario}
                  onChange={(next) => chooseCalendar(year, next)}
                />
              )}
            </>
          )}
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
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setExploring(false);
              chooseCalendar(null);
            }}
          >
            Hide model comparison
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setExploring(true)}
        >
          Compare accepted model
        </Button>
      )}
      {enabled && (
        <p
          className="text-xs leading-5 text-muted-foreground"
          aria-live="polite"
        >
          {state.error
            ? state.error
            : !state.data
              ? "Loading accepted model…"
              : !accepted
                ? "A comparable current ASML model is unavailable for this listing or revision."
                : year === null
                  ? selectedRevision &&
                    selectedRevision !== accepted.current_revision_id
                    ? "The accepted model revision changed. Choose a new calendar alignment."
                    : "Choose where Model Year 1 should sit on the annual chart. The model stores numbered years."
                  : `Exploratory alignment · Year 1 placed at FY${year}. Uses accepted model revision ${accepted.current_revision.revision_number}.`}
        </p>
      )}
    </div>
  );
  return { data: combined, controls };
}
