import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalystEvidencePanel } from "../analyst-evidence-panel";
import { AsmlIssuerDisclosures } from "./asml-issuer-disclosures";
import { FinancialStatementsWorkspace } from "./financial-statements-workspace";

const state = vi.hoisted(() => ({
  data: undefined as unknown,
  error: undefined,
  retry: () => {},
}));
const quarterly = vi.hoisted(() => ({
  data: undefined as unknown,
  error: undefined as string | undefined,
  retry: () => {},
}));
const staged = vi.hoisted(() => ({ data: [] as unknown[], retry: () => {} }));
vi.mock("@/hooks/use-research", () => ({
  useResearch: (path: string) =>
    path.endsWith("/model-input-evidence")
      ? staged
      : path.includes("period_type=QUARTERLY")
        ? quarterly
        : state,
}));
vi.mock("../company-sec-coverage", () => ({
  CompanySecCoveragePanel: () => <div>SEC coverage remains accessible</div>,
}));
vi.mock("./financial-source-drawer", () => ({
  FinancialSourceDrawer: () => null,
}));
vi.mock("./financial-series-chart", () => ({
  FinancialSeriesChart: ({ rows }: { rows: { label: string }[] }) => (
    <div>Chart is available: {rows.map((item) => item.label).join(", ")}</div>
  ),
}));

const period = {
  period_end: "2025-12-31",
  label: "FY2025",
  fiscal_year: 2025,
  fiscal_period: "FY",
  is_forecast: false,
};
const row = (status: string, value: string | null) => ({
  id: "REPORTED_ACTUAL::REVENUE::USD::currency",
  metric: "REVENUE",
  label: "Revenue",
  statement: "INCOME_STATEMENT",
  source_kind: "REPORTED_ACTUAL",
  source_name: "Reported actuals",
  scenario: null,
  currency: "USD",
  unit: "currency",
  availability_reason: null,
  cells: [
    {
      period_end: period.period_end,
      status,
      value,
      reason: "Evidence requires review",
      selected_source_id: null,
      source_ids: [],
    },
  ],
});
const base = {
  company_id: "11111111-1111-4111-8111-111111111111",
  period_type: "ANNUAL",
  latest_observed_at: null,
  periods: [] as unknown[],
  rows: [] as unknown[],
};

beforeEach(() => {
  staged.data = [];
  quarterly.data = { ...base, period_type: "QUARTERLY" };
  quarterly.error = undefined;
  state.data = { ...base, periods: [], rows: [] };
});

it("keeps coverage and evidence access while hiding empty charts and selectors", () => {
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("No aligned financial periods");
  expect(html).toContain(">Filings</button>");
  expect(html).toContain("Sources &amp; alignment");
  expect(html).not.toContain("Chart is available");
  expect(html).not.toContain("Financial statement category");
  expect(html).not.toContain("Select a metric row");
  expect(html).not.toContain("Select metric rows to chart");
  expect(html).not.toContain("Financial statement coverage");
});

it("treats canonical placeholder-only rows as empty without hiding coverage", () => {
  state.data = {
    ...base,
    periods: [],
    rows: [
      {
        ...row("UNAVAILABLE", null),
        cells: [],
        availability_reason:
          "No eligible reported observation in this period view.",
      },
    ],
  };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("No aligned financial periods");
  expect(html).toContain("Sources &amp; alignment");
  expect(html).toContain(">Filings</button>");
  expect(html).not.toContain("Financial statement category");
  expect(html).not.toContain("Financial statement coverage");
  expect(html).not.toContain("Chart is available");
});

it("retains conflicting evidence in the table without offering a chart", () => {
  state.data = { ...base, periods: [period], rows: [row("DATA_CHECK", null)] };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("Revenue");
  expect(html).toContain("DATA_CHECK, inspect source");
  expect(html).toContain("Sources &amp; alignment");
  expect(html).not.toContain("Chart is available");
  expect(html).not.toContain("Financial chart comparison mode");
  expect(html).not.toContain("Chart Revenue");
});

it("announces a quality warning even when the source value is retained", () => {
  state.data = { ...base, periods: [period], rows: [row("DATA_CHECK", "10")] };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("Revenue, FY2025, 10 USD, DATA_CHECK, inspect source");
  expect(html).not.toContain("Chart is available");
});

it("shows chart controls for a real zero value in an aligned period", () => {
  state.data = { ...base, periods: [period], rows: [row("AVAILABLE", "0")] };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("Chart is available");
  expect(html).toContain("Financial chart comparison mode");
  expect(html).toContain("Chart Revenue");
  expect(html).not.toContain("Growth &amp; Ratios");
});

it("does not chart an observation without its aligned period", () => {
  state.data = { ...base, periods: [], rows: [row("AVAILABLE", "10")] };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("No aligned financial periods");
  expect(html).toContain("Sources &amp; alignment");
  expect(html).not.toContain("Chart is available");
});

it("charts an available reported metric when the preferred defaults are absent", () => {
  state.data = {
    ...base,
    periods: [period],
    rows: [
      { ...row("AVAILABLE", "0"), metric: "NET_INCOME", label: "Net income" },
    ],
  };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("Chart is available: Net income");
});

it("defaults to an eligible forecast when no reported metric can be charted", () => {
  state.data = {
    ...base,
    periods: [period],
    rows: [{ ...row("AVAILABLE", "10"), source_kind: "CONSENSUS" }],
  };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("Chart is available: Revenue");
});

it("does not claim an out-of-window forecast is aligned or chartable", () => {
  state.data = {
    ...base,
    periods: [period],
    rows: [
      row("AVAILABLE", "10"),
      {
        ...row("AVAILABLE", "20"),
        id: "old-forecast",
        source_kind: "CONSENSUS",
        cells: [
          { ...row("AVAILABLE", "20").cells[0], period_end: "2024-12-31" },
        ],
      },
    ],
  };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("No eligible aligned analyst consensus.");
  expect(html).not.toContain("Consensus uses the selected provider only.");
  expect(html).not.toContain("Chart is available: Revenue, Revenue");
  expect(html).toMatch(/<input[^>]*disabled=""[^>]*aria-label="Chart Revenue/);
});

it("labels private demo consensus and keeps checked EPS out of charts", () => {
  const revenue = {
    ...row("AVAILABLE", "120"),
    source_kind: "CONSENSUS",
    source_name: "eodhd_demo_estimates",
  };
  const eps = {
    ...row("DATA_CHECK", "2.5"),
    id: "consensus-eps",
    metric: "EPS",
    label: "EPS",
    source_kind: "CONSENSUS",
    source_name: "eodhd_demo_estimates",
    unit: "currency_per_share",
  };
  state.data = {
    ...base,
    periods: [period],
    rows: [revenue, eps],
    consensus: {
      providers: [
        {
          selected: true,
          provider_id: "eodhd_demo_estimates",
          observation_count: 2,
          latest_observed_at: "2026-11-15T00:00:00Z",
        },
      ],
    },
  };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("EODHD demo · private evaluation");
  expect(html).toContain("EPS accounting basis is unresolved");
  expect(html).toContain("Revision history starts with captured snapshots");
  expect(html).toContain("Latest estimate retrieval");
  expect(html).not.toContain("Latest reported observation");
  expect(html).toContain("Chart is available: Revenue");
  expect(html).not.toContain("Chart is available: Revenue, EPS");
  expect(html).toContain(
    "EPS, FY2025, 2.5 USD / share, DATA_CHECK, inspect source",
  );
});

it("does not advertise a demo feed when the mapped stream has no observations", () => {
  state.data = {
    ...base,
    consensus: {
      providers: [
        {
          selected: true,
          provider_id: "eodhd_demo_estimates",
          observation_count: 0,
        },
      ],
    },
  };
  const html = renderToStaticMarkup(
    <FinancialStatementsWorkspace companyId={base.company_id} />,
  );
  expect(html).toContain("No aligned financial periods");
  expect(html).not.toContain("EODHD demo · private evaluation");
});

it("shows sourced estimates and reported actuals when the aligned statement has no data", () => {
  const observation = {
    revision_id: base.company_id,
    metric: "net_revenue",
    period_end: "2025-09-30",
    fiscal_period: "Q3 2025",
    as_of: "2025-10-20",
    unit: "EUR million",
    basis: "Group",
    source_url: "https://example.org/research",
    locator: "Quarterly table",
  };
  staged.data = [
    {
      ...observation,
      id: "one",
      kind: "ANALYST_CONSENSUS",
      value: "12.3000",
      publisher: "Consensus publisher",
    },
    {
      ...observation,
      id: "two",
      kind: "REPORTED_ACTUAL",
      value: "0.0000",
      publisher: "Issuer",
    },
  ];
  const html = renderToStaticMarkup(
    <AnalystEvidencePanel companyId={base.company_id} />,
  );
  for (const label of [
    "Analyst consensus",
    "Reported actual",
    "12.3 EUR million",
    "0 EUR million",
    "Q3 2025",
    "Consensus publisher",
    "Issuer",
    "https://example.org/research",
    "Quarterly table",
  ]) {
    expect(html).toContain(label);
  }
});

const panel = (initialMetric?: string) =>
  renderToStaticMarkup(
    <AnalystEvidencePanel
      companyId={base.company_id}
      initialMetric={initialMetric}
    />,
  );

it("keeps ASML's annual geography and strategic outlook separately sourced", () => {
  const html = renderToStaticMarkup(<AsmlIssuerDisclosures />);
  for (const text of [
    "FY2023",
    "FY2024",
    "FY2025",
    "9,519.7",
    "32,667.3",
    "Rest of Asia",
    "customer facility",
    "Investor Day scenario",
    "Geographical information",
  ]) {
    expect(html).toContain(text);
  }
});

it("shows a selected metric's analyst gap alongside other sources", () => {
  state.data = {
    ...base,
    periods: [period],
    rows: [
      row("AVAILABLE", "0"),
      {
        ...row("AVAILABLE", "12"),
        id: "research",
        source_kind: "AGENT_FORECAST",
      },
      {
        ...row("AVAILABLE", "15"),
        id: "eps",
        label: "EPS",
        metric: "EPS",
        source_kind: "CONSENSUS",
      },
    ],
  };
  expect(panel("revenue")).toContain(
    "Revenue has no analyst estimate on file for these periods.",
  );
  expect(panel("revenue")).toContain("Research forecast");
  expect(panel("eps")).not.toContain("no analyst estimate");
});

it("retains unaligned provider coverage, even if no series can be charted", () => {
  state.data = {
    ...base,
    consensus: {
      providers: [
        {
          periods: [
            {
              period_type: "ANNUAL",
              metric: "EPS",
              current_observation: null,
              history: [{ id: "past" }],
            },
          ],
        },
      ],
    },
  };
  expect(panel("eps")).toContain(
    "Analyst figures for EPS are on file but cannot be compared in these periods.",
  );
  expect(panel("eps")).not.toContain("No reported figures");
});

it("only confirms a gap after all three sources have been checked for the right company and cadence", () => {
  state.data = { ...base, periods: [period], rows: [row("AVAILABLE", "4")] };
  quarterly.data = undefined;
  expect(panel()).toContain("Checking analyst coverage");
  expect(panel()).not.toContain("no analyst estimate");
  quarterly.error = "failed";
  expect(panel()).toContain("Could not verify quarterly statements");
  expect(panel()).toContain("Reported actual");
  expect(panel()).toContain("Retry");
  expect(panel()).not.toContain("no analyst estimate");
  quarterly.error = undefined;
  quarterly.data = { ...base, period_type: "QUARTERLY", company_id: "other" };
  expect(panel()).toContain("Could not verify quarterly statements");
});
