import { describe, expect, it } from "vitest";
import type {
  CompanyFinancialStatements,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import { metricHistorySegments } from "../metric-history-chart";
import {
  evidenceCadence,
  evidenceGroups,
  scaledAmount,
  statementGroups,
  withReportedSales,
} from "./metric-outlook";

const historicalBasis =
  "Historical pre-results comparator cited at publication; original collection cutoff unknown";
function observation(
  overrides: Partial<ModelInputEvidence> = {},
): ModelInputEvidence {
  return {
    id: "reported",
    revision_id: "revision-a",
    kind: "REPORTED_ACTUAL",
    metric: "net_revenue",
    value: "68.40",
    unit: "EUR million",
    basis: "Group reported currency",
    publisher: "Issuer",
    source_url: "https://example.org/results",
    locator: "Results, table 2",
    fiscal_period: "Q3 2025",
    period_end: "2025-09-30",
    as_of: "2025-10-30",
    ...overrides,
  };
}
const comparator = (overrides: Partial<ModelInputEvidence> = {}) =>
  observation({
    id: "estimate",
    kind: "ANALYST_CONSENSUS",
    value: "69",
    basis: historicalBasis,
    publisher: "Consensus publisher",
    ...overrides,
  });
function annualSales(
  factOverrides: Record<string, unknown> = {},
  cellStatus = "AVAILABLE",
) {
  const period = {
    period_end: "2024-12-31",
    label: "FY2024",
    fiscal_year: 2024,
  };
  const fact = {
    id: "fact",
    company_id: "company",
    metric: "REVENUE",
    period_type: "ANNUAL",
    provider_id: "sec_edgar",
    period_end: period.period_end,
    value: "1234000000.02",
    source_taxonomy: "ifrs-full",
    source_concept: "Revenue",
    currency: "EUR",
    data_quality: "PASS",
    unit: "currency",
    source_url: "https://www.sec.gov/Archives/example",
    filed_at: "2025-02-12",
    ...factOverrides,
  };
  return {
    company_id: "company",
    period_type: "ANNUAL",
    periods: [period],
    rows: [
      {
        id: "sales",
        metric: "REVENUE",
        label: "Revenue",
        currency: "EUR",
        unit: "currency",
        source_kind: "REPORTED_ACTUAL",
        source_name: "SEC",
        cells: [
          {
            selected_source_id: "fact",
            period_end: period.period_end,
            value: "1234000000.02",
            status: cellStatus,
          },
        ],
      },
    ],
    reported_periods: [
      {
        selected_observation: fact,
        selection_status: "AVAILABLE",
        identity_issue: null,
      },
    ],
  } as unknown as CompanyFinancialStatements;
}

describe("comparable sources and fiscal periods", () => {
  it.each([
    ["net_revenue", "EUR million"],
    ["processed_volume", "EUR billion"],
  ])(
    "pairs the reported %s and the source's cited same-period consensus",
    (metric, unit) => {
      const actual = observation({ metric, unit }),
        estimate = comparator({ metric, unit });
      const groups = evidenceGroups([estimate, actual]);
      expect(groups).toHaveLength(1);
      expect(groups[0]).toMatchObject({
        cadence: "quarterly",
        unit,
        ambiguous: false,
        sources: [estimate, actual],
      });
      expect(
        groups[0].series.map((s) => [
          s.kind,
          s.points[0].value,
          s.points[0].periodEnd,
          s.points[0].asOf,
        ]),
      ).toEqual([
        ["consensus", "69", "2025-09-30", "2025-10-30"],
        ["actual", "68.40", "2025-09-30", "2025-10-30"],
      ]);
    },
  );
  it.each([
    { revision_id: "different" },
    { metric: "gross_revenue" },
    { unit: "USD million" },
    { basis: "adjusted net revenue" },
    { fiscal_period: "FY2025" },
    { period_end: "2025-12-31" },
  ])("keeps unmatched historical comparators separate for %s", (change) => {
    expect(evidenceGroups([observation(change), comparator()])).toHaveLength(2);
  });
  it("shows the latest unambiguous vintage while preserving all source records and zeros", () => {
    const newer = observation({
      id: "newer",
      as_of: "2025-11-01",
      value: "0.00",
      basis: " Group REPORTED currency ",
    });
    const [group] = evidenceGroups([observation(), newer]);
    expect(group.sources).toHaveLength(2);
    expect(group.series[0].points.map((p) => p.value)).toEqual(["0.00"]);
    const [conflict] = evidenceGroups([
      ...group.sources,
      { ...newer, id: "conflict", value: "8" },
    ]);
    expect(conflict).toMatchObject({ series: [], ambiguous: true });
    expect(conflict.sources).toHaveLength(3);
  });
  it("labels management guidance, individual analyst figures and independent research explicitly", () => {
    const [group] = evidenceGroups([
      observation({ kind: "MANAGEMENT_GUIDANCE" }),
      observation({ id: "individual", kind: "ANALYST_ESTIMATE" }),
    ]);
    expect(group.series.map((s) => s.label)).toEqual([
      "Management guidance",
      "Individual analyst estimate",
    ]);
    const financial = annualSales();
    financial.rows[0].source_kind = "AGENT_FORECAST";
    financial.rows[0].source_name = "Published research";
    expect(statementGroups(financial)[0].series[0]).toMatchObject({
      kind: "research",
      label: "Research forecast · Published research",
    });
  });
  it("uses the consensus snapshot date as its vintage when retrieved later", () => {
    const financial = annualSales();
    financial.rows[0].source_kind = "CONSENSUS";
    financial.rows[0].cells[0].selected_source_id = "consensus";
    financial.consensus = {
      providers: [
        {
          periods: [
            {
              current_observation: {
                id: "consensus",
                snapshot_date: "2025-02-01",
                forecast_period: "Issuer FY 2024",
                observed_at: "2025-02-04T12:00:00Z",
                provider_id: "estimates",
                source_ref: "https://example.org/estimate",
              },
            },
          ],
        },
      ],
    } as unknown as CompanyFinancialStatements["consensus"];
    expect(statementGroups(financial)[0].series[0].points[0]).toMatchObject({
      asOf: "2025-02-01",
      periodLabel: "Issuer FY 2024",
    });
  });
  const sales = evidenceGroups([
    comparator({
      metric: "revenue",
      unit: "EUR billion",
      fiscal_period: "FY2025",
      period_end: "2025-12-31",
      basis: "Consolidated sales consensus",
    }),
  ])[0];
  it("places standard selected consolidated SEC sales on the estimate's scale and keeps the original filing amount", () => {
    const aligned = withReportedSales(sales, annualSales());
    expect(aligned.series.map((s) => s.kind)).toEqual(["actual", "consensus"]);
    expect(aligned.series[0].points[0]).toMatchObject({
      value: "1.23400000002",
      periodEnd: "2024-12-31",
      original: "1234000000.02 EUR",
      selectedSourceId: "fact",
    });
    expect(scaledAmount("-0.00001", 6)).toBe("-0.00000000001");
  });
  it.each([
    { company_id: "other" },
    { period_type: "QUARTERLY" },
    { provider_id: "other" },
    { currency: "USD" },
    { source_concept: "SegmentRevenue" },
    { data_quality: "CHECK" },
    { unit: "shares" },
    { value: "1234000000.03" },
    { period_end: "2025-01-01" },
  ])(
    "keeps the annual estimate separate from ineligible actuals for %s",
    (change) => {
      expect(withReportedSales(sales, annualSales(change))).toBe(sales);
    },
  );
  it("leaves checked figures, quarterly or adjusted sales out of consolidated estimates", () => {
    expect(withReportedSales(sales, annualSales({}, "CONFLICT"))).toBe(sales);
    for (const group of [
      { ...sales, basis: "Adjusted sales" },
      { ...sales, cadence: "quarterly" as const },
      { ...sales, metric: "net_revenue" },
    ]) {
      expect(withReportedSales(group, annualSales())).toBe(group);
    }
  });
  it("leaves visual gaps across missing periods and unknown fiscal cadence", () => {
    const dates = ["2024-03-31", "2024-06-30", "2024-12-31"];
    const points = dates.map((d) => ({
      id: d,
      periodEnd: d,
      periodLabel: d,
      value: "1",
    }));
    expect(
      metricHistorySegments(points, "quarterly").map((s) => s.length),
    ).toEqual([2, 1]);
    expect(metricHistorySegments(points, "other").map((s) => s.length)).toEqual(
      [1, 1, 1],
    );
  });

  it("recognizes half years and leaves a gap when a semiannual release is missing", () => {
    expect(
      ["H1 2025", "FY2025 · H2", "1H FY2026"].map(evidenceCadence),
    ).toEqual(["half-year", "half-year", "half-year"]);
    expect(evidenceCadence("TTM FY2025")).toBe("other");
    const points = [
      { periodLabel: "H1 2025", periodEnd: "2025-06-30" },
      { periodLabel: "H2 2025", periodEnd: "2025-12-31" },
      { periodLabel: "H2 2026", periodEnd: "2026-12-31" },
    ].map((point) => ({ ...point, id: point.periodEnd, value: "1" }));
    expect(
      metricHistorySegments(points, "half-year").map(
        (segment) => segment.length,
      ),
    ).toEqual([2, 1]);
  });
});
