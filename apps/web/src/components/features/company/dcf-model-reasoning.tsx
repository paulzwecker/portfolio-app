"use client";

import Link from "next/link";
import { useState } from "react";
import { DraftScenarioSwitch } from "@/components/features/modeling/assumption-editor-controls";
import type {
  FinancialModel,
  FinancialModelRevision,
} from "@/lib/domain-contracts";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/display";
import { shiftDecimal } from "@/lib/model-decimal";
import { CompanyDisclosure } from "./company-disclosure";
import {
  dcfAssumptionLabels,
  type DcfAssumption,
} from "./model-evidence-review-link";

type Scenario = FinancialModelRevision["scenarios"][number];
type Projection = FinancialModelRevision["projections"][number];
type AssumptionHref = (
  scenario: DcfAssumption["scenario"],
  forecastYear: number,
  field: DcfAssumption["field"],
) => string | null;
type ForecastRow =
  | { field: DcfAssumption["field"] }
  | { label: string; projection: "revenue" | "unlevered_free_cash_flow" };

const forecastYears = [1, 5];
const mainForecast: ForecastRow[] = [
  { label: "Revenue", projection: "revenue" },
  { field: "revenue_growth" },
  { field: "ebit_margin" },
  { label: "Unlevered free cash flow", projection: "unlevered_free_cash_flow" },
];
const otherForecast: ForecastRow[] = [
  { field: "tax_rate" },
  { field: "da_to_revenue" },
  { field: "capex_to_revenue" },
  { field: "nwc_to_revenue" },
  { field: "discount_rate" },
];

function amount(value: string | null, currency?: string) {
  if (value === null) return "Unavailable";
  const magnitude = Math.abs(Number(value));
  const [scale, unit] =
    magnitude >= 1 ? [0, "bn"] : magnitude >= 0.001 ? [3, "m"] : [9, ""];
  const scaled = shiftDecimal(value, scale);
  const formatted = currency
    ? formatCurrency(scaled, currency, 3)
    : formatNumber(scaled, 3);
  return `${formatted}${unit}`;
}

function rate(value: string | null) {
  return formatPercent(value, 2, "Unavailable");
}

function Figures({ entries }: { entries: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3">
      {entries.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-md bg-muted/50 px-3 py-2">
          <dt className="text-xs leading-5 text-muted-foreground">{label}</dt>
          <dd className="break-words text-sm font-semibold tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function OpeningInputs({ model }: { model: FinancialModel }) {
  const base = model.current_revision.base;
  return (
    <section aria-label="Opening DCF inputs" className="min-w-0 space-y-3">
      <h4 className="text-sm font-semibold">Opening inputs</h4>
      <Figures
        entries={[
          ["Revenue", amount(base.base_revenue, model.model_currency)],
          ["EBIT margin", rate(base.base_ebit_margin)],
          [
            "Net cash / (debt)",
            amount(base.net_cash_debt, model.model_currency),
          ],
          ["Diluted shares", amount(base.diluted_shares)],
        ]}
      />
      <CompanyDisclosure title="Opening tax and reinvestment">
        <Figures
          entries={[
            ["Tax rate", rate(base.base_tax_rate)],
            ["D&A / revenue", rate(base.base_da_to_revenue)],
            ["Capex / revenue", rate(base.base_capex_to_revenue)],
            ["Working capital / revenue", rate(base.base_nwc_to_revenue)],
          ]}
        />
      </CompanyDisclosure>
    </section>
  );
}

function ForecastTable({
  scenario,
  projections,
  assumptionHref,
  rows,
  currency,
  caption,
}: {
  scenario: Scenario;
  projections: Projection[];
  assumptionHref: AssumptionHref;
  rows: ForecastRow[];
  currency: string;
  caption: string;
}) {
  return (
    <table className="w-full table-fixed text-xs sm:text-sm">
      <caption className="sr-only">{caption}</caption>
      <colgroup>
        <col className="w-1/2" />
        <col />
        <col />
      </colgroup>
      <thead className="border-b text-xs text-muted-foreground">
        <tr>
          <th scope="col" className="py-2 text-left font-medium">
            Metric
          </th>
          {forecastYears.map((year) => (
            <th key={year} scope="col" className="py-2 text-right font-medium">
              Year {year}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((row) => {
          const label =
            "field" in row ? dcfAssumptionLabels[row.field] : row.label;
          return (
            <tr key={label}>
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                {label}
              </th>
              {forecastYears.map((year) => {
                const input = scenario.years.find(
                  (item) => item.forecast_year === year,
                );
                const projection = projections.find(
                  (item) => item.forecast_year === year,
                );
                const accepted =
                  "field" in row && input ? input[row.field] : null;
                const value =
                  "field" in row
                    ? rate(accepted)
                    : amount(projection?.[row.projection] ?? null, currency);
                const href =
                  "field" in row && accepted != null
                    ? assumptionHref(scenario.scenario, year, row.field)
                    : null;
                return (
                  <td
                    key={year}
                    className="break-words py-2 pl-1 text-right tabular-nums"
                  >
                    {href ? (
                      <Link
                        href={href}
                        aria-label={`Test ${label.toLowerCase()} in Year ${year}, ${value}`}
                        className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                      >
                        {value}
                      </Link>
                    ) : (
                      value
                    )}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function DcfModelReasoning({
  model,
  assumptionHref,
}: {
  model: FinancialModel;
  assumptionHref: AssumptionHref;
}) {
  const [selected, setSelected] = useState<DcfAssumption["scenario"]>("BASE");
  const revision = model.current_revision;
  if (
    revision.id !== model.current_revision_id ||
    revision.model_id !== model.id
  ) {
    return (
      <p className="text-sm text-muted-foreground">
        The selected revision’s DCF inputs are unavailable.
      </p>
    );
  }
  const scenario = revision.scenarios.find(
    (item) => item.scenario === selected && item.revision_id === revision.id,
  );
  const projections = revision.projections.filter(
    (item) => item.scenario_id === scenario?.id,
  );
  const terminal = projections.find((item) => item.forecast_year === 10);
  const currency = model.model_currency;
  const acceptedValues = {
    BEAR: revision.outputs.bear_fv,
    BASE: revision.outputs.base_fv,
    BULL: revision.outputs.bull_fv,
  };
  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      <OpeningInputs model={model} />
      <section aria-label="DCF scenario forecast" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Scenario forecast</h4>
          <DraftScenarioSwitch
            label="Reasoning scenario"
            value={selected}
            onChange={setSelected}
          />
        </div>
        {scenario ? (
          <>
            <div className="space-y-1" aria-live="polite">
              <p className="text-xs text-muted-foreground">
                {rate(scenario.probability)} scenario weight
              </p>
              <p className="text-sm">
                <strong className="text-base tabular-nums">
                  {formatCurrency(
                    acceptedValues[selected],
                    currency,
                    2,
                    "Unavailable",
                  )}
                </strong>{" "}
                per share · Weighted{" "}
                <span className="font-semibold tabular-nums">
                  {formatCurrency(
                    revision.outputs.weighted_fv,
                    currency,
                    2,
                    "Unavailable",
                  )}
                </span>
              </p>
              {scenario.rationale.trim() && (
                <p className="whitespace-pre-line break-words text-sm">
                  {scenario.rationale}
                </p>
              )}
            </div>
            <ForecastTable
              scenario={scenario}
              projections={projections}
              assumptionHref={assumptionHref}
              rows={mainForecast}
              currency={currency}
              caption={`${selected} scenario operating forecast`}
            />
            <CompanyDisclosure title="Tax, reinvestment and discount rates">
              <ForecastTable
                scenario={scenario}
                projections={projections}
                assumptionHref={assumptionHref}
                rows={otherForecast}
                currency={currency}
                caption={`${selected} scenario operating and discount assumptions`}
              />
            </CompanyDisclosure>
            <CompanyDisclosure title="From cash flow to fair value">
              <p className="text-xs leading-5 text-muted-foreground">
                The model forecasts operations in Years 1–5. For Years 6–10, it
                projects cash flow{" "}
                {scenario.tail_ufcf_growth?.length
                  ? "using the recorded annual growth rates"
                  : "by fading cash-flow growth toward the Year 10 rate"}{" "}
                while holding the Year 5 discount rate. Terminal value adjusts
                the perpetual growth value for the gap between Year 10 and
                long-run growth.
              </p>
              <Figures
                entries={[
                  [
                    "Year 10 cash-flow growth",
                    rate(scenario.year10_ufcf_growth),
                  ],
                  ["Perpetual growth", rate(scenario.terminal_growth)],
                  [
                    "Year 10 unlevered cash flow",
                    amount(
                      terminal?.unlevered_free_cash_flow ?? null,
                      currency,
                    ),
                  ],
                  [
                    "Terminal value in Year 10",
                    amount(terminal?.terminal_value ?? null, currency),
                  ],
                ]}
              />
              <p className="text-xs leading-5 text-muted-foreground">
                Each case discounts cash flows and terminal value, adjusts for
                net cash or debt and divides by diluted shares. Case
                probabilities weight the results.
              </p>
            </CompanyDisclosure>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            The selected scenario’s assumptions are unavailable.
          </p>
        )}
      </section>
    </div>
  );
}
