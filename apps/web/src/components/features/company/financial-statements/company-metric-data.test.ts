import { describe, expect, it } from "vitest";
import type {
  CompanyFinancialStatements,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import {
  guidanceBounds,
  companyMetricData,
  companyMetricKey,
} from "./company-metric-data";

function evidence(
  overrides: Partial<ModelInputEvidence> = {},
): ModelInputEvidence {
  return {
    id: "issuer",
    revision_id: "revision",
    metric: "revenue",
    kind: "REPORTED_ACTUAL",
    value: "12.345678901234567",
    unit: "EUR billion",
    period_end: "2025-12-31",
    fiscal_period: "FY2025",
    as_of: "2026-01-28",
    publisher: "ASML",
    basis: "Consolidated US GAAP total net sales; group, nominal EUR",
    source_url: "https://www.asml.com/results",
    locator: "Results, table 2",
    ...overrides,
  };
}

function statement(
  metric = "REVENUE",
  taxonomy = "ifrs-full",
  concept = "Revenue",
  instant = false,
  shares = false,
) {
  const statement = instant
    ? "BALANCE_SHEET"
    : metric === "CAPITAL_EXPENDITURES"
      ? "CASH_FLOW_STATEMENT"
      : "INCOME_STATEMENT";
  const company_id = "asml";
  const period_type = "ANNUAL";
  const currency = shares ? null : "EUR";
  const unit = shares ? "shares" : "currency";
  const period_start = instant ? null : "2025-01-01T00:00:00Z";
  const period_end = "2025-12-31";
  const value = shares ? "385442123" : "12345678901.234567890123";
  const fact = {
    id: "sec-fact",
    company_id,
    security_id: null,
    provider_id: "sec_edgar",
    metric,
    statement,
    period_start,
    period_end: `${period_end}T00:00:00Z`,
    period_type: instant ? "INSTANT" : period_type,
    value,
    unit,
    currency,
    data_quality: "PASS",
    source_taxonomy: taxonomy,
    source_concept: concept,
    filed_at: "2026-02-25T00:00:00Z",
    source_url: "https://www.sec.gov/Archives/asml",
    accession_number: "filing",
  };
  return {
    company_id,
    period_type,
    periods: [{ period_end, label: "FY2025", is_forecast: false }],
    rows: [
      {
        metric,
        statement,
        unit,
        currency,
        source_kind: "REPORTED_ACTUAL",
        cells: [
          {
            status: "AVAILABLE",
            period_end,
            value,
            selected_source_id: fact.id,
          },
        ],
      },
    ],
    reported_periods: [
      {
        metric,
        statement,
        period_start,
        period_end: fact.period_end,
        period_type: fact.period_type,
        value,
        unit,
        currency,
        selection_status: "AVAILABLE",
        identity_issue: null,
        selected_observation: fact,
      },
    ],
  } as unknown as CompanyFinancialStatements;
}

describe("consolidated sales and canonical treasury facts", () => {
  it("adds source-bound statement sales outlook to reported sales and issuer evidence", () => {
    const data = statement();
    const period_end = "2026-12-31";
    data.periods.push({
      period_end,
      label: "FY2026",
      fiscal_period: "FY",
      fiscal_year: 2026,
      is_forecast: true,
    });
    const baseRow = {
      label: "Revenue",
      metric: "REVENUE",
      statement: "INCOME_STATEMENT",
      currency: "EUR",
      unit: "currency",
      source_name: "Provider C",
    } as const;
    function cell(selected_source_id: string, value: string) {
      return {
        period_end,
        value,
        selected_source_id,
        status: "AVAILABLE" as const,
      };
    }
    data.rows.push(
      {
        ...baseRow,
        id: "consensus",
        source_kind: "CONSENSUS",
        cells: [cell("aligned", "43400000000")],
      },
      {
        ...baseRow,
        id: "research",
        source_name: "Research team",
        scenario: "BASE",
        source_kind: "AGENT_FORECAST",
        cells: [cell("base-case", "43000000000")],
      },
      {
        ...baseRow,
        id: "unchecked",
        source_kind: "CONSENSUS",
        cells: [{ ...cell("unchecked", "90000000000"), status: "DATA_CHECK" }],
      },
      {
        ...baseRow,
        id: "dollars",
        currency: "USD",
        source_kind: "CONSENSUS",
        cells: [cell("dollars", "44000000000")],
      },
      {
        ...baseRow,
        id: "unbound",
        source_kind: "CONSENSUS",
        cells: [cell("unbound", "95000000000")],
      },
    );
    const snapshot = {
      provider_id: "Provider C",
      snapshot_date: "2026-12-01",
      source_ref: "https://example.org/asml/consensus",
    };
    Object.assign(data, {
      consensus: {
        providers: [
          {
            periods: ["aligned", "unchecked", "dollars"].map((id) => ({
              current_observation: { ...snapshot, id },
            })),
          },
        ],
      },
      research: {
        streams: [
          {
            history: [
              {
                author_id: "Research team",
                observed_at: "2026-10-14T10:00:00Z",
                source_reference: "https://example.org/asml/research",
                forecasts: [{ id: "base-case" }],
              },
            ],
          },
        ],
      },
    });
    const sourced = evidence({
      id: "published-guidance",
      metric: "net_revenue",
      kind: "MANAGEMENT_GUIDANCE",
      value: "42",
      period_end,
      fiscal_period: "FY2026",
    });
    const result = companyMetricData("revenue", "annual", [sourced], data);
    expect(
      result.series.map((line) => [line.kind, line.points[0].value]),
    ).toEqual([
      ["actual", "12345.678901234567890123"],
      ["guidance", "42000"],
      ["consensus", "43400"],
      ["research", "43000"],
    ]);
    expect(
      result.observations.find((row) => row.id === "aligned"),
    ).toMatchObject({
      periodLabel: "FY2026",
      url: snapshot.source_ref,
      asOf: snapshot.snapshot_date,
      value: "43400000000",
      unit: "EUR",
    });
    const duplicate = evidence({
      ...sourced,
      id: "captured-elsewhere",
      kind: "ANALYST_CONSENSUS",
      publisher: "Provider C",
      value: "43.4",
      source_url: snapshot.source_ref,
    });
    expect(
      companyMetricData(
        "revenue",
        "annual",
        [duplicate],
        data,
      ).observations.map((observation) => observation.id),
    ).not.toContain("aligned");
  });

  it("keeps all source vintages and separates bounds and publishers while scaling exactly", () => {
    const coverage = evidence({
      id: "fin-kut-old",
      kind: "ANALYST_CONSENSUS",
      publisher: "FinKut",
      fiscal_period: "FY 2026",
      period_end: "2026-12-31",
      as_of: "2026-11-28",
      value: "43.5",
      basis: "Consolidated sales consensus",
    });
    const latest = evidence({
      ...coverage,
      id: "fin-kut-latest",
      fiscal_period: "FY2026",
      as_of: "2026-12-01",
      value: "44.1",
      basis:
        "Consolidated revenue consensus; 24 analysts; range EUR 43.3-44.9 billion; no per-share basis",
    });
    const guidance = evidence({
      id: "low",
      kind: "MANAGEMENT_GUIDANCE",
      fiscal_period: "FY2026",
      period_end: "2026-12-31",
      as_of: "2026-10-14",
      value: "44000",
      unit: "EUR million",
      basis: "Consolidated total net sales guidance, low end",
    });
    const { unit, observations, series } = companyMetricData(
      "revenue",
      "annual",
      [
        evidence(),
        coverage,
        latest,
        guidance,
        {
          ...guidance,
          id: "high",
          value: "45000",
          basis: "Consolidated total net sales guidance, high end",
        },
        { ...coverage, id: "consensus-other", publisher: "Other publisher" },
      ],
    );
    expect(unit).toBe("EUR million");
    expect(observations.map((row) => row.id)).toEqual([
      "fin-kut-latest",
      "consensus-other",
      "fin-kut-old",
      "high",
      "low",
      "issuer",
    ]);
    expect(observations[0]).toMatchObject({
      basis: latest.basis,
      value: "44.1",
      unit: "EUR billion",
    });
    expect(
      series.map((line) => [
        line.kind,
        line.points[0].id,
        line.points[0].value,
      ]),
    ).toEqual([
      ["actual", "issuer", "12345.678901234567"],
      ["guidance", "high", "45000"],
      ["guidance", "low", "44000"],
      ["consensus", "fin-kut-latest", "44100"],
      ["consensus", "consensus-other", "43500"],
    ]);
    expect(
      series
        .filter((line) => line.kind === "guidance")
        .map((line) => line.label),
    ).toEqual(["Guidance · ASML · high", "Guidance · ASML · low"]);
  });

  it("uses the latest FinKut annual observation across punctuation and range changes", () => {
    const annual = evidence({
      id: "previous",
      kind: "ANALYST_CONSENSUS",
      publisher: "FinKut",
      fiscal_period: "FY2026",
      period_end: "2026-12-31",
      as_of: "2026-12-01",
      value: "44.1",
      basis:
        "Consolidated revenue consensus; 24 analysts; range EUR 43.3-44.9 billion; no per-share basis",
    });
    const current = {
      ...annual,
      id: "current",
      as_of: "2026-12-08",
      value: "44.0",
      basis:
        "Consolidated revenue consensus; 25 analysts; range EUR 43.2–44.8 billion; no per-share basis",
    };
    const next = {
      ...current,
      id: "next",
      value: "57.2",
      fiscal_period: "FY2027",
      period_end: "2027-12-31",
      basis:
        "Consolidated revenue consensus; 26 analysts; range EUR 55.0 — 59.7 billion; no per-share basis",
    };
    const segment = {
      ...current,
      id: "segment",
      basis: "Installed base sales segment; analyst consensus",
    };
    const separateProvider = { ...current, id: "other", publisher: "Other" };
    const { observations, series } = companyMetricData("revenue", "annual", [
      annual,
      current,
      next,
      segment,
      separateProvider,
    ]);
    expect(series.map((line) => line.points.map((point) => point.id))).toEqual([
      ["current", "next"],
      ["other"],
    ]);
    expect(observations.find((row) => row.id === "previous")).toMatchObject({
      basis: annual.basis,
      revisionId: annual.revision_id,
    });
    expect(observations.find((row) => row.id === "segment")).toMatchObject({
      exclusionReason: "Figure covers a different part of the business.",
    });
  });

  it("keeps quarantined data and same-source conflicts in the table only", () => {
    const first = evidence({ fiscal_period: "Q4 2025" });
    const forecast = evidence({
      id: "flagged",
      fiscal_period: "Q4 2025",
      publisher: "FinKut",
      kind: "ANALYST_CONSENSUS",
      locator:
        "Conflicts with FY2025 consensus less reported 9M sales; quarantine for assumption changes.",
    });
    const { observations, series } = companyMetricData("revenue", "quarterly", [
      first,
      forecast,
      { ...first, id: "conflict", value: "14" },
      evidence(),
    ]);
    expect(observations).toHaveLength(3);
    expect(observations.every((row) => row.flagged)).toBe(true);
    expect(series).toEqual([]);
  });

  it("rejects unsafe statement joins and separates verified IFRS and US GAAP basis", () => {
    const valid = statement();
    const data = companyMetricData("revenue", "annual", [], valid);
    expect(data.observations[0]).toMatchObject({
      publisher: "SEC Company Facts",
      basis: "Consolidated IFRS",
    });
    expect(data.series[0].points[0].value).toBe("12345.678901234567890123");
    expect(
      companyMetricData(
        "revenue",
        "annual",
        [evidence()],
        valid,
      ).observations.map((row) => row.id),
    ).toEqual(["sec-fact", "issuer"]);
    for (const change of [
      { company_id: "other-company" },
      { security_id: "listing" },
      { data_quality: "REVIEW" },
      { value: "99" },
      { source_concept: "GeographicalRevenue" },
      { period_start: "2025-10-01T00:00:00Z" },
    ]) {
      const bad = statement();
      Object.assign(bad.reported_periods[0].selected_observation!, change);
      expect(
        companyMetricData("revenue", "annual", [], bad).observations,
      ).toEqual([]);
    }
    expect(
      companyMetricData(
        "gross_profit",
        "annual",
        [],
        statement("GROSS_PROFIT", "ifrs-full", "GrossProfit"),
      ).series,
    ).toHaveLength(1);
    expect(
      companyMetricData(
        "gross_profit",
        "annual",
        [],
        statement("GROSS_PROFIT", "us-gaap", "GrossProfit"),
      ).series,
    ).toHaveLength(1);
  });

  it("keeps revenue scopes distinct and uses the selected balance-sheet and share measures", () => {
    const segment = evidence({
      id: "segment",
      basis: "Net sales in the EUV product segment",
    });
    const usd = evidence({ id: "foreign-currency", unit: "USD million" });
    const historical = companyMetricData(
      "revenue",
      "annual",
      [segment, usd],
      statement(),
    );
    expect(historical.observations).toHaveLength(3);
    expect(
      historical.series.flatMap((line) => line.points.map((point) => point.id)),
    ).toEqual(["sec-fact"]);

    const cash = statement(
      "CASH_AND_CASH_EQUIVALENTS",
      "us-gaap",
      "CashAndCashEquivalentsAtCarryingValue",
      true,
    );
    const currentDebt = statement(
      "CURRENT_DEBT",
      "us-gaap",
      "LongTermDebtCurrent",
      true,
    );
    const shortTerm = statement(
      "CURRENT_DEBT",
      "us-gaap",
      "ShortTermBorrowings",
      true,
    );
    const noncurrent = statement(
      "NONCURRENT_DEBT",
      "us-gaap",
      "LongTermDebtNoncurrent",
      true,
    );
    const shares = statement(
      "DILUTED_WEIGHTED_AVERAGE_SHARES",
      "us-gaap",
      "WeightedAverageNumberOfDilutedSharesOutstanding",
      false,
      true,
    );
    expect(
      companyMetricData("cash_and_cash_equivalents", "annual", [], cash).series,
    ).toHaveLength(1);
    expect(
      companyMetricData("current_debt", "annual", [], currentDebt).series,
    ).toHaveLength(1);
    expect(
      companyMetricData("current_debt", "annual", [], shortTerm).series,
    ).toHaveLength(1);
    expect(
      companyMetricData("short_term_borrowings", "annual", [], shortTerm)
        .series,
    ).toHaveLength(0);
    expect(
      companyMetricData("noncurrent_debt", "annual", [], noncurrent).series,
    ).toHaveLength(1);
    const diluted = companyMetricData(
      "diluted_weighted_average_shares",
      "annual",
      [],
      shares,
    );
    expect(diluted.unit).toBe("shares");
    expect(diluted.series[0].points[0].value).toBe("385442123");
    const capex = statement(
      "CAPITAL_EXPENDITURES",
      "us-gaap",
      "PaymentsToAcquirePropertyPlantAndEquipment",
    );
    expect(
      companyMetricData("capital_expenditures", "annual", [], capex).series,
    ).toHaveLength(1);
    expect(
      companyMetricData("asml.capital_purchases", "annual", [], capex).series,
    ).toHaveLength(0);
  });

  it("preserves same-day observations for different nonstandard fiscal periods", () => {
    const rows = [
      evidence({ id: "9m", fiscal_period: "9M FY2025" }),
      evidence({ id: "ttm", fiscal_period: "TTM FY2025", value: "44" }),
      evidence({ id: "q4", fiscal_period: "Q4 FY2025", value: "44" }),
    ];
    const { observations, series } = companyMetricData(
      "revenue",
      "other",
      rows,
    );
    expect(observations.map((row) => row.id)).toEqual(["9m", "ttm"]);
    expect(series[0].points.map((point) => point.id)).toEqual(["9m", "ttm"]);
  });

  it("plots both published spellings of percentage-point units", () => {
    const row = evidence({ metric: "ebit_margin", unit: "%", value: "41" });
    const data = companyMetricData("ebit_margin", "annual", [
      row,
      {
        ...row,
        id: "earlier",
        unit: "percent",
        fiscal_period: "FY2024",
        period_end: "2024-12-31",
        as_of: "2025-01-28",
        value: "40",
      },
    ]);
    expect(data.unit).toBe("%");
    expect(data.series[0].points.map((point) => point.value)).toEqual([
      "40",
      "41",
    ]);
    expect(data.observations.map((observation) => observation.unit)).toEqual([
      "%",
      "percent",
    ]);
  });

  it("keeps EPS measurement bases distinct and does not plot undefined FCF with issuer-defined FCF", () => {
    const eps = evidence({
      id: "reported-diluted",
      metric: "diluted_eps",
      value: "10",
      unit: "EUR/share",
      basis: "Consolidated US GAAP diluted net income per ordinary share",
    });
    const adjusted = evidence({
      ...eps,
      id: "consensus-adjusted",
      metric: "adjusted_eps",
      kind: "ANALYST_CONSENSUS",
      unit: "EUR per share",
      basis:
        "Provider-defined non-GAAP adjusted EPS; dilution basis unspecified",
    });
    const rows = [
      eps,
      adjusted,
      { ...adjusted, id: "incompatible", metric: "diluted_eps" },
    ];
    expect(
      companyMetricData("diluted_eps", "annual", rows).series[0].points.map(
        (point) => point.id,
      ),
    ).toEqual(["reported-diluted"]);
    expect(
      companyMetricData("adjusted_eps", "annual", rows).series[0].points.map(
        (point) => point.id,
      ),
    ).toEqual(["consensus-adjusted"]);
    const fcf = companyMetricData("free_cash_flow", "annual", [
      evidence({
        id: "actual-fcf",
        metric: "free_cash_flow",
        basis: "ASML-defined free cash flow",
      }),
      evidence({
        id: "estimate-fcf",
        metric: "free_cash_flow",
        kind: "ANALYST_CONSENSUS",
        basis: "Provider consensus, consolidated FCF; definition unspecified",
      }),
    ]);
    expect(fcf.observations).toHaveLength(2);
    expect(fcf.series.map((line) => line.points[0].id)).toEqual(["actual-fcf"]);
  });
});

describe("company financial metric data", () => {
  it("keeps the issuer net revenue and provider revenue independent", () => {
    const netRevenue = evidence({
      id: "net",
      metric: "net_revenue",
      period_end: "2025-06-30",
      fiscal_period: "H1 2025",
      unit: "EUR thousand",
      value: "1093498",
      publisher: "Adyen",
      basis: "Adyen non-IFRS net revenue, consolidated; includes net interest",
    });
    const rows = [
      netRevenue,
      evidence({
        ...netRevenue,
        id: "provider",
        metric: "provider_revenue",
        kind: "ANALYST_CONSENSUS",
        period_end: "2026-12-31",
        fiscal_period: "FY2026",
        unit: "EUR billion",
        value: "2.88",
        basis:
          "Provider labeled revenue; reconciliation to issuer net revenue unavailable",
      }),
    ];
    expect(companyMetricKey(netRevenue.metric, netRevenue.basis)).toBe(
      "net_revenue",
    );
    expect(
      companyMetricData("net_revenue", "half-year", rows).series[0].points[0],
    ).toMatchObject({ id: "net", value: "1093.498" });
    expect(
      companyMetricData("provider_revenue", "annual", rows).series[0].points[0],
    ).toMatchObject({ id: "provider", value: "2880" });
    expect(companyMetricData("revenue", "annual", rows).series).toEqual([]);
    expect(
      companyMetricKey("net_revenue", "Consolidated US GAAP total net sales"),
    ).toBe("revenue");
  });

  it("retains reported IFRS earnings per diluted share and sourced growth ranges", () => {
    const earnings = evidence({
      id: "adyen-diluted",
      metric: "eps_diluted",
      period_end: "2026-06-30",
      fiscal_period: "H1 2026",
      unit: "EUR per share",
      value: "17.18",
      publisher: "Adyen",
      basis:
        "Consolidated EU-IFRS diluted earnings per ordinary share, unaudited",
    });
    const low = evidence({
      id: "guidance-low",
      metric: "net_revenue_growth_constant_currency",
      kind: "MANAGEMENT_GUIDANCE",
      period_end: "2026-12-31",
      fiscal_period: "FY2026",
      unit: "percent",
      value: "20",
      publisher: "Adyen",
      basis:
        "Consolidated net revenue growth YoY at constant currency; low end",
    });
    const high = {
      ...low,
      id: "guidance-high",
      value: "22",
      basis: low.basis.replace("low end", "high end"),
    };
    const nextLow = {
      ...low,
      id: "later-guidance-low",
      as_of: "2026-10-28",
      value: "21",
    };
    const nextHigh = {
      ...high,
      id: "later-guidance-high",
      as_of: nextLow.as_of,
      value: "23",
    };
    const rows = [earnings, low, high, nextLow, nextHigh];
    const eps = companyMetricData("diluted_eps", "half-year", rows);
    expect(eps.unit).toBe("EUR per diluted share");
    expect(eps.series[0].points[0]).toMatchObject({
      id: "adyen-diluted",
      value: "17.18",
    });
    const growth = companyMetricData(
      "net_revenue_growth_constant_currency",
      "annual",
      rows,
    );
    expect(growth.unit).toBe("%");
    expect(growth.series.map((series) => series.points[0].value)).toEqual([
      "23",
      "21",
    ]);
    expect(
      guidanceBounds(growth.observations).map(({ low, high }) => [
        low.value,
        high.value,
      ]),
    ).toEqual([
      ["21", "23"],
      ["20", "22"],
    ]);
  });

  it("plots a sourced canonical statement row outside the pilot catalog in its own currency", () => {
    const data = statement("TOTAL_ASSETS", "us-gaap", "Assets", true);
    const period = data.reported_periods[0];
    data.rows[0].currency = "USD";
    period.currency = "USD";
    const fact = period.selected_observation!;
    fact.currency = "USD";
    const result = companyMetricData("total_assets", "annual", [], data);
    expect(result.unit).toBe("USD million");
    expect(result.series[0].points[0]).toMatchObject({
      id: "sec-fact",
      value: "12345.678901234567890123",
    });
    fact.company_id = "another-company";
    expect(
      companyMetricData("total_assets", "annual", [], data).series,
    ).toEqual([]);
  });
});
