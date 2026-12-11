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
import {
  evidenceCadence,
  fiscalHalf,
  metricKey,
  statementGroups,
} from "./metric-outlook";

export type CompanyMetricObservation = {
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

const kinds: Record<
  ModelInputEvidence["kind"],
  CompanyMetricObservation["kind"]
> = {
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
const currencyCodes = new Set(Intl.supportedValuesOf("currency"));
const businessScope = /\b(segment|geograph\w*|product|regional|country)\b/i;
const consolidatedCurrencyMetrics = new Set([
  "revenue",
  "net_revenue",
  "gross_profit",
  "operating_income",
  "net_income",
  "operating_cash_flow",
  "capital_expenditures",
  "cash_and_cash_equivalents",
  "current_debt",
  "short_term_borrowings",
  "noncurrent_debt",
]);
const consolidatedSecRevenueConcepts = new Set([
  "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
  "us-gaap:Revenues",
  "us-gaap:SalesRevenueNet",
  "ifrs-full:Revenue",
]);

const normalized = (label: string) =>
  label.trim().toLowerCase().replace(/\s+/g, " ");

export function companyMetricKey(metric: string, basis?: string) {
  const key = metricKey(metric);
  if (key === "eps_basic") return "basic_eps";
  if (key === "eps_diluted") return "diluted_eps";
  // Only an explicitly consolidated total-sales series can share this alias.
  if (
    key === "net_revenue" &&
    basis &&
    /\bconsolidated\b/i.test(basis) &&
    /\btotal net sales\b/i.test(basis) &&
    !businessScope.test(basis)
  )
    return "revenue";
  return key;
}

function fiscalKey(label: string, periodEnd: string) {
  const cadence = evidenceCadence(label);
  if (cadence === "other") return `${periodEnd}:${normalized(label)}`;
  const year = /\d{4}/.exec(label)?.[0];
  const quarter = /Q[1-4]/i.exec(label)?.[0].toUpperCase();
  const half = fiscalHalf(label);
  if (half) return `${year}-H${half}`;
  return quarter ? `${year}-${quarter}` : `${year}-FY`;
}

function currencyUnit(unit: string) {
  const match = /^([a-z]{3})(?: (thousand|million|billion)s?)?$/i.exec(
    unit.trim(),
  );
  const code = match?.[1].toUpperCase();
  if (!code || !currencyCodes.has(code)) return null;
  return {
    code,
    scale: match?.[2]?.toLowerCase() as keyof typeof currencyScale | undefined,
  };
}

function shareUnit(unit: string) {
  const match =
    /^([a-z]{3})(?:\s*\/\s*|\s+per\s+)(?:(basic|diluted) )?share$/i.exec(
      unit.trim(),
    );
  const code = match?.[1].toUpperCase();
  return code && currencyCodes.has(code)
    ? { code, share: match?.[2]?.toLowerCase() }
    : null;
}

function chartValue(row: CompanyMetricObservation) {
  const share = shareUnit(row.unit);
  if (share) {
    const type =
      row.metric === "diluted_eps" || row.metric === "adjusted_diluted_eps"
        ? "diluted"
        : row.metric === "basic_eps"
          ? "basic"
          : share.share;
    return {
      value: row.value,
      unit: `${share.code} per ${type ? `${type} ` : ""}share`,
    };
  }
  if (["%", "percent"].includes(normalized(row.unit)))
    return { value: row.value, unit: "%" };
  const currency = currencyUnit(row.unit);
  if (!currency) return { value: row.value, unit: row.unit.trim() };
  return {
    value: shiftDecimal(
      row.value,
      (currency.scale ? currencyScale[currency.scale] : 0) - 6,
    ),
    unit: `${currency.code} million`,
  };
}

function chartExclusion(row: CompanyMetricObservation): string | undefined {
  const basis = normalized(row.basis);
  const unit = normalized(row.unit);
  if (row.flagged) return "Source flagged for review.";
  if (
    !row.unit.trim() ||
    !row.value.trim() ||
    !Number.isFinite(Number(row.value))
  )
    return "The source value or unit is unavailable.";
  if (row.metric === "diluted_weighted_average_shares")
    return unit === "shares"
      ? undefined
      : "Needs a comparable diluted share count.";
  if (consolidatedCurrencyMetrics.has(row.metric)) {
    if (!currencyUnit(row.unit)) return "Needs a recognized currency amount.";
    if (businessScope.test(basis))
      return "Figure covers a different part of the business.";
  }
  if (
    row.metric === "free_cash_flow" &&
    /\b(unspecified|unknown)\b/.test(basis)
  )
    return "Free cash flow definition is unavailable.";
  if (row.metric === "diluted_eps") {
    const share = shareUnit(row.unit);
    if (
      !share ||
      (share.share !== "diluted" &&
        (share.share === "basic" || !/\bdiluted\b/.test(basis))) ||
      /\b(adjusted|non-gaap|adr|depositary)\b/.test(basis)
    )
      return "Needs an unadjusted diluted ordinary-share basis.";
  }
  if (row.metric === "adjusted_diluted_eps") {
    const share = shareUnit(row.unit);
    if (share?.share !== "diluted")
      return "Needs an adjusted diluted-share basis.";
  }
  if (row.metric === "adjusted_eps") {
    const share = shareUnit(row.unit);
    if (!share || share.share) return "Needs an adjusted per-share basis.";
  }
}

function seriesBasis(row: CompanyMetricObservation) {
  const basis = normalized(row.basis)
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/(?<=\d)\s*-\s*(?=\d)/g, "-");
  if (row.kind === "consensus") {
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

function canonicalStatementObservations(
  key: string,
  cadence: MetricHistoryCadence,
  statements: CompanyFinancialStatements | undefined,
  evidence: CompanyMetricObservation[],
): CompanyMetricObservation[] {
  if (!statements || cadence === "other") return [];
  const periodType = {
    annual: "ANNUAL",
    quarterly: "QUARTERLY",
    "half-year": "HALF_YEAR",
  }[cadence];
  if (statements.period_type !== periodType) return [];

  const factById = new Map(
    (statements.reported_periods ?? []).flatMap((period) => {
      const fact = period.selected_observation;
      return fact &&
        period.selection_status === "AVAILABLE" &&
        !period.identity_issue &&
        fact.company_id === statements.company_id &&
        fact.security_id === null &&
        fact.data_quality === "PASS" &&
        fact.metric === period.metric &&
        fact.statement === period.statement &&
        fact.period_type === period.period_type &&
        fact.period_start === period.period_start &&
        fact.unit === period.unit &&
        fact.currency === period.currency &&
        fact.period_end === period.period_end &&
        (fact.metric !== "REVENUE" ||
          fact.provider_id !== "sec_edgar" ||
          consolidatedSecRevenueConcepts.has(
            `${fact.source_taxonomy}:${fact.source_concept}`,
          )) &&
        sameDecimal(fact.value, period.value)
        ? [[fact.id, fact] as const]
        : [];
    }),
  );
  const canonicalRows = statements.rows.filter(
    (row) => companyMetricKey(row.metric) === key,
  );
  const rowById = new Map(canonicalRows.map((row) => [row.id, row]));
  return statementGroups({ ...statements, rows: canonicalRows }).flatMap(
    (group) =>
      group.series.flatMap(({ id, kind, points }) =>
        points.flatMap((point) => {
          const row = rowById.get(id);
          if (!row || !point.selectedSourceId) return [];
          const fact = factById.get(point.selectedSourceId);
          if (
            kind === "actual" &&
            (!fact ||
              fact.metric !== row.metric ||
              fact.statement !== row.statement ||
              fact.period_end.slice(0, 10) !== point.periodEnd ||
              fact.currency !== row.currency ||
              fact.unit !== row.unit ||
              !sameDecimal(fact.value, point.value))
          )
            return [];
          // Other source types have linked provenance in the canonical
          // response. Omit an unbound or synthetic table cell.
          if (kind !== "actual" && (!point.asOf || !point.source)) return [];
          const basis = fact
            ? [
                (
                  {
                    "us-gaap": "Consolidated US GAAP",
                    "ifrs-full": "Consolidated IFRS",
                    "issuer-ifrs-statement": "Consolidated IFRS",
                  } as Record<string, string>
                )[fact.source_taxonomy] ?? fact.source_taxonomy,
                // The normalized debt row admits separate borrowing concepts.
                fact.metric === "CURRENT_DEBT" ? fact.source_concept : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : [
                group.label,
                kind === "consensus"
                  ? "Provider consensus"
                  : "Research forecast",
                point.basis,
              ]
                .filter(Boolean)
                .join(" · ");
          const link =
            point.url && /^https?:\/\//i.test(point.url) ? point.url : null;
          const candidate: CompanyMetricObservation = {
            id: point.selectedSourceId,
            metric: key,
            kind,
            value: point.value,
            unit:
              row.unit === "currency" || row.unit === "currency_per_share"
                ? group.unit
                : row.unit,
            periodEnd: point.periodEnd,
            periodLabel: point.periodLabel,
            asOf: point.asOf ?? null,
            publisher:
              (
                {
                  sec_edgar: "SEC Company Facts",
                  esef: "ESEF annual report",
                  issuer_ifrs: "Issuer interim report",
                } as Record<string, string>
              )[point.source ?? ""] ??
              point.source ??
              row.source_name,
            basis,
            url: link,
            locator:
              [point.detail, link ? null : point.url]
                .filter(Boolean)
                .join(" · ") || null,
            flagged: false,
          };
          const plotted = chartValue(candidate);
          if (
            evidence.some((known) => {
              if (
                !link ||
                known.url !== link ||
                known.kind !== kind ||
                known.periodEnd !== candidate.periodEnd ||
                (kind === "actual" &&
                  !normalized(known.basis).includes(normalized(basis))) ||
                chartExclusion(known)
              )
                return false;
              const scaled = chartValue(known);
              return (
                scaled.unit === plotted.unit &&
                sameDecimal(scaled.value, plotted.value)
              );
            })
          )
            return [];
          return [candidate];
        }),
      ),
  );
}

function labelFor(row: CompanyMetricObservation, distinguishBasis: boolean) {
  const direction = /\b(low|high) end\b/i.exec(row.basis)?.[1];
  const basis = /\b(US GAAP|IFRS)\b/i.exec(row.basis)?.[1];
  const label = `${kindLabels[row.kind]} · ${row.publisher}`;
  if (direction) return `${label} · ${direction.toLowerCase()}`;
  if (distinguishBasis) return `${label} · ${basis ?? row.basis}`;
  return label;
}

export function guidanceBounds(rows: CompanyMetricObservation[]) {
  const endpoints = new Map<
    string,
    { low?: CompanyMetricObservation; high?: CompanyMetricObservation }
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
export type CompanyMetricDataResult = {
  observations: CompanyMetricObservation[];
  series: MetricHistorySeries[];
  unit: string;
};

type CompanyMetricDataOptions = { reportingCurrency?: string | null };

export function companyMetricData(
  metric: string,
  cadence: MetricHistoryCadence,
  evidence: ModelInputEvidence[],
  statements?: CompanyFinancialStatements,
  { reportingCurrency }: CompanyMetricDataOptions = {},
): CompanyMetricDataResult {
  const key = companyMetricKey(metric);
  const rows = evidence
    .filter(
      (row) =>
        companyMetricKey(row.metric, row.basis) === key &&
        evidenceCadence(row.fiscal_period) === cadence,
    )
    .map((row): CompanyMetricObservation => ({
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
    ...canonicalStatementObservations(key, cadence, statements, rows),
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
  const preferred = reportingCurrency
    ? eligible.filter(({ unit }) =>
        unit.startsWith(`${reportingCurrency.toUpperCase()} `),
      )
    : [];
  const eligibleOnPreferredCurrency = preferred.length ? preferred : eligible;
  const unit =
    (
      eligibleOnPreferredCurrency.find(({ row }) => row.kind === "actual") ??
      eligibleOnPreferredCurrency[0]
    )?.unit ?? "";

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
