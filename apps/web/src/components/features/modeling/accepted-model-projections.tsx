"use client";
import { useState } from "react";
import type {
  DcfScenario,
  ExtendedFinancialModel,
  FinancialModel,
} from "@/lib/domain-contracts";
import { useChartWidth } from "@/hooks/use-chart-width";
import { formatNumber, percent } from "@/lib/display";
import { DraftScenarioSwitch } from "./assumption-editor-controls";
type ProjectionsProps = { model: FinancialModel | ExtendedFinancialModel };
export function AcceptedModelProjections({ model }: ProjectionsProps) {
  return <Projections key={model.id} model={model} />;
}
function Projections({ model }: ProjectionsProps) {
  const [scenario, setScenario] = useState<DcfScenario>("BASE");
  const rev = model.current_revision;
  const [year, setYear] = useState(1);
  const { containerRef, width } = useChartWidth();
  const cases = ["BEAR", "BASE", "BULL"] as const;
  const series = cases.map((name) => {
    const definition = rev.scenarios.find((r) => r.scenario === name);
    const rows = rev.projections
      .filter((r) =>
        "scenario" in r
          ? r.scenario === name
          : definition && "id" in definition && r.scenario_id === definition.id,
      )
      .sort((a, b) => a.forecast_year - b.forecast_year);
    const points = rows.map((r) => ({
      year: r.forecast_year,
      value:
        "net_income_per_share" in r
          ? r.net_income_per_share
          : "owner_cash_flow_per_share" in r
            ? r.owner_cash_flow_per_share
            : r.unlevered_free_cash_flow,
    }));
    return { name, rows, points };
  });
  const selectedCase = series.find((r) => r.name === scenario)!;
  const selected = selectedCase.rows;
  const residual = model.model_type === "RESIDUAL_INCOME_10Y_FADE",
    dcf = model.model_type === "UFCF_DCF_10Y_FADE";
  const metric = residual
    ? "Earnings per share"
    : dcf
      ? "Free cash flow"
      : "Owner cash flow per share";
  const unit = dcf
    ? `${model.model_currency} bn`
    : `${model.model_currency} / share`;
  const values = series.flatMap((s) =>
    s.points.flatMap((r) =>
      r.value === null || !Number.isFinite(Number(r.value))
        ? []
        : [Number(r.value)],
    ),
  );
  const min = Math.min(...values),
    max = Math.max(...values);
  const pad = Math.max(
    (max - min) * 0.08,
    max === min ? Math.max(Math.abs(max) * 0.05, 0.01) : 0,
  );
  const low = min - pad,
    high = max + pad;
  const left = 56,
    right = width - 14,
    top = 15,
    bottom = 155;
  const x = (n: number) => left + ((n - 1) / 9) * (right - left);
  const y = (n: number) => bottom - ((n - low) / (high - low)) * (bottom - top);
  const tick = (n: number) =>
    new Intl.NumberFormat("en", {
      notation: "compact",
      maximumSignificantDigits: 3,
    }).format(n);
  const colors = ["var(--chart-3)", "var(--chart-1)", "var(--chart-2)"];
  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-5"
      aria-label="Accepted projections"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Accepted projections</h4>
        <DraftScenarioSwitch
          label="Accepted projection scenario"
          value={scenario}
          onChange={setScenario}
        />
      </div>
      {values.length > 0 && (
        <div ref={containerRef} className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {metric} · {unit}
          </p>
          <svg
            role="img"
            aria-label={`Accepted ${metric.toLowerCase()} by forecast year for Bear, Base and Bull cases in ${unit}`}
            viewBox={`0 0 ${width} 182`}
            className="w-full"
            onPointerMove={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              const position =
                ((event.clientX - bounds.left) / bounds.width) * width;
              setYear(
                Math.min(
                  10,
                  Math.max(
                    1,
                    1 + Math.round((9 * (position - left)) / (right - left)),
                  ),
                ),
              );
            }}
          >
            {[high, (high + low) / 2, low].map((n, i) => (
              <g key={i}>
                <line
                  x1={left}
                  x2={right}
                  y1={y(n)}
                  y2={y(n)}
                  className="stroke-border"
                  strokeDasharray="3 4"
                />
                <text
                  x={left - 7}
                  y={y(n) + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[11px]"
                >
                  {tick(n)}
                </text>
              </g>
            ))}
            {[1, 5, 10].map((n) => (
              <text
                key={n}
                x={x(n)}
                y="175"
                textAnchor={n === 1 ? "start" : n === 10 ? "end" : "middle"}
                className="fill-muted-foreground text-[11px]"
              >
                Year {n}
              </text>
            ))}
            <line
              x1={x(year)}
              x2={x(year)}
              y1={top}
              y2={bottom}
              className="stroke-muted-foreground"
              strokeDasharray="2 4"
            />
            {series.map((line, i) => {
              let previous = -1;
              const path = line.points
                .map((p) => {
                  if (p.value === null || !Number.isFinite(Number(p.value)))
                    return "";
                  const start = p.year !== previous + 1;
                  previous = p.year;
                  return `${start ? "M" : "L"} ${x(p.year)} ${y(Number(p.value))}`;
                })
                .join(" ");
              const current = line.points.find((r) => r.year === year);
              return (
                <g key={line.name} stroke={colors[i]}>
                  <path
                    d={path}
                    fill="none"
                    strokeWidth={line.name === scenario ? 3 : 1.5}
                    strokeDasharray={["2 4", undefined, "7 4"][i]}
                  />
                  {current?.value != null && (
                    <circle
                      cx={x(year)}
                      cy={y(Number(current.value))}
                      r={line.name === scenario ? 4 : 2.5}
                      fill={colors[i]}
                    />
                  )}
                </g>
              );
            })}
          </svg>
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <label className="flex items-center gap-2">
              Inspect year
              <select
                aria-label="Inspect forecast year"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="min-h-9 rounded-md border bg-background px-2"
              >
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <dl className="flex flex-wrap gap-x-4 gap-y-1">
              {series.map((line, i) => (
                <div key={line.name} className="flex gap-1">
                  <dt className="text-muted-foreground">
                    <span aria-hidden="true" style={{ color: colors[i] }}>
                      ●{" "}
                    </span>
                    {line.name[0] + line.name.slice(1).toLowerCase()}
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    {formatNumber(
                      line.points.find((r) => r.year === year)?.value ?? null,
                      2,
                      "—",
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      <details className="rounded-md border">
        <summary className="cursor-pointer px-3 py-2 text-xs font-medium">
          {scenario[0] + scenario.slice(1).toLowerCase()} projection table
        </summary>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs tabular-nums">
            <caption className="p-2 text-left text-muted-foreground">
              Revision {rev.revision_number} · {model.model_currency}
            </caption>
            <thead className="bg-secondary/50">
              <tr>
                {[
                  "Year",
                  residual ? "ROE" : "Revenue · bn",
                  residual
                    ? "EPS / share"
                    : dcf
                      ? "Free cash flow · bn"
                      : "Owner cash flow / share",
                ].map((k) => (
                  <th key={k} scope="col" className="p-2">
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {selected.map((row) => (
                <tr key={row.forecast_year} className="border-t">
                  <th scope="row" className="p-2">
                    {row.forecast_year}
                  </th>
                  <td className="p-2">
                    {"return_on_equity" in row
                      ? percent(row.return_on_equity)
                      : "revenue" in row
                        ? formatNumber(row.revenue, 2, "—")
                        : "—"}
                  </td>
                  <td className="p-2">
                    {formatNumber(
                      "net_income_per_share" in row
                        ? row.net_income_per_share
                        : "owner_cash_flow_per_share" in row
                          ? row.owner_cash_flow_per_share
                          : "unlevered_free_cash_flow" in row
                            ? row.unlevered_free_cash_flow
                            : null,
                      2,
                      "—",
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!selected.length && (
            <p className="p-3 text-xs">
              No projections available for this case.
            </p>
          )}
        </div>
      </details>
    </section>
  );
}
