// Synthetic account funded once with €10,000. The chart and browser checks use the same dated response.
const anchors: [string, number, number][] = [
  ["2025-10-09", 10000, 10000],
  ["2025-12-01", 10600, 10300],
  ["2026-01-15", 9540, 9682],
  ["2026-04-15", 11200, 10900],
  ["2026-06-21", 10900, 10600],
  ["2026-09-10", 11400, 11350],
  ["2026-10-02", 11000, 11500],
  ["2026-10-06", 12500, 12000],
  ["2026-10-09", 12100, 11960],
];
const dividends: Record<string, number> = {
  "2025-12-12": 12.25,
  "2026-05-01": 10.5,
  "2026-10-09": 2,
};

export function portfolioPerformanceFixture(
  portfolioId = "10000000-0000-4000-8000-000000000001",
) {
  let segment = 1;
  let peak = 10000,
    shadowPeak = 10000;
  const first = Date.parse(anchors[0][0]);
  const last = Date.parse(anchors[anchors.length - 1][0]);
  const dayMs = 86_400_000;
  const days = Array.from({ length: 1 + (last - first) / dayMs }, (_, i) => {
    const time = first + i * dayMs;
    const day = new Date(time).toISOString().slice(0, 10);
    if (time > Date.parse(anchors[segment][0])) segment++;
    const [leftDate, left, shadowLeft] = anchors[segment - 1];
    const [rightDate, right, shadowRight] = anchors[segment];
    const fraction =
      (time - Date.parse(leftDate)) /
      (Date.parse(rightDate) - Date.parse(leftDate));
    const nav = Math.round(left + fraction * (right - left));
    const shadowNav = Math.round(
      shadowLeft + fraction * (shadowRight - shadowLeft),
    );
    peak = Math.max(nav, peak);
    shadowPeak = Math.max(shadowNav, shadowPeak);
    const missing = day === "2026-10-08";
    return {
      account: {
        day,
        portfolio_value: missing ? null : String(nav),
        net_gain: missing ? null : String(nav - 10000),
        cumulative_return: missing ? null : (nav / 10000 - 1).toFixed(8),
        drawdown: missing ? null : (nav / peak - 1).toFixed(8),
        net_dividends: String(dividends[day] ?? 0),
        net_contributed_capital: "10000",
        cash_balance: "450",
      },
      shadow: {
        day,
        portfolio_value: missing ? null : String(shadowNav),
        net_gain: missing ? null : String(shadowNav - 10000),
        cumulative_return: missing ? null : (shadowNav / 10000 - 1).toFixed(8),
        drawdown: missing ? null : (shadowNav / shadowPeak - 1).toFixed(8),
        net_dividends: "0",
        cash_balance: "200",
        purchase_shortfall: day === "2026-10-06" ? "30" : "0",
        withdrawal_funding_sale: day === "2026-10-09" ? "18" : "0",
      },
    };
  });

  function periodCurve(start: string, source: "account" | "shadow") {
    const offset = (Date.parse(start) - first) / dayMs;
    if (offset === 0) return null;
    const opening = Number(days[offset - 1][source].portfolio_value);
    let peak = opening;
    return days.slice(offset).map((mark) => {
      const nav = mark[source].portfolio_value;
      if (nav === null || opening <= 0) return [null, null];
      const close = Number(nav);
      peak = Math.max(peak, close);
      return [
        (close / opening - 1).toFixed(10),
        (close / peak - 1).toFixed(10),
      ];
    });
  }

  // Period summaries for these synthetic marks, obtained from the API period calculator.
  const ranges = [
    [
      "Week",
      "2026-10-03",
      "0.1",
      "142.9901781268",
      "-0.032",
      "2",
      "0.04",
      "6.7297772276",
      "-0.00333333",
    ],
    [
      "Month",
      "2026-09-10",
      "0.0619624364",
      "1.0780758161",
      "-0.0350877193",
      "2",
      "0.0545807248",
      "0.9089941113",
      "-0.00333333",
    ],
    [
      "MTD",
      "2026-10-01",
      "0.0964117434",
      "40.7979266535",
      "-0.032",
      "2",
      "0.0412676302",
      "4.1552719404",
      "-0.00333333",
    ],
    [
      "YTD",
      "2026-01-01",
      "0.2230870312",
      "0.2977718739",
      "-0.0356817952",
      "12.5",
      "0.2095469256",
      "0.2792067933",
      "-0.0275229358",
    ],
    ...["1Y", "2Y", "3Y", "5Y", "All"].map((period) => [
      period,
      "2025-10-09",
      "0.21",
      "0.21",
      "-0.10",
      "24.75",
      "0.196",
      "0.196",
      "-0.06",
    ]),
  ];
  return {
    portfolio_id: portfolioId,
    account_source: "PARQET_EXPORT",
    account_export_through: "2026-10-09",
    securities_source: "TRANSACTIONS",
    has_published_securities: false,
    quantity_differences: [],
    open_positions: 1,
    closed_positions: 0,
    excluded: [],
    provisional: [],
    points: [],
    account_coverage_issues: ["A closing price is missing on one date."],
    period_kpis: ranges.map(
      ([
        period,
        start,
        ttwror,
        annualized_irr,
        max_drawdown,
        net_dividends,
        shadowReturn,
        shadowIrr,
        shadowDrawdown,
      ]) => ({
        period,
        start,
        end: "2026-10-09",
        actual_curve: periodCurve(start, "account"),
        shadow_curve: periodCurve(start, "shadow"),
        actual: { ttwror, annualized_irr, max_drawdown, net_dividends },
        shadow: {
          ttwror: shadowReturn,
          annualized_irr: shadowIrr,
          max_drawdown: shadowDrawdown,
          net_dividends: "0",
        },
      }),
    ),
    account_points: days.map((d) => d.account),
    shadow_benchmark: {
      ticker: "SPYY",
      issues: [],
      points: days.map((d) => d.shadow),
    },
  };
}
