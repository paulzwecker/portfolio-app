import type {
  CompanyFinancialStatements,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import { quantity } from "@/lib/display";
import type {
  MetricHistoryCadence,
  MetricHistoryKind,
  MetricHistoryPoint,
  MetricHistorySeries,
} from "../metric-history-chart";
import { consensusProviderLabel, unitLabel } from "./financial-series";

export const evidenceLabels: Record<ModelInputEvidence["kind"], string> = {
  REPORTED_ACTUAL: "Reported actual",
  ANALYST_CONSENSUS: "Analyst consensus",
  ANALYST_ESTIMATE: "Individual analyst estimate",
  MANAGEMENT_GUIDANCE: "Management guidance",
};
const evidenceKinds: Record<ModelInputEvidence["kind"], MetricHistoryKind> = {
  REPORTED_ACTUAL: "actual",
  ANALYST_CONSENSUS: "consensus",
  ANALYST_ESTIMATE: "estimate",
  MANAGEMENT_GUIDANCE: "guidance",
};
export const metricKey = (metric: string) =>
  metric.trim().toLowerCase().replace(/\s+/g, "_");
const basisKey = (basis: string) =>
  basis.trim().toLowerCase().replace(/\s+/g, " ");
const comparatorBasis =
  "historical pre-results comparator cited at publication; original collection cutoff unknown";

export function fiscalHalf(label: string): 1 | 2 | null {
  const fiscal = label.trim().toUpperCase();
  const match =
    /^(?:H([12])|([12])H)\s*(?:FY\s*)?\d{4}$/.exec(fiscal) ??
    /^(?:FY\s*)?\d{4}\s*[-·/]?\s*(?:H([12])|([12])H)$/.exec(fiscal);
  const half = match?.[1] ?? match?.[2];
  return half === "1" ? 1 : half === "2" ? 2 : null;
}

export function evidenceCadence(label: string): MetricHistoryCadence {
  const fiscal = label.trim().toUpperCase();
  if (/^(?:FY\s*\d{4}|\d{4}\s*FY)$/.test(fiscal)) return "annual";
  if (fiscalHalf(fiscal)) return "half-year";
  if (
    /^(?:Q[1-4]\s*(?:FY\s*)?\d{4}|(?:FY\s*)?\d{4}\s*[-·/]?\s*Q[1-4])$/.test(
      fiscal,
    )
  )
    return "quarterly";
  return "other";
}

type SourcePoint = MetricHistoryPoint & {
  url?: string | null;
  detail?: string | null;
  original?: string | null;
  selectedSourceId?: string;
  basis?: string;
};
export type OutlookGroup = {
  id: string;
  metric: string;
  label: string;
  unit: string;
  basis: string;
  cadence: MetricHistoryCadence;
  series: (Omit<MetricHistorySeries, "points"> & { points: SourcePoint[] })[];
  sources: ModelInputEvidence[];
  ambiguous: boolean;
};

/** Select only a unique latest observation per source, basis and economic period. */
export function evidenceGroups(rows: ModelInputEvidence[]): OutlookGroup[] {
  const groups = new Map<string, OutlookGroup>();
  const pairKey = (row: ModelInputEvidence) =>
    JSON.stringify([
      row.revision_id,
      row.metric,
      row.unit,
      row.fiscal_period,
      row.period_end,
    ]);
  const reported = new Set(
    rows
      .filter(
        (row) =>
          row.kind === "REPORTED_ACTUAL" &&
          basisKey(row.basis) === "group reported currency",
      )
      .map(pairKey),
  );
  for (const row of rows) {
    const cadence = evidenceCadence(row.fiscal_period);
    const matchedComparator =
      row.kind === "ANALYST_CONSENSUS" &&
      basisKey(row.basis) === comparatorBasis &&
      reported.has(pairKey(row));
    const basis = matchedComparator ? "Group reported currency" : row.basis;
    const key = JSON.stringify([
      row.revision_id,
      row.metric,
      row.unit,
      basisKey(basis),
      cadence,
      cadence === "other" ? row.fiscal_period : null,
    ]);
    let group = groups.get(key);
    if (!group) {
      group = {
        id: key,
        metric: row.metric,
        label: row.metric.replaceAll("_", " "),
        unit: row.unit,
        basis,
        cadence,
        series: [],
        sources: [],
        ambiguous: false,
      };
      groups.set(key, group);
    }
    group.sources.push(row);
  }
  for (const group of groups.values()) {
    const vintages = new Map<string, ModelInputEvidence[]>();
    for (const row of group.sources) {
      const key = JSON.stringify([
        row.kind,
        row.publisher,
        basisKey(row.basis),
        row.period_end,
      ]);
      const older = vintages.get(key);
      if (older) older.push(row);
      else vintages.set(key, [row]);
    }
    for (const candidates of vintages.values()) {
      const latest = candidates
        .map((row) => row.as_of)
        .sort()
        .at(-1);
      const current = candidates.filter((row) => row.as_of === latest);
      if (
        new Set(
          current.map((row) =>
            JSON.stringify([row.fiscal_period, quantity(row.value)]),
          ),
        ).size > 1
      ) {
        group.ambiguous = true;
        continue;
      }
      const row = current[0];
      const id = JSON.stringify([row.kind, row.publisher, basisKey(row.basis)]);
      let line = group.series.find((item) => item.id === id);
      if (!line) {
        line = {
          id,
          label: evidenceLabels[row.kind],
          kind: evidenceKinds[row.kind],
          points: [],
        };
        group.series.push(line);
      }
      line.points.push({
        id: row.id,
        periodEnd: row.period_end,
        periodLabel: row.fiscal_period,
        value: row.value,
        asOf: row.as_of,
        asOfLabel:
          row.kind === "ANALYST_CONSENSUS" &&
          basisKey(row.basis) === comparatorBasis
            ? "Cited"
            : undefined,
        source: row.publisher,
        url: row.source_url,
        detail: row.locator,
      });
    }
    for (const line of group.series) {
      if (
        group.series.some((other) => other !== line && other.kind === line.kind)
      ) {
        line.label += ` · ${line.points[0].source}`;
      }
    }
  }
  return [...groups.values()];
}

export function statementGroups(
  data: CompanyFinancialStatements | undefined,
): OutlookGroup[] {
  if (!data) return [];
  const periods = new Map(data.periods.map((p) => [p.period_end, p]));
  const facts = new Map(
    (data.reported_periods ?? []).flatMap((p) =>
      p.selected_observation
        ? [[p.selected_observation.id, p.selected_observation] as const]
        : [],
    ),
  );
  const estimates = new Map(
    (data.consensus?.providers ?? []).flatMap((p) =>
      p.periods.flatMap((period) =>
        period.current_observation
          ? [
              [
                period.current_observation.id,
                period.current_observation,
              ] as const,
            ]
          : [],
      ),
    ),
  );
  const revisions = new Map(
    (data.research?.streams ?? []).flatMap((stream) =>
      stream.history.flatMap((rev) =>
        rev.forecasts.map((f) => [f.id, rev] as const),
      ),
    ),
  );
  const groups = new Map<string, OutlookGroup>();
  for (const row of data.rows) {
    const points: SourcePoint[] = [];
    for (const cell of row.cells) {
      const period = periods.get(cell.period_end);
      if (cell.status !== "AVAILABLE" || cell.value === null || !period)
        continue;
      const sourceId = cell.selected_source_id ?? "";
      const fact = facts.get(sourceId),
        estimate = estimates.get(sourceId),
        revision = revisions.get(sourceId);
      points.push({
        id: `${row.id}::${cell.period_end}`,
        selectedSourceId: cell.selected_source_id ?? undefined,
        periodEnd: cell.period_end,
        periodLabel:
          estimate?.forecast_period ||
          (period.fiscal_year ? period.label : period.period_end),
        value: cell.value,
        asOf:
          fact?.filed_at ?? estimate?.snapshot_date ?? revision?.observed_at,
        source:
          fact?.provider_id ??
          (estimate
            ? consensusProviderLabel(estimate.provider_id)
            : revision?.author_id),
        url:
          fact?.source_url ??
          estimate?.source_ref ??
          revision?.source_reference,
        detail: fact
          ? `${fact.source_taxonomy} · ${fact.source_concept}`
          : (row.scenario ?? null),
        basis: fact?.source_taxonomy ?? row.scenario ?? undefined,
      });
    }
    if (!points.length) continue;
    const id = JSON.stringify([
      "statements",
      data.period_type,
      row.metric,
      row.currency,
      row.unit,
    ]);
    let group = groups.get(id);
    if (!group) {
      group = {
        id,
        metric: row.metric,
        label: row.label,
        unit: unitLabel(row),
        basis: "Financial statements",
        cadence: (
          {
            ANNUAL: "annual",
            HALF_YEAR: "half-year",
            QUARTERLY: "quarterly",
          } as const
        )[data.period_type],
        series: [],
        sources: [],
        ambiguous: false,
      };
      groups.set(id, group);
    }
    const kind =
      row.source_kind === "CONSENSUS"
        ? "consensus"
        : row.source_kind === "AGENT_FORECAST"
          ? "research"
          : "actual";
    const label =
      kind === "actual"
        ? "Reported actual"
        : kind === "consensus"
          ? `Analyst consensus · ${consensusProviderLabel(row.source_name)}`
          : `Research forecast · ${[row.source_name, row.scenario].filter(Boolean).join(" · ")}`;
    group.series.push({ id: row.id, label, kind, points });
  }
  return [...groups.values()];
}

/** Adjust the decimal point for a display scale. Preserve the original source decimal separately. */
export function scaledAmount(raw: string, power: number): string {
  const negative = raw.startsWith("-");
  const [whole, fraction = ""] = (negative ? raw.slice(1) : raw).split(".");
  const digits = whole.padStart(power + 1, "0") + fraction;
  const split = digits.length - fraction.length - power;
  const integral = digits.slice(0, split).replace(/^0+(?=\d)/, "");
  const decimal = digits.slice(split).replace(/0+$/, "");
  const value = integral + (decimal ? "." + decimal : "");
  return negative && value !== "0" ? "-" + value : value;
}

/** The published total-sales estimate can share an axis with an entity-wide annual SEC revenue fact.
 * Never use this mapping for segment revenue, adjusted earnings, or a company-specific KPI. */
export function withReportedSales(
  group: OutlookGroup,
  annual: CompanyFinancialStatements | undefined,
): OutlookGroup {
  if (
    !annual ||
    annual.period_type !== "ANNUAL" ||
    group.cadence !== "annual" ||
    metricKey(group.metric) !== "revenue" ||
    basisKey(group.basis) !== "consolidated sales consensus"
  )
    return group;
  const unit = /^([A-Z]{3})(?: (thousand|million|billion))?$/.exec(group.unit);
  if (!unit) return group;
  const power =
    unit[2] === "billion"
      ? 9
      : unit[2] === "million"
        ? 6
        : unit[2] === "thousand"
          ? 3
          : 0;
  const cells = new Map(
    annual.rows
      .filter(
        (row) =>
          row.metric === "REVENUE" &&
          row.source_kind === "REPORTED_ACTUAL" &&
          row.currency === unit[1] &&
          row.unit === "currency",
      )
      .flatMap((row) =>
        row.cells
          .filter(
            (c) =>
              c.status === "AVAILABLE" &&
              c.value !== null &&
              c.selected_source_id,
          )
          .map((c) => [c.selected_source_id, c] as const),
      ),
  );
  const points: SourcePoint[] = [];
  for (const period of annual.reported_periods ?? []) {
    const fact = period.selected_observation;
    if (
      !fact ||
      !cells.has(fact.id) ||
      fact.company_id !== annual.company_id ||
      period.selection_status !== "AVAILABLE" ||
      period.identity_issue ||
      fact.provider_id !== "sec_edgar" ||
      fact.metric !== "REVENUE" ||
      fact.period_type !== "ANNUAL" ||
      fact.unit !== "currency" ||
      fact.currency !== unit[1] ||
      fact.data_quality !== "PASS"
    )
      continue;
    const concept = `${fact.source_taxonomy}:${fact.source_concept}`;
    if (
      ![
        "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
        "us-gaap:Revenues",
        "us-gaap:SalesRevenueNet",
        "ifrs-full:Revenue",
      ].includes(concept)
    )
      continue;
    const cell = cells.get(fact.id)!;
    if (
      cell.period_end !== fact.period_end.slice(0, 10) ||
      quantity(cell.value) !== quantity(fact.value)
    )
      continue;
    if (
      group.series.some(
        (line) =>
          line.kind === "actual" &&
          line.points.some((p) => p.periodEnd === cell.period_end),
      )
    )
      continue;
    points.push({
      id: fact.id,
      selectedSourceId: fact.id,
      periodEnd: cell.period_end,
      periodLabel:
        annual.periods.find((p) => p.period_end === cell.period_end)?.label ??
        cell.period_end,
      value: scaledAmount(fact.value, power),
      asOf: fact.filed_at,
      source: fact.provider_id,
      url: fact.source_url,
      detail: concept,
      original: `${quantity(fact.value)} ${fact.currency}`,
    });
  }
  if (!points.length) return group;
  return {
    ...group,
    series: [
      {
        id: "reported-consolidated-sales",
        label: "Reported consolidated revenue",
        kind: "actual",
        points,
      },
      ...group.series,
    ],
  };
}
