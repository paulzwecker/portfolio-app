import type {
  CompanyFinancialStatements,
  DcfScenario,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import { sameDecimal, shiftDecimal } from "@/lib/model-decimal";
import type {
  MetricHistoryCadence,
  MetricHistorySeries,
} from "../metric-history-chart";
import { evidenceCadence, metricKey, statementGroups } from "./metric-outlook";

export type AsmlObservation = {
  id: string;
  metric: string;
  kind: "actual" | "guidance" | "consensus" | "estimate" | "research" | "model";
  value: string;
  unit: string;
  periodEnd: string;
  periodLabel: string;
  asOf: string | null;
  publisher: string;
  basis: string;
  url: string | null;
  locator: string | null;
  flagged: boolean;
  revisionId?: string;
  exclusionReason?: string;
  modelHref?: string;
  modelScenario?: DcfScenario;
};

const kinds: Record<ModelInputEvidence["kind"], AsmlObservation["kind"]> = {
  REPORTED_ACTUAL: "actual",
  MANAGEMENT_GUIDANCE: "guidance",
  ANALYST_CONSENSUS: "consensus",
  ANALYST_ESTIMATE: "estimate",
};
const kindLabels = {
  actual: "Reported",
  guidance: "Guidance",
  consensus: "Consensus",
  estimate: "Estimate",
  research: "Research forecast",
  model: "Accepted model · assumed fiscal periods",
};
const kindOrder = {
  actual: 0,
  guidance: 1,
  consensus: 2,
  estimate: 3,
  research: 4,
  model: 5,
};
const currencyScale = { thousand: 3, million: 6, billion: 9 };
const statementConcepts: Record<string, readonly string[]> = {
  revenue: [
    "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
    "us-gaap:Revenues",
    "us-gaap:SalesRevenueNet",
    "ifrs-full:Revenue",
  ],
  gross_profit: ["us-gaap:GrossProfit"],
  operating_income: ["us-gaap:OperatingIncomeLoss"],
  net_income: ["us-gaap:NetIncomeLoss"],
  operating_cash_flow: ["us-gaap:NetCashProvidedByUsedInOperatingActivities"],
  capital_expenditures: ["us-gaap:PaymentsToAcquirePropertyPlantAndEquipment"],
  cash_and_cash_equivalents: ["us-gaap:CashAndCashEquivalentsAtCarryingValue"],
  current_debt: ["us-gaap:LongTermDebtCurrent"],
  short_term_borrowings: ["us-gaap:ShortTermBorrowings"],
  noncurrent_debt: ["us-gaap:LongTermDebtNoncurrent"],
  diluted_weighted_average_shares: [
    "us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding",
  ],
};
const instantMetrics = new Set([
  "cash_and_cash_equivalents",
  "current_debt",
  "short_term_borrowings",
  "noncurrent_debt",
]);

const normalized = (label: string) =>
  label.trim().toLowerCase().replace(/\s+/g, " ");

export function asmlMetricKey(metric: string) {
  const key = metricKey(metric);
  return key === "net_revenue" ? "revenue" : key;
}

function fiscalKey(label: string, periodEnd: string) {
  const cadence = evidenceCadence(label);
  if (cadence === "other") return `${periodEnd}:${normalized(label)}`;
  const year = /\d{4}/.exec(label)?.[0];
  const quarter = /Q[1-4]/i.exec(label)?.[0].toUpperCase();
  return quarter ? `${year}-${quarter}` : `${year}-FY`;
}

function alignedSalesOutlook(
  cadence: MetricHistoryCadence,
  statements: CompanyFinancialStatements,
  evidence: AsmlObservation[],
): AsmlObservation[] {
  const periodType = cadence === "annual" ? "ANNUAL" : "QUARTERLY";
  if (cadence === "other" || statements.period_type !== periodType) return [];
  const rows = statements.rows.filter(
    (row) =>
      row.metric === "REVENUE" &&
      row.statement === "INCOME_STATEMENT" &&
      row.currency === "EUR" &&
      row.unit === "currency" &&
      row.source_kind !== "REPORTED_ACTUAL",
  );
  // The canonical endpoint aligns forecast periods and gates availability.
  // Group sales share a basis here; forecast EPS and FCF lack that guarantee.
  return statementGroups({ ...statements, rows }).flatMap((group) =>
    group.series.flatMap(({ kind, points }) => {
      if (kind !== "consensus" && kind !== "research") return [];
      return points.flatMap((point) => {
        if (!point.selectedSourceId || !point.asOf || !point.source) return [];
        const periodLabel = point.periodLabel.replace(
          /^FY(\d{4})\s*·\s*(Q[1-4])$/,
          "$2 $1",
        );
        if (
          evidence.some(
            (row) =>
              chartable(row) &&
              row.kind === kind &&
              point.url &&
              row.url === point.url &&
              row.periodEnd === point.periodEnd &&
              sameDecimal(chartValue(row).value, shiftDecimal(point.value, -6)),
          )
        )
          return [];
        const url =
          point.url && /^https?:\/\//i.test(point.url) ? point.url : null;
        return [
          {
            id: point.selectedSourceId,
            metric: "revenue",
            kind,
            value: point.value,
            unit: "EUR",
            periodEnd: point.periodEnd,
            periodLabel,
            asOf: point.asOf,
            publisher: point.source,
            basis:
              kind === "consensus"
                ? "Aligned consolidated revenue consensus"
                : ["Consolidated revenue", point.detail]
                    .filter(Boolean)
                    .join(" · "),
            url,
            locator: url ? null : (point.url ?? null),
            flagged: false,
          },
        ];
      });
    }),
  );
}

function canonicalActuals(
  metric: string,
  cadence: MetricHistoryCadence,
  statements: CompanyFinancialStatements | undefined,
  evidence: AsmlObservation[],
): AsmlObservation[] {
  const periodType = cadence === "annual" ? "ANNUAL" : "QUARTERLY";
  if (
    !Object.hasOwn(statementConcepts, metric) ||
    !statements ||
    cadence === "other" ||
    statements.period_type !== periodType
  )
    return [];

  const concepts = statementConcepts[metric];
  const canonicalMetric =
    metric === "short_term_borrowings" ? "CURRENT_DEBT" : metric.toUpperCase();
  const observationPeriodType = instantMetrics.has(metric)
    ? "INSTANT"
    : periodType;
  const statement =
    observationPeriodType === "INSTANT"
      ? "BALANCE_SHEET"
      : metric === "operating_cash_flow" || metric === "capital_expenditures"
        ? "CASH_FLOW_STATEMENT"
        : "INCOME_STATEMENT";
  const isShares = metric === "diluted_weighted_average_shares";
  const canonicalUnit = isShares ? "shares" : "currency";
  const currency = isShares ? null : "EUR";
  const issuerActuals = evidence.filter(
    (row) =>
      row.kind === "actual" &&
      /^ASML(?: Holding N\.V\.)?$/i.test(row.publisher) &&
      chartable(row),
  );
  const periods = new Map(
    statements.periods
      .filter((p) => !p.is_forecast)
      .map((p) => [p.period_end, p]),
  );
  const cells = new Map(
    statements.rows.flatMap((row) =>
      row.metric === canonicalMetric &&
      row.statement === statement &&
      row.source_kind === "REPORTED_ACTUAL" &&
      row.currency === currency &&
      row.unit === canonicalUnit
        ? row.cells.flatMap((cell) =>
            cell.status === "AVAILABLE" && cell.selected_source_id
              ? [[cell.selected_source_id, cell] as const]
              : [],
          )
        : [],
    ),
  );

  return statements.reported_periods.flatMap((period) => {
    const fact = period.selected_observation;
    if (
      period.metric !== canonicalMetric ||
      period.statement !== statement ||
      period.period_type !== observationPeriodType ||
      period.currency !== currency ||
      period.unit !== canonicalUnit ||
      period.selection_status !== "AVAILABLE" ||
      period.identity_issue ||
      !fact ||
      fact.company_id !== statements.company_id ||
      fact.security_id !== null ||
      fact.provider_id !== "sec_edgar" ||
      fact.metric !== period.metric ||
      fact.period_type !== period.period_type ||
      fact.statement !== period.statement ||
      fact.period_start !== period.period_start ||
      (observationPeriodType !== "INSTANT" && !fact.period_start) ||
      fact.unit !== period.unit ||
      fact.currency !== period.currency ||
      fact.data_quality !== "PASS"
    )
      return [];

    const concept = `${fact.source_taxonomy}:${fact.source_concept}`;
    const periodEnd = fact.period_end.slice(0, 10);
    const cell = cells.get(fact.id);
    const column = periods.get(periodEnd);
    if (
      !concepts.includes(concept) ||
      !column ||
      !cell ||
      cell.period_end !== periodEnd ||
      period.period_end.slice(0, 10) !== periodEnd ||
      !sameDecimal(fact.value, cell.value) ||
      !sameDecimal(fact.value, period.value) ||
      issuerActuals.some(
        (row) =>
          row.periodEnd === periodEnd ||
          fiscalKey(row.periodLabel, row.periodEnd) ===
            fiscalKey(column.label, periodEnd),
      )
    )
      return [];

    return [
      {
        id: fact.id,
        metric,
        kind: "actual",
        value: fact.value,
        unit: isShares ? "shares" : "EUR",
        periodEnd,
        periodLabel: column.label,
        asOf: fact.filed_at,
        publisher: "SEC Company Facts",
        basis:
          fact.source_taxonomy === "ifrs-full"
            ? "Consolidated IFRS"
            : "Consolidated US GAAP",
        url: fact.source_url,
        locator: [concept, fact.accession_number].filter(Boolean).join(" · "),
        flagged: false,
      },
    ];
  });
}

function chartValue(row: AsmlObservation) {
  if (row.metric === "diluted_eps" || row.metric === "adjusted_diluted_eps")
    return { value: row.value, unit: "EUR per diluted share" };
  if (["%", "percent"].includes(normalized(row.unit)))
    return { value: row.value, unit: "%" };
  const eur = /^EUR(?: (thousand|million|billion))?$/i.exec(row.unit.trim());
  if (!eur) return { value: row.value, unit: row.unit.trim() };
  const scale = eur[1]?.toLowerCase() as keyof typeof currencyScale | undefined;
  return {
    value: shiftDecimal(row.value, (scale ? currencyScale[scale] : 0) - 6),
    unit: "EUR million",
  };
}

function chartExclusion(row: AsmlObservation): string | undefined {
  const basis = normalized(row.basis);
  const unit = normalized(row.unit);
  if (row.flagged) return "Source flagged for review.";
  if (row.metric !== "revenue" && /\bifrs\b/.test(basis))
    return "IFRS figure has a different accounting basis.";
  if (row.metric === "diluted_weighted_average_shares")
    return unit === "shares"
      ? undefined
      : "Needs a comparable diluted share count.";
  if (Object.hasOwn(statementConcepts, row.metric)) {
    if (!/^eur(?: (?:thousand|million|billion))?$/.test(unit))
      return "Needs a comparable EUR figure.";
    if (/\b(segment|geograph\w*|product|regional|country)\b/.test(basis))
      return "Figure covers a different part of the business.";
  }
  if (
    row.metric === "free_cash_flow" &&
    /\b(unspecified|unknown)\b/.test(basis)
  )
    return "Free cash flow definition is unavailable.";
  if (row.metric === "diluted_eps") {
    if (
      !(
        unit === "eur per diluted share" ||
        (unit === "eur/share" && /\bdiluted\b/.test(basis))
      ) ||
      /\b(adjusted|non-gaap|adr|depositary)\b/.test(basis)
    )
      return "Needs an unadjusted EUR diluted ordinary-share basis.";
  }
  if (row.metric === "adjusted_diluted_eps" && unit !== "eur per diluted share")
    return "Needs an adjusted EUR diluted-share basis.";
  if (row.metric === "adjusted_eps" && unit !== "eur per share")
    return "Needs an adjusted EUR per-share basis.";
}

function chartable(row: AsmlObservation) {
  return !chartExclusion(row);
}

function seriesBasis(row: AsmlObservation) {
  const basis = normalized(row.basis)
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/(?<=\d)\s*-\s*(?=\d)/g, "-");
  if (row.kind === "consensus" && normalized(row.publisher) === "finkut") {
    // Omit reviewed snapshot attributes from series identity. Keep the original
    // source wording and the stated accounting/share basis on each observation.
    if (
      row.metric === "revenue" &&
      /^consolidated (?:sales|revenue) consensus(?:; \d+ analysts; range eur [\d.,-]+ billion; no per-share basis)?$/.test(
        basis,
      )
    )
      return "consolidated revenue consensus";
    if (
      row.metric === "adjusted_diluted_eps" &&
      /^provider-defined eps consensus; \d+ analysts; range eur [\d.,-]+; diluted per-share basis$/.test(
        basis,
      )
    )
      return "provider-defined diluted eps consensus";
  }
  return basis;
}

function labelFor(row: AsmlObservation, distinguishBasis: boolean) {
  const direction = /\b(low|high) end\b/i.exec(row.basis)?.[1];
  const basis = /\b(US GAAP|IFRS)\b/i.exec(row.basis)?.[1];
  const label = `${kindLabels[row.kind]} · ${row.publisher}`;
  if (direction) return `${label} · ${direction.toLowerCase()}`;
  if (distinguishBasis) return `${label} · ${basis ?? row.basis}`;
  return label;
}

export function asmlGuidanceBounds(rows: AsmlObservation[]) {
  const endpoints = new Map<
    string,
    { low?: AsmlObservation; high?: AsmlObservation }
  >();
  for (const row of rows) {
    const match = /\b(low|high) end\b/i.exec(row.basis);
    if (row.kind !== "guidance" || !row.asOf || !row.url || !match) continue;
    const key = JSON.stringify([
      row.periodEnd,
      row.publisher,
      row.asOf,
      row.url,
      row.unit,
      row.basis.toLowerCase().replace(/\b(low|high) end\b/g, "range"),
    ]);
    const pair = endpoints.get(key) ?? {};
    if (match[1].toLowerCase() === "low") pair.low = row;
    else pair.high = row;
    endpoints.set(key, pair);
  }
  return [...endpoints.values()].flatMap(({ low, high }) =>
    low && high && Number(low.value) <= Number(high.value)
      ? [{ low, high }]
      : [],
  );
}

/** Use the latest comparable point in the chart and retain every source vintage for inspection. */
export type AsmlMetricDataResult = {
  observations: AsmlObservation[];
  series: MetricHistorySeries[];
  unit: string;
};

export function asmlMetricData(
  metric: string,
  cadence: MetricHistoryCadence,
  evidence: ModelInputEvidence[],
  statements?: CompanyFinancialStatements,
): AsmlMetricDataResult {
  const key = asmlMetricKey(metric);
  const rows = evidence
    .filter(
      (row) =>
        asmlMetricKey(row.metric) === key &&
        evidenceCadence(row.fiscal_period) === cadence,
    )
    .map((row): AsmlObservation => ({
      id: row.id,
      metric: key,
      kind: kinds[row.kind],
      value: row.value,
      unit: row.unit,
      periodEnd: row.period_end,
      periodLabel: row.fiscal_period,
      asOf: row.as_of,
      publisher: row.publisher,
      basis: row.basis,
      url: row.source_url,
      locator: row.locator,
      flagged: /\bquarantin\w*\b/i.test(row.locator),
      revisionId: row.revision_id,
    }));
  const observations = [
    ...rows,
    ...canonicalActuals(key, cadence, statements, rows),
    ...(key === "revenue" && statements
      ? alignedSalesOutlook(cadence, statements, rows)
      : []),
  ].sort(
    (a, b) =>
      (b.asOf ?? "").localeCompare(a.asOf ?? "") ||
      b.periodEnd.localeCompare(a.periodEnd) ||
      kindOrder[a.kind] - kindOrder[b.kind] ||
      a.id.localeCompare(b.id),
  );
  const eligible = observations.flatMap((row) => {
    const exclusion = chartExclusion(row);
    if (!exclusion) return [{ row, ...chartValue(row) }];
    row.exclusionReason = exclusion;
    return [];
  });
  const unit =
    (eligible.find(({ row }) => row.kind === "actual") ?? eligible[0])?.unit ??
    "";

  const groups = new Map<string, Map<string, typeof eligible>>();
  for (const candidate of eligible) {
    const { row } = candidate;
    if (candidate.unit !== unit) {
      row.exclusionReason = "Figure uses a different unit from this chart.";
      continue;
    }
    const seriesId = JSON.stringify([
      row.kind,
      normalized(row.publisher),
      unit,
      cadence,
      seriesBasis(row),
    ]);
    const period = fiscalKey(row.periodLabel, row.periodEnd);
    const series = groups.get(seriesId) ?? new Map<string, typeof eligible>();
    const vintages = series.get(period) ?? [];
    vintages.push(candidate);
    series.set(period, vintages);
    groups.set(seriesId, series);
  }

  const selected = [...groups].flatMap(([id, periods]) => {
    const points = [...periods.values()].flatMap((vintages) => {
      const { row, value } = vintages[0];
      const latest = vintages.filter(
        (candidate) => candidate.row.asOf === row.asOf,
      );
      if (
        latest.some(
          (item) =>
            item.row.periodEnd !== row.periodEnd ||
            !sameDecimal(item.value, value),
        )
      ) {
        for (const conflict of latest) {
          conflict.row.flagged = true;
          conflict.row.exclusionReason =
            "The same source reports conflicting values or period dates.";
        }
        return [];
      }
      return [
        {
          id: row.id,
          periodEnd: row.periodEnd,
          periodLabel: row.periodLabel,
          value,
          asOf: row.asOf,
          source: row.publisher,
        },
      ];
    });
    if (!points.length) return [];
    const row = periods.values().next().value![0].row;
    return [{ id, row, points }];
  });

  const series = selected
    .sort((a, b) => kindOrder[a.row.kind] - kindOrder[b.row.kind])
    .map(({ id, row, points }): MetricHistorySeries => ({
      id,
      kind: row.kind,
      label: labelFor(
        row,
        selected.some(
          (item) =>
            item.id !== id &&
            item.row.kind === row.kind &&
            item.row.publisher === row.publisher,
        ),
      ),
      points: points.sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)),
    }));

  return { observations, series, unit };
}
