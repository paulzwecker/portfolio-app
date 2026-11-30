"use client";

import { useEffect, useRef, useState } from "react";
import {
  DraftScenarioSwitch,
  ForecastYear,
  RatioField,
  useDraftProtection,
  type EditorIntegration,
} from "@/components/features/modeling/assumption-editor-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isFinancialModel,
  isFinancialModels,
  isFinancialModelRevisionDetail,
  isFinancialModelContract,
  isFinancialModelContractImport,
  isFinancialModelContractPreview,
  isFinancialModelCalculationPreview,
  type DcfOperatingBase,
  type DcfScenario,
  type FinancialModel,
  type FinancialModelContract,
  type FinancialModelContractPreview,
  type FinancialModelCalculationPreview,
  type FinancialModelCreate,
  type FinancialModelRevision,
  type FinancialModelRevisionCreate,
} from "@/lib/domain-contracts";
import { sameDecimal, shiftDecimal } from "@/lib/model-decimal";
import {
  date,
  formatCurrency,
  formatNumber,
  formatPercent,
  percent,
} from "@/lib/display";
import {
  FinancialOutputComparison,
  type ComparableFinancialOutputs,
} from "@/components/features/modeling/financial-output-comparison";

type DcfDraft = {
  base: { [Key in keyof DcfOperatingBase]: string };
  scenarios: DraftScenario[];
  rationale: string;
  source: string;
};

type DraftYear = {
  forecast_year: number;
  revenue_growth: string;
  ebit_margin: string;
  tax_rate: string;
  da_to_revenue: string;
  capex_to_revenue: string;
  nwc_to_revenue: string;
  discount_rate: string;
};

type DraftScenario = {
  scenario: DcfScenario;
  probability: string;
  terminal_growth: string;
  year10_ufcf_growth: string;
  rationale: string;
  years: DraftYear[];
  tail_ufcf_growth?: { forecast_year: number; ufcf_growth: string }[];
};

type ValuationListing = {
  id: string;
  security_id: string;
  ticker: string;
  venue: string;
  currency?: string | null;
  is_demo: boolean;
};

type EditorState = {
  model: FinancialModel | null;
  name: string;
  listingId: string;
  currency: string;
  draft: DcfDraft;
};

type BaseField = keyof DcfOperatingBase;
type YearField = Exclude<keyof DraftYear, "forecast_year">;

const scenarioNames: DcfScenario[] = ["BEAR", "BASE", "BULL"];
const baseFields: Array<[BaseField, string]> = [
  ["base_revenue", "Base revenue (billions)"],
  ["base_ebit_margin", "Base EBIT margin"],
  ["base_tax_rate", "Base tax rate"],
  ["base_da_to_revenue", "Base D&A / revenue"],
  ["base_capex_to_revenue", "Base capex / revenue"],
  ["base_nwc_to_revenue", "Base NWC / revenue"],
  ["net_cash_debt", "Net cash / (debt), billions"],
  ["diluted_shares", "Diluted shares, billions"],
];
const yearFields: Array<[YearField, string]> = [
  ["revenue_growth", "Revenue growth"],
  ["ebit_margin", "EBIT margin"],
  ["tax_rate", "Tax rate"],
  ["da_to_revenue", "D&A / revenue"],
  ["capex_to_revenue", "Capex / revenue"],
  ["nwc_to_revenue", "NWC / revenue"],
  ["discount_rate", "Discount rate"],
];

function emptyDraft(): DcfDraft {
  return {
    rationale: "",
    source: "",
    base: {
      base_revenue: "",
      base_ebit_margin: "",
      base_tax_rate: "",
      base_da_to_revenue: "",
      base_capex_to_revenue: "",
      base_nwc_to_revenue: "",
      net_cash_debt: "",
      diluted_shares: "",
    },
    scenarios: scenarioNames.map((scenario) => ({
      scenario,
      probability: "",
      terminal_growth: "",
      year10_ufcf_growth: "",
      rationale: "",
      years: Array.from({ length: 5 }, (_, index) => ({
        forecast_year: index + 1,
        revenue_growth: "",
        ebit_margin: "",
        tax_rate: "",
        da_to_revenue: "",
        capex_to_revenue: "",
        nwc_to_revenue: "",
        discount_rate: "",
      })),
    })),
  };
}

export function dcfDraftFromRevision(
  revision: FinancialModelRevision,
): DcfDraft {
  return {
    rationale: "",
    source: "",
    base: {
      base_revenue: revision.base.base_revenue,
      base_ebit_margin: revision.base.base_ebit_margin,
      base_tax_rate: revision.base.base_tax_rate,
      base_da_to_revenue: revision.base.base_da_to_revenue,
      base_capex_to_revenue: revision.base.base_capex_to_revenue,
      base_nwc_to_revenue: revision.base.base_nwc_to_revenue,
      net_cash_debt: revision.base.net_cash_debt,
      diluted_shares: revision.base.diluted_shares,
    },
    scenarios: revision.scenarios.map((scenario) => ({
      scenario: scenario.scenario,
      probability: scenario.probability,
      terminal_growth: scenario.terminal_growth,
      year10_ufcf_growth: scenario.year10_ufcf_growth,
      rationale: scenario.rationale,
      ...(scenario.tail_ufcf_growth
        ? {
            tail_ufcf_growth: scenario.tail_ufcf_growth.map(
              ({ forecast_year, ufcf_growth }) => ({
                forecast_year,
                ufcf_growth,
              }),
            ),
          }
        : {}),
      years: scenario.years.map((year) => ({
        forecast_year: year.forecast_year,
        revenue_growth: year.revenue_growth,
        ebit_margin: year.ebit_margin,
        tax_rate: year.tax_rate,
        da_to_revenue: year.da_to_revenue,
        capex_to_revenue: year.capex_to_revenue,
        nwc_to_revenue: year.nwc_to_revenue,
        discount_rate: year.discount_rate,
      })),
    })),
  };
}

function draftHasCalculationInputs(draft: DcfDraft): boolean {
  return (
    Object.values(draft.base).every((value) => value.trim().length > 0) &&
    draft.scenarios.every(
      (scenario) =>
        scenario.rationale.trim().length > 0 &&
        [
          scenario.probability,
          scenario.terminal_growth,
          scenario.year10_ufcf_growth,
          ...scenario.years.flatMap((year) =>
            yearFields.map(([field]) => year[field]),
          ),
        ].every((value) => value.trim().length > 0),
    )
  );
}

type OutputComparable = ComparableFinancialOutputs;
const comparedOutputFields: Array<keyof OutputComparable> = [
  "bear_fv",
  "base_fv",
  "bull_fv",
  "weighted_fv",
  "weighted_upside",
  "expected_cash_flow_irr",
  "hurdle",
  "expected_excess",
];

function OutputComparison({
  previous,
  proposed,
  currency,
  enterprise = false,
}: {
  previous: OutputComparable | null;
  proposed: OutputComparable;
  enterprise?: boolean;
  currency: string;
}) {
  return (
    <FinancialOutputComparison
      previous={previous}
      returnLabel={enterprise ? "Expected enterprise IRR" : undefined}
      output={proposed}
      currency={currency}
    />
  );
}

function ProjectionReview({
  model,
  preview,
  scenarioName,
}: {
  model: FinancialModel | null;
  preview: FinancialModelCalculationPreview;
  scenarioName: DcfScenario;
}) {
  const currentScenario = model?.current_revision.scenarios.find(
    (item) => item.scenario === scenarioName,
  );
  const currentRows = model?.current_revision.projections.filter(
    (item) => item.scenario_id === currentScenario?.id,
  );
  const proposedRows = preview.projections
    .filter((item) => item.scenario === scenarioName)
    .sort((left, right) => left.forecast_year - right.forecast_year);
  const priorByYear = new Map(
    (currentRows ?? []).map((projection) => [
      projection.forecast_year,
      projection,
    ]),
  );
  return (
    <div className="max-w-full overflow-x-auto rounded-md border">
      <table className="w-full min-w-[38rem] text-left text-xs">
        <thead className="bg-secondary/50 text-muted-foreground">
          <tr>
            <th className="p-2 font-medium">Year</th>
            <th className="p-2 font-medium">Revenue, bn · prior → draft</th>
            <th className="p-2 font-medium">UFCF, bn · prior → draft</th>
            <th className="p-2 font-medium">PV of UFCF · prior → draft</th>
            <th className="p-2 font-medium">Discount rate</th>
          </tr>
        </thead>
        <tbody>
          {proposedRows.map((row) => {
            const before = priorByYear.get(row.forecast_year);
            const projectionValue = (value: string | null | undefined) =>
              value === undefined
                ? "No prior revision"
                : value === null
                  ? "Not modeled"
                  : number(value);
            return (
              <tr key={row.forecast_year} className="border-t">
                <th className="p-2 font-medium">{row.forecast_year}</th>
                <td className="p-2 tabular-nums">
                  {projectionValue(before?.revenue)} →{" "}
                  {projectionValue(row.revenue)}
                </td>
                <td className="p-2 tabular-nums">
                  {projectionValue(before?.unlevered_free_cash_flow)} →{" "}
                  {projectionValue(row.unlevered_free_cash_flow)}
                </td>
                <td className="p-2 tabular-nums">
                  {projectionValue(before?.present_value_ufcf)} →{" "}
                  {projectionValue(row.present_value_ufcf)}
                </td>
                <td className="p-2 tabular-nums">
                  {percent(row.discount_rate)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RevisionComparison({
  previous,
  current,
  currency,
}: {
  previous: FinancialModelRevision;
  current: FinancialModelRevision;
  currency: string;
}) {
  const inputChanges: Array<{ path: string; before: string; after: string }> =
    [];
  for (const [field, label] of baseFields) {
    const before = previous.base[field];
    const after = current.base[field];
    if (before !== after) inputChanges.push({ path: label, before, after });
  }
  for (const scenarioName of scenarioNames) {
    const beforeScenario = previous.scenarios.find(
      (item) => item.scenario === scenarioName,
    );
    const afterScenario = current.scenarios.find(
      (item) => item.scenario === scenarioName,
    );
    if (!beforeScenario || !afterScenario) continue;
    for (const field of [
      "probability",
      "terminal_growth",
      "year10_ufcf_growth",
    ] as const) {
      if (beforeScenario[field] !== afterScenario[field])
        inputChanges.push({
          path: `${scenarioName} ${field.replaceAll("_", " ")}`,
          before: beforeScenario[field],
          after: afterScenario[field],
        });
    }
    for (const [field, label] of yearFields) {
      const afterYears = new Map(
        afterScenario.years.map((year) => [year.forecast_year, year]),
      );
      for (const year of beforeScenario.years) {
        const after = afterYears.get(year.forecast_year);
        if (after && year[field] !== after[field])
          inputChanges.push({
            path: `${scenarioName} year ${year.forecast_year} ${label}`,
            before: year[field],
            after: after[field],
          });
      }
    }
  }
  return (
    <details className="mt-3 rounded-md border bg-background p-3">
      <summary className="cursor-pointer text-xs font-medium">
        Compare with current revision · {inputChanges.length} changed assumption
        {inputChanges.length === 1 ? "" : "s"}
      </summary>
      <div className="mt-3 space-y-4">
        {inputChanges.length > 0 ? (
          <ul className="max-h-56 space-y-1 overflow-auto text-xs">
            {inputChanges.map((change) => (
              <li key={change.path} className="break-words">
                <span className="font-medium">{change.path}</span>:{" "}
                {change.before} → {change.after}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            No operating-assumption differences.
          </p>
        )}
        <div>
          <p className="mb-2 text-xs font-medium">Normalized outputs</p>
          <OutputComparison
            previous={previous.outputs}
            proposed={current.outputs}
            currency={currency}
          />
        </div>
      </div>
    </details>
  );
}

function amount(value: string | null, currency: string, digits = 2) {
  return formatCurrency(value, currency, digits, "Not supplied");
}

function number(value: string | null, digits = 2) {
  return formatNumber(value, digits, "Not supplied");
}

function DecimalField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block min-w-0 space-y-1.5 text-xs">
      <span className="font-medium">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm tabular-nums"
      />
    </label>
  );
}

function ReadBase({ base }: { base: FinancialModelRevision["base"] }) {
  const labels: Array<[BaseField, string, boolean]> = [
    ["base_revenue", "Base revenue", false],
    ["base_ebit_margin", "EBIT margin", true],
    ["base_tax_rate", "Tax rate", true],
    ["base_da_to_revenue", "D&A / revenue", true],
    ["base_capex_to_revenue", "Capex / revenue", true],
    ["base_nwc_to_revenue", "NWC / revenue", true],
    ["net_cash_debt", "Net cash / (debt)", false],
    ["diluted_shares", "Diluted shares", false],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {labels.map(([field, label, isRatio]) => (
        <div key={field} className="min-w-0 rounded-md bg-secondary/50 p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 break-words text-sm font-medium tabular-nums">
            {isRatio ? percent(base[field]) : number(base[field])}
            {field === "base_revenue" ||
            field === "net_cash_debt" ||
            field === "diluted_shares"
              ? " bn"
              : ""}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function RevisionInspection({
  revision,
}: {
  revision: FinancialModelRevision;
}) {
  return (
    <div className="space-y-4">
      <ReadBase base={revision.base} />
      <div className="grid gap-3 xl:grid-cols-3">
        {revision.scenarios.map((scenario) => {
          const projections = revision.projections.filter(
            (item) => item.scenario_id === scenario.id,
          );
          const fairValue =
            scenario.scenario === "BEAR"
              ? revision.outputs.bear_fv
              : scenario.scenario === "BASE"
                ? revision.outputs.base_fv
                : revision.outputs.bull_fv;
          return (
            <details
              key={scenario.id}
              className="min-w-0 rounded-lg border p-3 open:bg-card"
            >
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-sm font-medium">
                <span>{scenario.scenario} case</span>
                <span className="text-xs text-muted-foreground">
                  {percent(scenario.probability)} probability ·{" "}
                  {amount(fairValue, revision.outputs.model_currency)} / share
                </span>
              </summary>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {scenario.rationale}
              </p>
              <div className="mt-3 space-y-2">
                {projections.map((projection) => (
                  <div
                    key={projection.id}
                    className="rounded-md bg-secondary/40 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                      <span>Year {projection.forecast_year}</span>
                      {projection.forecast_year > 5 && (
                        <span className="text-muted-foreground">
                          UFCF-only period
                        </span>
                      )}
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:grid-cols-3">
                      {projection.revenue !== null && (
                        <div>
                          <dt className="text-muted-foreground">Revenue, bn</dt>
                          <dd className="mt-0.5 tabular-nums">
                            {number(projection.revenue)}
                          </dd>
                        </div>
                      )}
                      {projection.ebit !== null && (
                        <div>
                          <dt className="text-muted-foreground">EBIT, bn</dt>
                          <dd className="mt-0.5 tabular-nums">
                            {number(projection.ebit)}
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt className="text-muted-foreground">UFCF, bn</dt>
                        <dd className="mt-0.5 tabular-nums">
                          {number(projection.unlevered_free_cash_flow)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          {projection.forecast_year <= 5
                            ? "Revenue growth"
                            : "UFCF growth"}
                        </dt>
                        <dd className="mt-0.5 tabular-nums">
                          {percent(projection.revenue_growth)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Discount rate</dt>
                        <dd className="mt-0.5 tabular-nums">
                          {percent(projection.discount_rate)}
                        </dd>
                      </div>
                      {projection.terminal_value !== null && (
                        <div>
                          <dt className="text-muted-foreground">
                            Terminal value, bn
                          </dt>
                          <dd className="mt-0.5 tabular-nums">
                            {number(projection.terminal_value)}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

function ScenarioEditor({
  scenario,
  onChange,
}: {
  scenario: DraftScenario;
  onChange: (next: DraftScenario) => void;
}) {
  const [forecastYear, setForecastYear] = useState(1);
  const year = scenario.years.find((row) => row.forecast_year === forecastYear);
  const tail = scenario.tail_ufcf_growth?.find(
    (row) => row.forecast_year === forecastYear,
  );
  const updateTail = (forecast_year: number, ufcf_growth: string) => {
    onChange({
      ...scenario,
      tail_ufcf_growth: scenario.tail_ufcf_growth?.map((row) =>
        row.forecast_year === forecast_year ? { ...row, ufcf_growth } : row,
      ),
      ...(forecast_year === 10 ? { year10_ufcf_growth: ufcf_growth } : {}),
    });
  };
  const field = ([name, label]: [YearField, string]) =>
    year && (
      <RatioField
        key={name}
        label={label}
        value={year[name]}
        onChange={(v) =>
          onChange({
            ...scenario,
            years: scenario.years.map((row) =>
              row.forecast_year === forecastYear ? { ...row, [name]: v } : row,
            ),
          })
        }
      />
    );
  return (
    <section className="space-y-4" aria-label="Scenario assumptions">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-base font-semibold">
          {scenario.scenario[0] + scenario.scenario.slice(1).toLowerCase()} case
          assumptions
        </h4>
        <ForecastYear
          value={forecastYear}
          years={[...scenario.years, ...(scenario.tail_ufcf_growth ?? [])]
            .map((row) => row.forecast_year)
            .sort((a, b) => a - b)}
          onChange={setForecastYear}
        />
      </div>
      <div key={forecastYear} className="space-y-3">
        {year && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {yearFields
                .filter(([key]) =>
                  [
                    "revenue_growth",
                    "ebit_margin",
                    "capex_to_revenue",
                  ].includes(key),
                )
                .map(field)}
            </div>
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Tax, working capital &amp; discount rate
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {yearFields
                  .filter(
                    ([key]) =>
                      ![
                        "revenue_growth",
                        "ebit_margin",
                        "capex_to_revenue",
                      ].includes(key),
                  )
                  .map(field)}
              </div>
            </details>
          </>
        )}
        {tail && (
          <RatioField
            label="Free cash flow growth"
            value={tail.ufcf_growth}
            onChange={(v) => updateTail(forecastYear, v)}
          />
        )}
      </div>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Scenario weight &amp; terminal assumptions
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <RatioField
            label="Scenario probability"
            value={scenario.probability}
            onChange={(probability) => onChange({ ...scenario, probability })}
          />
          <RatioField
            label="Terminal growth"
            value={scenario.terminal_growth}
            onChange={(terminal_growth) =>
              onChange({ ...scenario, terminal_growth })
            }
          />
          <RatioField
            label="Year 10 free cash flow growth"
            value={scenario.year10_ufcf_growth}
            onChange={(v) =>
              scenario.tail_ufcf_growth
                ? updateTail(10, v)
                : onChange({ ...scenario, year10_ufcf_growth: v })
            }
          />
        </div>
        <label className="mt-3 block space-y-1 text-xs font-medium">
          Scenario rationale
          <textarea
            rows={2}
            value={scenario.rationale}
            onChange={(e) =>
              onChange({ ...scenario, rationale: e.target.value })
            }
            className="block w-full rounded-md border bg-background p-2 text-sm"
          />
        </label>
      </details>
    </section>
  );
}

function assumptionChanges(editor: EditorState) {
  if (!editor.model) return [];
  const prior = dcfDraftFromRevision(editor.model.current_revision);
  const changes: { label: string; before: string; after: string }[] = [];
  const record = (label: string, from: string, to: string, ratio = true) => {
    const before = shiftDecimal(from, ratio ? 2 : 0) + (ratio ? "%" : "");
    const after = shiftDecimal(to, ratio ? 2 : 0) + (ratio ? "%" : "");
    if (before !== after) changes.push({ label, before, after });
  };
  for (const [key, label] of baseFields)
    record(
      label,
      prior.base[key],
      editor.draft.base[key],
      !["base_revenue", "net_cash_debt", "diluted_shares"].includes(key),
    );
  for (const scenario of editor.draft.scenarios) {
    const accepted = prior.scenarios.find(
      (row) => row.scenario === scenario.scenario,
    )!;
    const prefix =
      scenario.scenario[0] + scenario.scenario.slice(1).toLowerCase();
    for (const [key, label] of [
      ["probability", "weight"],
      ["terminal_growth", "terminal growth"],
      ["year10_ufcf_growth", "year 10 growth"],
    ] as const)
      record(`${prefix} · ${label}`, accepted[key], scenario[key]);
    if (accepted.rationale !== scenario.rationale)
      changes.push({
        label: `${prefix} · rationale`,
        before: accepted.rationale,
        after: scenario.rationale,
      });
    for (const year of scenario.years) {
      const old = accepted.years.find(
        (row) => row.forecast_year === year.forecast_year,
      )!;
      for (const [key, label] of yearFields)
        record(
          `${prefix} · Year ${year.forecast_year} · ${label}`,
          old[key],
          year[key],
        );
    }
    for (const year of scenario.tail_ufcf_growth ?? []) {
      const old = accepted.tail_ufcf_growth?.find(
        (row) => row.forecast_year === year.forecast_year,
      );
      if (old && year.forecast_year !== 10)
        record(
          `${prefix} · Year ${year.forecast_year} · Free cash flow growth`,
          old.ufcf_growth,
          year.ufcf_growth,
        );
    }
  }
  return changes;
}

function ModelEditor({
  companyId,
  editor,
  listings,
  busy,
  needsReload,
  error,
  cancel,
  reload,
  save,
  onChange,
}: {
  companyId: string;
  editor: EditorState;
  listings: ValuationListing[];
  busy: boolean;
  needsReload: boolean;
  error: string | null;
  cancel: () => void;
  reload: () => void;
  save: (event: React.FormEvent<HTMLFormElement>) => void;
  onChange: (next: EditorState) => void;
}) {
  const calculationRequest = editor.model
    ? {
        base_revision_id: editor.model.current_revision_id,
        base: editor.draft.base,
        scenarios: editor.draft.scenarios,
      }
    : {
        valuation_listing_id: editor.listingId,
        model_currency: editor.currency,
        base: editor.draft.base,
        scenarios: editor.draft.scenarios,
      };
  const requestKey = JSON.stringify(calculationRequest);
  const previewPath = editor.model
    ? `financial-models/${editor.model.id}/revisions/preview`
    : `companies/${encodeURIComponent(companyId)}/financial-models/preview`;
  const inputsComplete =
    draftHasCalculationInputs(editor.draft) &&
    (editor.model !== null ||
      (editor.listingId.length > 0 && /^[A-Z]{3}$/.test(editor.currency)));
  const [previewState, setPreviewState] = useState<{
    key: string;
    data: FinancialModelCalculationPreview;
  } | null>(null);
  const [previewIssue, setPreviewIssue] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [selectedScenario, setSelectedScenario] = useState<DcfScenario>("BASE");
  const [reviewKey, setReviewKey] = useState<string | null>(null);
  const reviewing = reviewKey === requestKey;
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    reviewHeading.current?.focus({ preventScroll: true });
  }, [reviewing]);
  const changes = reviewing ? assumptionChanges(editor) : [];
  const activeScenarioIndex = editor.draft.scenarios.findIndex(
    (row) => row.scenario === selectedScenario,
  );
  const activePreview =
    previewState?.key === requestKey ? previewState.data : null;
  const previewError =
    previewIssue?.key === requestKey ? previewIssue.message : null;
  const previewBusy =
    inputsComplete && activePreview === null && previewError === null;

  useEffect(() => {
    if (!inputsComplete) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/research/${previewPath}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestKey,
          signal: controller.signal,
        });
        const result: unknown = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setPreviewIssue({
            key: requestKey,
            message:
              typeof result === "object" &&
              result !== null &&
              "detail" in result
                ? String(result.detail)
                : "The draft could not be recalculated.",
          });
        } else if (
          !isFinancialModelCalculationPreview(result) ||
          result.model_id !== (editor.model?.id ?? null) ||
          result.base_revision_id !==
            (editor.model?.current_revision_id ?? null) ||
          result.current_revision_id !==
            (editor.model?.current_revision_id ?? null) ||
          result.model_currency !== editor.currency
        ) {
          setPreviewIssue({
            key: requestKey,
            message:
              "The calculation response failed contract validation. Reload before accepting.",
          });
        } else {
          setPreviewIssue(null);
          setPreviewState({ key: requestKey, data: result });
        }
      } catch {
        if (!controller.signal.aborted)
          setPreviewIssue({
            key: requestKey,
            message:
              "Research services are unavailable. The accepted model remains unchanged.",
          });
      }
    }, 400);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [
    inputsComplete,
    previewPath,
    requestKey,
    editor.model?.id,
    editor.model?.current_revision_id,
    editor.currency,
  ]);

  const resetCalculation = () => {
    setPreviewState(null);
    setPreviewIssue(null);
    setReviewKey(null);
  };
  const updateBase = (field: BaseField, value: string) => {
    if (value === editor.draft.base[field]) return;
    resetCalculation();
    onChange({
      ...editor,
      draft: {
        ...editor.draft,
        base: { ...editor.draft.base, [field]: value },
      },
    });
  };
  const updateScenario = (index: number, next: DraftScenario) => {
    if (JSON.stringify(next) === JSON.stringify(editor.draft.scenarios[index]))
      return;
    resetCalculation();
    const scenarios = [...editor.draft.scenarios];
    scenarios[index] = next;
    onChange({ ...editor, draft: { ...editor.draft, scenarios } });
  };
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    if (
      needsReload ||
      !reviewing ||
      !activePreview ||
      previewBusy ||
      busy ||
      !editor.draft.rationale.trim()
    ) {
      event.preventDefault();
      return;
    }
    save(event);
  };
  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-xl border bg-card p-4 sm:p-5"
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold" tabIndex={-1} ref={reviewHeading}>
              {editor.model
                ? reviewing
                  ? "Review model revision"
                  : "Draft assumptions"
                : reviewing
                  ? "Review first revision"
                  : "Create discounted cash flow model"}
            </h3>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {editor.model
                ? `${editor.model.valuation_listing.ticker} · ${editor.currency} · Based on accepted revision ${editor.model.current_revision.revision_number}`
                : "Set the listing, operating assumptions and scenario weights."}
            </p>
          </div>
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
        </div>
        {!reviewing && !editor.model && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium">Model name</span>
              <input
                required
                value={editor.name}
                onChange={(event) =>
                  onChange({ ...editor, name: event.target.value })
                }
                className="min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium">Valuation listing</span>
              <select
                required
                value={editor.listingId}
                onChange={(event) =>
                  onChange({ ...editor, listingId: event.target.value })
                }
                className="min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="">Select listing</option>
                {listings.map((listing) => (
                  <option key={listing.id} value={listing.id}>
                    {listing.ticker} · {listing.venue} ·{" "}
                    {listing.currency ?? "currency unknown"}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5 text-xs sm:col-span-2">
              <span className="font-medium">Model currency</span>
              <input
                required
                minLength={3}
                maxLength={3}
                pattern="[A-Z]{3}"
                value={editor.currency}
                onChange={(event) =>
                  onChange({
                    ...editor,
                    currency: event.target.value.toUpperCase(),
                  })
                }
                placeholder="Select an explicit ISO currency, for example USD"
                className="min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm sm:max-w-xs"
              />
            </label>
          </div>
        )}
        {!reviewing && activeScenarioIndex >= 0 && (
          <>
            <DraftScenarioSwitch
              value={selectedScenario}
              onChange={setSelectedScenario}
            />
            <ScenarioEditor
              key={selectedScenario}
              scenario={editor.draft.scenarios[activeScenarioIndex]}
              onChange={(next) => updateScenario(activeScenarioIndex, next)}
            />
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Base year, capital &amp; shares
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {baseFields.map(([key, label]) =>
                  ["base_revenue", "net_cash_debt", "diluted_shares"].includes(
                    key,
                  ) ? (
                    <DecimalField
                      key={key}
                      label={label}
                      value={editor.draft.base[key]}
                      onChange={(value) => updateBase(key, value)}
                    />
                  ) : (
                    <RatioField
                      key={key}
                      label={label}
                      value={editor.draft.base[key]}
                      onChange={(value) => updateBase(key, value)}
                    />
                  ),
                )}
              </div>
            </details>
          </>
        )}
        {reviewing && editor.model && (
          <section className="space-y-2" aria-label="Assumption changes">
            <h4 className="text-sm font-semibold">Assumption changes</h4>
            {changes.length ? (
              <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border">
                {changes.map((row) => (
                  <li
                    key={row.label}
                    className="flex flex-wrap justify-between gap-2 p-2.5 text-xs"
                  >
                    <span>{row.label}</span>
                    <span className="break-words tabular-nums">
                      <span className="text-muted-foreground">
                        {row.before}
                      </span>{" "}
                      → <strong>{row.after}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                The draft uses the accepted assumptions.
              </p>
            )}
          </section>
        )}
        <section
          aria-label="Draft calculation preview"
          className="space-y-4 rounded-lg border bg-background p-3 sm:p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold">
                {reviewing ? "Accepted vs. proposed" : "Draft impact"}
              </h4>
              <p className="mt-1 text-xs text-muted-foreground">
                {reviewing
                  ? "Review the valuation before recording your decision."
                  : "Recalculates as you edit."}
              </p>
            </div>
            {activePreview && (
              <Badge
                variant={
                  activePreview.outputs.status === "COMPLETE"
                    ? "outline"
                    : "secondary"
                }
              >
                {activePreview.outputs.status} · price{" "}
                {activePreview.outputs.price_status.replaceAll("_", " ")}
              </Badge>
            )}
          </div>
          {!inputsComplete && (
            <p className="text-xs text-muted-foreground">
              Complete every base, scenario and Year 1–5 assumption, then enter
              a rationale for each scenario to calculate this draft.
            </p>
          )}
          {previewBusy && (
            <p role="status" className="text-xs text-muted-foreground">
              Recalculating projections and normalized outputs…
            </p>
          )}
          {previewError && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 p-3">
              <p role="alert" className="text-xs text-destructive">
                {previewError}
              </p>
              {editor.model && /changed|conflict/i.test(previewError) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={reload}
                >
                  Reload current revision
                </Button>
              )}
            </div>
          )}
          {activePreview && (
            <>
              <div>
                {reviewing ? (
                  <OutputComparison
                    previous={editor.model?.current_revision.outputs ?? null}
                    proposed={activePreview.outputs}
                    enterprise={
                      activePreview.outputs.return_methodology.perspective ===
                      "ENTERPRISE"
                    }
                    currency={activePreview.model_currency}
                  />
                ) : (
                  <dl className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Weighted fair value / share
                      </dt>
                      <dd className="text-lg font-semibold tabular-nums">
                        {amount(
                          activePreview.outputs.weighted_fv,
                          activePreview.model_currency,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {activePreview.outputs.return_methodology
                          .perspective === "ENTERPRISE"
                          ? "Enterprise IRR"
                          : "Expected cash flow IRR"}
                      </dt>
                      <dd className="text-lg font-semibold tabular-nums">
                        {formatPercent(
                          activePreview.outputs.expected_cash_flow_irr,
                          2,
                          "Unavailable",
                        )}
                      </dd>
                    </div>
                  </dl>
                )}
                {reviewing &&
                  editor.model &&
                  editor.model.current_revision.outputs.price_observation_id !==
                    activePreview.outputs.price_observation_id && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      The accepted revision and the draft use different price
                      observations. Price-dependent returns reflect both the
                      quote and the assumptions.
                    </p>
                  )}
                {(activePreview.outputs.price_unavailable_reason ||
                  activePreview.outputs.irr_unavailable_reason) && (
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    {activePreview.outputs.price_unavailable_reason ??
                      activePreview.outputs.irr_unavailable_reason}
                  </p>
                )}
              </div>
              {reviewing && (
                <details className="space-y-2 rounded-md border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Ten-year projection comparison
                  </summary>
                  <div className="my-2">
                    <DraftScenarioSwitch
                      label="Projection scenario"
                      value={selectedScenario}
                      onChange={setSelectedScenario}
                    />
                  </div>
                  <ProjectionReview
                    model={editor.model}
                    preview={activePreview}
                    scenarioName={selectedScenario}
                  />
                </details>
              )}
            </>
          )}
        </section>
        {reviewing && (
          <>
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium">
                Source URL or reference (optional)
              </span>
              <input
                value={editor.draft.source}
                onChange={(event) =>
                  onChange({
                    ...editor,
                    draft: { ...editor.draft, source: event.target.value },
                  })
                }
                maxLength={1000}
                placeholder="Filing, transcript, research note or source URL"
                className="min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium">Revision rationale</span>
              <textarea
                required
                minLength={1}
                maxLength={4000}
                value={editor.draft.rationale}
                onChange={(event) =>
                  onChange({
                    ...editor,
                    draft: { ...editor.draft, rationale: event.target.value },
                  })
                }
                rows={3}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </label>
          </>
        )}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 p-3">
            <p role="alert" className="text-sm">
              {error}
            </p>
            {needsReload && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={reload}
              >
                Reload current revision
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {reviewing ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReviewKey(null)}
              >
                Edit assumptions
              </Button>
              <Button
                type="submit"
                disabled={
                  busy ||
                  needsReload ||
                  !activePreview ||
                  previewBusy ||
                  !editor.draft.rationale.trim()
                }
              >
                {busy
                  ? "Accepting revision…"
                  : editor.model
                    ? "Accept model revision"
                    : "Create model with revision 1"}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              disabled={
                busy || !activePreview || (!editor.model && !editor.name.trim())
              }
              onClick={() => setReviewKey(requestKey)}
            >
              Review revision
            </Button>
          )}
        </div>
      </fieldset>
    </form>
  );
}

type DcfExplorerProps = EditorIntegration & {
  companyId: string;
  listings: ValuationListing[];
  embedded?: boolean;
  focusedModelId?: string;
  inspectionOnly?: boolean;
};
export function CanonicalDcfExplorer(props: DcfExplorerProps) {
  return (
    <DcfExplorer
      key={props.companyId + ":" + (props.focusedModelId ?? "new")}
      {...props}
    />
  );
}
function DcfExplorer({
  companyId,
  listings,
  embedded = false,
  focusedModelId,
  directEdit = false,
  inspectionOnly = false,
  onDone,
  onDraftStateChange,
}: DcfExplorerProps) {
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-models`,
    isFinancialModels,
  );
  const [edited, setEditor] = useState<EditorState | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inspected, setInspected] = useState<
    Record<string, FinancialModelRevision | undefined>
  >({});
  const models = (state.data ?? []).filter(
    (model) => !focusedModelId || model.id === focusedModelId,
  );

  const initial = (model: FinancialModel | null): EditorState => ({
    model,
    name: model?.model_name ?? "Operating UFCF DCF",
    listingId:
      model?.valuation_listing.id ??
      (listings.length === 1 ? listings[0].id : ""),
    currency: model?.model_currency ?? "",
    draft: model ? dcfDraftFromRevision(model.current_revision) : emptyDraft(),
  });
  const directModel = focusedModelId
    ? models.find((model) => model.id === focusedModelId)
    : null;
  const editor =
    edited ??
    (directEdit && state.data && (!focusedModelId || directModel)
      ? initial(directModel ?? null)
      : null);
  const displayedModels = directEdit || editor ? [] : models;
  const dirty =
    !!edited &&
    JSON.stringify(edited) !== JSON.stringify(initial(edited.model));
  useDraftProtection(dirty, busy, onDraftStateChange);
  const beginRevision = (model: FinancialModel | null) => {
    setNotice(null);
    setError(null);
    setNeedsReload(false);
    setEditor(initial(model));
  };
  const beginCreate = () => beginRevision(null);
  const cancelEditor = () => {
    if (busy || (dirty && !window.confirm("Discard this model draft?"))) return;
    setEditor(null);
    setError(null);
    onDone?.(false);
  };
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor || busy || needsReload || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const revision: FinancialModelRevisionCreate = {
      base_revision_id: editor.model?.current_revision_id ?? null,
      source_revision_id: null,
      actor: "LOCAL_USER",
      source: editor.draft.source.trim() || "Company Explorer",
      rationale: editor.draft.rationale,
      effective_at: new Date().toISOString(),
      base: editor.draft.base,
      scenarios: editor.draft.scenarios,
    };
    const path = editor.model
      ? `financial-models/${editor.model.id}/revisions`
      : `companies/${encodeURIComponent(companyId)}/financial-models`;
    const body: FinancialModelCreate | FinancialModelRevisionCreate =
      editor.model
        ? revision
        : {
            model_type: "UFCF_DCF_10Y_FADE",
            model_name: editor.name,
            valuation_listing_id: editor.listingId,
            model_currency: editor.currency,
            source_model_key: null,
            initial_revision: revision,
          };
    try {
      const response = await fetch(`/api/research/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        setNeedsReload(response.status === 409 || response.status >= 500);
        setError(
          typeof result === "object" && result !== null && "detail" in result
            ? String(result.detail)
            : "The model revision could not be accepted.",
        );
      } else if (
        editor.model
          ? !isFinancialModelRevisionDetail(result) ||
            result.model_id !== editor.model.id ||
            result.base_revision_id !== editor.model.current_revision_id
          : !isFinancialModel(result) ||
            result.valuation_listing.id !== editor.listingId ||
            result.company_id !== companyId
      ) {
        setNeedsReload(true);
        setError(
          "The accepted model response failed contract validation. Reload before retrying.",
        );
      } else {
        const accepted = result as FinancialModelRevision;
        const previous = editor.model?.current_revision;
        const changed = previous
          ? comparedOutputFields.filter(
              (key) =>
                !sameDecimal(previous.outputs[key], accepted.outputs[key]),
            ).length
          : 0;
        const number = editor.model
          ? accepted.revision_number
          : (result as FinancialModel).current_revision.revision_number;
        setEditor(null);
        setNotice(
          editor.model
            ? `Revision ${number} accepted. ${changed} normalized outputs changed. The prior revision remains in history.`
            : `First model revision ${number} accepted with its calculated outputs and projections.`,
        );
        state.retry();
        onDone?.(true);
      }
    } catch {
      setNeedsReload(true);
      setError(
        "Acceptance could not be confirmed. Reload the accepted revision before retrying.",
      );
    } finally {
      setBusy(false);
      saving.current = false;
    }
  };

  const inspectRevision = async (modelId: string, revisionId: string) => {
    if (inspected[revisionId]) return;
    try {
      const response = await fetch(
        `/api/research/financial-models/${modelId}/revisions/${revisionId}`,
        { cache: "no-store" },
      );
      const result: unknown = await response.json();
      if (
        response.ok &&
        isFinancialModelRevisionDetail(result) &&
        result.id === revisionId &&
        result.model_id === modelId
      )
        setInspected((current) => ({ ...current, [revisionId]: result }));
    } catch {
      // The summary remains available if the detailed historical read is offline.
    }
  };

  return (
    <section
      id="canonical-models"
      aria-labelledby={embedded ? undefined : "canonical-models-title"}
      aria-label={embedded ? "Discounted cash flow model" : undefined}
      className="space-y-4"
    >
      {!embedded && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="canonical-models-title" className="text-xl font-semibold">
              Discounted cash flow models
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
              Compare ten-year cash flow scenarios, their fair values and the
              assumptions behind each accepted revision.
            </p>
          </div>
          {!inspectionOnly && state.data && !editor && (
            <Button variant="outline" onClick={beginCreate}>
              {models.length === 0 ? "Create first DCF model" : "Add DCF model"}
            </Button>
          )}
        </div>
      )}

      {!state.data && (
        <PendingOrError error={state.error} retry={state.retry} />
      )}
      {notice && (
        <p
          role="status"
          className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm"
        >
          {notice}
        </p>
      )}
      {state.data && models.length === 0 && !editor && (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No discounted cash flow model has been accepted for this company.
        </p>
      )}

      {displayedModels.map((model) => {
        const output = model.current_revision.outputs;
        return (
          <Card key={model.id} className="min-w-0 shadow-none">
            <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">
                    {model.model_name}
                  </CardTitle>
                  <Badge
                    variant={
                      output.status === "COMPLETE" ? "default" : "secondary"
                    }
                  >
                    {output.status}
                  </Badge>
                </div>
                <p className="mt-1 break-words text-xs text-muted-foreground">
                  {model.valuation_listing.ticker} ·{" "}
                  {model.valuation_listing.venue} · {model.model_currency} ·
                  revision {model.current_revision.revision_number}
                </p>
              </div>
              {!inspectionOnly && !editor && (
                <Button variant="outline" onClick={() => beginRevision(model)}>
                  Revise assumptions
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <OutputValue
                  label="Bear fair value / share"
                  value={output.bear_fv}
                  currency={model.model_currency}
                />
                <OutputValue
                  label="Base fair value / share"
                  value={output.base_fv}
                  currency={model.model_currency}
                />
                <OutputValue
                  label="Bull fair value / share"
                  value={output.bull_fv}
                  currency={model.model_currency}
                />
                <OutputValue
                  label="Weighted fair value / share"
                  value={output.weighted_fv}
                  currency={model.model_currency}
                />
                <OutputValue
                  label="Weighted upside"
                  value={output.weighted_upside}
                  ratio
                />
                <OutputValue
                  label="Expected cash-flow IRR"
                  value={output.expected_cash_flow_irr}
                  ratio
                />
                <OutputValue label="Hurdle" value={output.hurdle} ratio />
                <OutputValue
                  label="Expected excess"
                  value={output.expected_excess}
                  ratio
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
                <Badge
                  variant={
                    output.price_status === "FRESH" ? "outline" : "secondary"
                  }
                >
                  Price basis {output.price_status.replaceAll("_", " ")}
                </Badge>
                <span className="text-muted-foreground">
                  Price basis at calculation:{" "}
                  {output.current_price === null
                    ? "Not available"
                    : `${amount(output.current_price, output.model_currency)} · ${output.price_effective_at ? date(output.price_effective_at) : "date not supplied"}`}
                </span>

                <span className="text-muted-foreground">
                  Forward Fundamental CAGR:{" "}
                  {output.forward_fundamental_cagr === null
                    ? "not produced by this DCF type"
                    : percent(output.forward_fundamental_cagr)}
                </span>
              </div>
              {(output.price_unavailable_reason ||
                output.irr_unavailable_reason) && (
                <p className="text-xs leading-5 text-muted-foreground">
                  {output.price_unavailable_reason ??
                    output.irr_unavailable_reason}
                </p>
              )}
              <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                <p>
                  Accepted {date(model.current_revision.recorded_at)} ·
                  effective {date(model.current_revision.effective_at)} ·{" "}
                  {model.current_revision.actor}
                </p>
                <p className="break-words">
                  {model.current_revision.source ?? "Source not recorded"} ·{" "}
                  {model.current_revision.rationale}
                </p>
              </div>
              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  Edit with Google Sheets
                </summary>
                <div className="mt-3">
                  {model.source_model_key && (
                    <p className="mb-2 text-xs text-muted-foreground">
                      Workbook model · {model.source_model_key}
                    </p>
                  )}
                  <ModelContractSync
                    modelId={model.id}
                    ticker={model.valuation_listing.ticker}
                    onImported={() => {
                      setNotice(
                        "External model revision accepted and added to history.",
                      );
                      state.retry();
                      onDone?.(true);
                    }}
                  />
                </div>
              </details>

              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  Accepted assumptions and derived projections
                </summary>
                <div className="mt-4 space-y-4">
                  <RevisionInspection revision={model.current_revision} />
                </div>
              </details>
              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  Revision history ({model.history.length})
                </summary>
                {model.history.filter(
                  (revision) => revision.id !== model.current_revision_id,
                ).length === 0 ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    This is the first accepted revision.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {model.history
                      .filter(
                        (revision) => revision.id !== model.current_revision_id,
                      )
                      .map((revision) => (
                        <li
                          key={revision.id}
                          className="rounded-md bg-secondary/40 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium">
                              Revision {revision.revision_number}
                            </p>
                            <Badge variant="outline">
                              {revision.actor} · {revision.outputs.status}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Effective {date(revision.effective_at)} · recorded{" "}
                            {date(revision.recorded_at)} ·{" "}
                            {revision.source ?? "source not recorded"}
                          </p>
                          <p className="mt-2 break-words text-xs">
                            {revision.rationale}
                          </p>
                          <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
                            <span>
                              Weighted FV ·{" "}
                              {amount(
                                revision.outputs.weighted_fv,
                                model.model_currency,
                              )}
                            </span>
                            <span>
                              Expected IRR ·{" "}
                              {percent(revision.outputs.expected_cash_flow_irr)}
                            </span>
                            <span>
                              Data state ·{" "}
                              {revision.outputs.price_status.replaceAll(
                                "_",
                                " ",
                              )}
                            </span>
                          </div>
                          {!inspected[revision.id] ? (
                            <Button
                              type="button"
                              variant="link"
                              className="mt-2 h-auto px-0 text-xs"
                              onClick={() =>
                                void inspectRevision(model.id, revision.id)
                              }
                            >
                              Inspect and compare with current revision
                            </Button>
                          ) : (
                            <div className="mt-3 border-t pt-3">
                              <RevisionInspection
                                revision={inspected[revision.id]!}
                              />
                              <RevisionComparison
                                previous={inspected[revision.id]!}
                                current={model.current_revision}
                                currency={model.model_currency}
                              />
                            </div>
                          )}
                        </li>
                      ))}
                  </ul>
                )}
              </details>
            </CardContent>
          </Card>
        );
      })}

      {editor && (
        <ModelEditor
          companyId={companyId}
          editor={editor}
          listings={listings}
          busy={busy}
          needsReload={needsReload}
          error={error}
          cancel={cancelEditor}
          reload={() => {
            if (
              dirty &&
              !window.confirm(
                "Discard the draft and load the current revision?",
              )
            )
              return;
            setEditor(null);
            setError(null);
            setNeedsReload(false);
            state.retry();
          }}
          save={(event) => void save(event)}
          onChange={setEditor}
        />
      )}
    </section>
  );
}

function ModelContractSync({
  modelId,
  ticker,
  onImported,
}: {
  modelId: string;
  ticker: string;
  onImported: () => void;
}) {
  const [contract, setContract] = useState<FinancialModelContract | null>(null);
  const [preview, setPreview] = useState<FinancialModelContractPreview | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const exportContract = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/research/financial-models/${modelId}/contract`,
        { cache: "no-store" },
      );
      const data: unknown = await response.json();
      if (!response.ok || !isFinancialModelContract(data))
        throw new Error("The portable contract could not be verified.");
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${ticker.toLowerCase()}-model-contract-v1.json`;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(
        "Contract exported. Use the Google Sheets adapter, then upload its edited JSON for review.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The model contract could not be exported.",
      );
    } finally {
      setBusy(false);
    }
  };

  const previewFile = async (file: File | undefined) => {
    setError(null);
    setNotice(null);
    setContract(null);
    setPreview(null);
    if (!file) return;
    setBusy(true);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isFinancialModelContract(parsed))
        throw new Error("This file is not a valid version 1 model contract.");
      if (parsed.model.model_id !== modelId)
        throw new Error("This contract belongs to a different model.");
      const response = await fetch(
        `/api/research/financial-models/${modelId}/contract/preview`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed),
        },
      );
      const data: unknown = await response.json();
      if (!response.ok)
        throw new Error(
          typeof data === "object" && data !== null && "detail" in data
            ? String(data.detail)
            : "The external revision could not be previewed.",
        );
      if (
        !isFinancialModelContractPreview(data) ||
        data.model_id !== modelId ||
        (data.status === "READY" &&
          data.base_revision_id !== parsed.base_revision.revision_id)
      )
        throw new Error("The preview response failed contract validation.");
      setContract(parsed);
      setPreview(data);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The selected contract could not be read.",
      );
    } finally {
      setBusy(false);
    }
  };

  const importContract = async () => {
    if (!contract || preview?.status !== "READY") return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/research/financial-models/${modelId}/contract/import`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(contract),
        },
      );
      const data: unknown = await response.json();
      if (!response.ok)
        throw new Error(
          typeof data === "object" && data !== null && "detail" in data
            ? String(data.detail)
            : "The external revision could not be accepted.",
        );
      if (
        !isFinancialModelContractImport(data) ||
        data.model.id !== modelId ||
        data.revision.model_id !== modelId
      )
        throw new Error("The accepted revision response failed validation.");
      setContract(null);
      setPreview(null);
      onImported();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The external revision could not be accepted.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="External model editing"
      className="space-y-3 rounded-lg border bg-secondary/15 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Google Sheets round trip</h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
            Export the versioned JSON contract, edit assumptions in the Sheets
            adapter, then preview the uploaded contract. Acceptance creates a
            new application revision.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void exportContract()}
        >
          Export contract
        </Button>
      </div>
      <label className="flex flex-col gap-1 text-xs font-medium sm:max-w-sm">
        Preview edited contract
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(event) => void previewFile(event.currentTarget.files?.[0])}
          className="block w-full rounded-md border bg-background px-3 py-2 text-xs file:mr-3 file:rounded file:border-0 file:bg-secondary file:px-2 file:py-1 file:text-xs"
        />
      </label>
      {busy && (
        <p role="status" className="text-xs text-muted-foreground">
          Checking portable model state…
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      )}
      {preview && (
        <div className="space-y-3 border-t pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">
                Preview: {preview.status.replaceAll("_", " ")}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {preview.reason ??
                  `Based on revision ${contract?.base_revision.revision_number}; current revision ${preview.current_revision_number}.`}
              </p>
              <p className="mt-1 break-all text-xs text-muted-foreground">
                {preview.actor} · {preview.source ?? "source not supplied"} ·
                external id {preview.source_revision_id} · effective{" "}
                {date(preview.effective_at)}
              </p>
            </div>
            {preview.status === "READY" && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void importContract()}
              >
                Accept as revision {preview.proposed_revision_number}
              </Button>
            )}
          </div>
          {preview.changes.length > 0 ? (
            <details open className="rounded-md border bg-background p-3">
              <summary className="cursor-pointer text-xs font-medium">
                Assumption and rationale changes ({preview.changes.length})
              </summary>
              <ul className="mt-2 max-h-64 space-y-2 overflow-auto text-xs">
                {preview.changes.map((change) => (
                  <li key={change.path} className="grid gap-1 sm:grid-cols-3">
                    <span className="break-all font-medium">{change.path}</span>
                    <span className="break-all text-muted-foreground">
                      Was: {change.previous ?? "not set"}
                    </span>
                    <span className="break-all">
                      Now: {change.proposed ?? "not set"}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <p className="text-xs text-muted-foreground">
              No candidate input or rationale changes.
            </p>
          )}
          {preview.output_changes.length > 0 && (
            <details className="rounded-md border bg-background p-3">
              <summary className="cursor-pointer text-xs font-medium">
                Server recalculation differences (
                {preview.output_changes.length})
              </summary>
              <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs">
                {preview.output_changes.map((change) => (
                  <li key={change.path} className="break-words">
                    <span className="font-medium">{change.path}</span>:{" "}
                    {change.previous ?? "unavailable"} →{" "}
                    {change.proposed ?? "unavailable"}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

function OutputValue({
  label,
  value,
  currency,
  ratio,
}: {
  label: string;
  value: string | null;
  currency?: string;
  ratio?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-md bg-secondary/40 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold tabular-nums">
        {ratio ? percent(value) : amount(value, currency ?? "USD")}
      </p>
    </div>
  );
}
