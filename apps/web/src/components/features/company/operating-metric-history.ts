import type { ComponentProps } from "react";
import type {
  CompanyAgentContext,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import type { MetricHistoryChart } from "./metric-history-chart";

type Chart = ComponentProps<typeof MetricHistoryChart>;
type Series = Chart["series"][number];
type Point = Series["points"][number];
type Definition = CompanyAgentContext["metric_definitions"][number];
type Observation = CompanyAgentContext["metric_observations"][number];
type Guidance = CompanyAgentContext["guidance_observations"][number];
type Driver =
  CompanyAgentContext["native_models"][number]["driver_projections"][number];
type NativeValue = Observation | Guidance | Driver;
type NativeSeries = {
  id: string;
  label: string;
  kind: Series["kind"];
  points: Point[];
};

export function operatingEvidence(
  definitions: Definition[],
  evidence: ModelInputEvidence[],
  partialDefinitions: boolean,
) {
  const byId = new Map(
    definitions.map((definition) => [
      definition.metric_id.toLowerCase(),
      definition.id,
    ]),
  );
  const aliases = new Map<string, Set<string>>();
  for (const definition of definitions) {
    for (const alias of [
      definition.display_name,
      definition.metric_id.split(".").at(-1),
    ]) {
      if (!alias) continue;
      const key = alias.trim().toLowerCase();
      const matches = aliases.get(key) ?? new Set<string>();
      matches.add(definition.id);
      aliases.set(key, matches);
    }
  }
  const byDefinition = new Map<string, ModelInputEvidence[]>();
  const unmatched: ModelInputEvidence[] = [];
  for (const row of evidence) {
    const name = row.metric.trim().toLowerCase();
    const candidates = aliases.get(name);
    const id =
      byId.get(name) ??
      (!partialDefinitions && candidates?.size === 1
        ? [...candidates][0]
        : undefined);
    if (!id) {
      unmatched.push(row);
      continue;
    }
    const rows = byDefinition.get(id) ?? [];
    rows.push(row);
    byDefinition.set(id, rows);
  }
  return { byDefinition, unmatched };
}

// Guidance and model driver are provenance tags in the native schema.
// Only their referenced definition can supply an economic measurement basis.
export function operatingBasis(row: NativeValue, defaultBasis?: string | null) {
  if (
    (row.basis === "COMPANY_GUIDANCE" && "lower_value" in row) ||
    (row.basis === "MODEL_DRIVER" && "scenario" in row)
  )
    return defaultBasis || row.basis;
  return row.basis;
}

function axisLabel(row: NativeValue) {
  const multiple = row.scale.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  const scale =
    (
      {
        "1": "",
        "1000": "thousand",
        "1000000": "million",
        "1000000000": "billion",
      } as Record<string, string>
    )[multiple] ?? `× ${multiple}`;
  return [
    scale,
    row.currency,
    row.unit === "currency" && row.currency
      ? ""
      : row.unit.replaceAll("_", " "),
  ]
    .filter(Boolean)
    .join(" ");
}

export function operatingMetricHistory(
  context: CompanyAgentContext,
  metric: Definition,
) {
  const groups = new Map<
    string,
    {
      title: string;
      unit: string;
      cadence: Chart["cadence"];
      series: Map<string, NativeSeries>;
      periodStarts: Map<string, Set<string>>;
    }
  >();
  let omitted = false;
  function add(
    row: NativeValue,
    id: string,
    label: string,
    kind: Series["kind"],
    value: string | null,
    asOf: string | null,
    source?: string,
  ) {
    if (row.metric_id !== metric.metric_id) return;
    if (
      !value ||
      !Number.isFinite(Number(value)) ||
      !row.metric_definition_id ||
      row.metric_definition_id !== metric.id ||
      !row.basis ||
      !row.unit ||
      !row.scale ||
      !row.scope_json ||
      ((metric.currency_policy === "REQUIRED" || row.unit === "currency") &&
        !row.currency)
    ) {
      omitted = true;
      return;
    }
    const basis = operatingBasis(row, metric.default_basis);
    const scope = Object.entries(row.scope_json).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    const scale = row.scale.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
    const key = JSON.stringify([
      row.metric_definition_id,
      row.period_type,
      scope,
      row.unit,
      scale,
      row.currency,
      basis,
    ]);
    let group = groups.get(key);
    if (!group) {
      const cadence =
        row.period_type === "QUARTER"
          ? "quarterly"
          : row.period_type === "FY"
            ? "annual"
            : row.period_type === "HALF_YEAR"
              ? "half-year"
              : "other";
      const scopeLabel = scope
        .map(
          ([k, v]) => `${k} · ${typeof v === "string" ? v : JSON.stringify(v)}`,
        )
        .join(", ");
      const periodLabel =
        cadence === "other" ? row.period_type.toLowerCase() : cadence;
      group = {
        title: [
          metric.display_name,
          periodLabel,
          scopeLabel,
          basis.toLowerCase().replaceAll("_", " "),
        ]
          .filter(Boolean)
          .join(" · "),
        unit: axisLabel(row),
        cadence,
        series: new Map(),
        periodStarts: new Map(),
      };
      groups.set(key, group);
    }
    const starts = group.periodStarts.get(row.period_end) ?? new Set<string>();
    starts.add(row.period_start);
    group.periodStarts.set(row.period_end, starts);
    let series = group.series.get(id);
    if (!series) {
      series = { id, label, kind, points: [] };
      group.series.set(id, series);
    }
    const fiscal =
      "fiscal_year" in row && row.fiscal_year && row.period_type === "FY"
        ? `FY ${row.fiscal_year}`
        : "fiscal_year" in row &&
            row.fiscal_year &&
            row.fiscal_quarter &&
            row.period_type === "QUARTER"
          ? `Q${row.fiscal_quarter} FY${row.fiscal_year}`
          : row.period_end;
    series.points.push({
      id: `${row.id}/${id}`,
      periodEnd: row.period_end,
      periodLabel: fiscal,
      value,
      asOf,
      source,
    });
  }
  for (const actual of context.metric_observations) {
    if (!actual.is_current || actual.metric_id !== metric.metric_id) continue;
    if (
      !["VERIFIED", "RESTATED"].includes(actual.quality_status) ||
      actual.value_qualifier !== "EQ"
    ) {
      omitted = true;
      continue;
    }
    add(
      actual,
      "actual",
      "Reported actual",
      "actual",
      actual.value,
      actual.reported_at,
      actual.source_reference,
    );
  }
  for (const guidance of context.guidance_observations) {
    if (!guidance.is_current || guidance.metric_id !== metric.metric_id)
      continue;
    if (guidance.status !== "ACTIVE") {
      omitted = true;
      continue;
    }
    if (guidance.value_qualifier === "RANGE") {
      if (guidance.lower_value !== null && guidance.upper_value !== null) {
        add(
          guidance,
          "guidance-low",
          "Management guidance · low",
          "guidance",
          guidance.lower_value,
          guidance.issued_at,
          guidance.source_reference,
        );
        add(
          guidance,
          "guidance-high",
          "Management guidance · high",
          "guidance",
          guidance.upper_value,
          guidance.issued_at,
          guidance.source_reference,
        );
      } else omitted = true;
    } else if (
      guidance.value_qualifier === "EQ" &&
      guidance.midpoint_value !== null
    )
      add(
        guidance,
        "guidance",
        "Management guidance",
        "guidance",
        guidance.midpoint_value,
        guidance.issued_at,
        guidance.source_reference,
      );
    else omitted = true;
  }
  for (const model of context.native_models) {
    for (const driver of model.driver_projections) {
      if (driver.metric_id !== metric.metric_id) continue;
      if (
        driver.value_qualifier !== "EQ" ||
        !driver.revision_id ||
        driver.revision_id !== model.accepted_revision.id
      ) {
        omitted = true;
        continue;
      }
      add(
        driver,
        `${driver.revision_id}/${driver.scenario}`,
        `${model.model_name} · ${driver.scenario.toLowerCase()} case · rev ${model.accepted_revision.revision_number}`,
        "model",
        driver.value,
        driver.recorded_at,
      );
    }
  }
  const charts: Pick<Chart, "title" | "unit" | "cadence" | "series">[] = [];
  for (const group of groups.values()) {
    const series: NativeSeries[] = [];
    for (const entry of group.series.values()) {
      const counts = new Map<string, number>();
      for (const p of entry.points)
        counts.set(p.periodEnd, (counts.get(p.periodEnd) ?? 0) + 1);
      const points = entry.points.filter(
        (p) =>
          counts.get(p.periodEnd) === 1 &&
          group.periodStarts.get(p.periodEnd)?.size === 1,
      );
      if (points.length !== entry.points.length) omitted = true;
      if (points.length)
        series.push({
          ...entry,
          points: points.sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)),
        });
    }
    if (series.length)
      charts.push({
        title: group.title,
        unit: group.unit,
        cadence: group.cadence,
        series,
      });
  }
  return { charts, omitted };
}
