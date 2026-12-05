import { describe, expect, it } from "vitest";
import {
  isGainHistory,
  readShadowBenchmark,
  readPeriodKpis,
  type GainHistory,
  type ShadowBenchmark,
} from "@/lib/domain-contracts";
import {
  firstMetric,
  initialMetric,
  metricText,
  performanceWindow,
  periods,
  primaryMetric,
} from "./performance-plot";

const gainHistory = {
  portfolio_id: "00000000-0000-4000-8000-000000000001",
  open_positions: 1,
  closed_positions: 0,
  provisional: [],
  excluded: [],
  points: [
    { day: "2025-12-30", gain: "0" },
    { day: "2025-12-31", gain: "10" },
    { day: "2026-01-01", gain: null },
    { day: "2026-01-02", gain: "-5" },
  ],
};

const accountHistory = {
  ...gainHistory,
  account_points: [
    {
      day: "2025-12-31",
      portfolio_value: "1100",
      net_gain: "100",
      cumulative_return: "0.10",
      drawdown: "0",
    },
    {
      day: "2026-01-01",
      portfolio_value: "990",
      net_gain: "-10",
      cumulative_return: "-0.01",
      drawdown: "-0.10",
    },
    {
      day: "2026-01-02",
      portfolio_value: "1045",
      net_gain: "45",
      cumulative_return: "0.045",
      drawdown: "-0.05",
    },
  ],
};

const shadow: ShadowBenchmark = {
  ticker: "SPYY",
  issues: [],
  points: ["0.05", "0.155", "0.2075"].map((ret, index) => ({
    day: accountHistory.account_points[index].day,
    portfolio_value: "1155",
    cash_balance: "120",
    cumulative_return: ret,
    drawdown: index === 1 ? null : "-0.08",
    net_gain: index === 1 ? null : "155",
    net_dividends: "0",
    purchase_shortfall: index === 1 ? "200" : "0",
    withdrawal_funding_sale: index === 2 ? "650" : "0",
  })),
};
const exportHistory: GainHistory = {
  ...accountHistory,
  account_source: "PARQET_EXPORT",
  account_export_through: "2026-01-02",
  shadow_benchmark: shadow,
};

describe("SPYY shadow returns", () => {
  it("rebases both indices to the same calendar date and preserves dated cash evidence", () => {
    const window = performanceWindow(
      exportHistory,
      "cumulative_return",
      "YTD",
      null,
      false,
      shadow,
    );
    expect(window.compareShadow).toBe(true);
    expect(window.returnBaseline).toBe("2025-12-31");
    expect(window.points[0]).toMatchObject({ value: 0, comparisonValue: 0 });
    expect(window.points[1].value).toBeCloseTo(-0.1);
    expect(window.points[1].comparisonValue).toBeCloseTo(0.1);
    expect(window.points[1].shadowPoint).toMatchObject({
      cash_balance: "120",
      purchase_shortfall: "200",
    });
    expect(window.points[2].comparisonValue).toBeCloseTo(0.15);
    expect(window.points[2].shadowPoint?.withdrawal_funding_sale).toBe("650");
    expect(window.latest?.value).toBeCloseTo(-0.05);
    expect(window.observedDays).toBe(2);
  });

  it("keeps the actual return when the SPYY opening value is missing", () => {
    const noBaseline: ShadowBenchmark = {
      ...shadow,
      points: [
        { ...shadow.points[0], cumulative_return: null },
        ...shadow.points.slice(1),
      ],
    };
    const window = performanceWindow(
      exportHistory,
      "cumulative_return",
      "YTD",
      null,
      false,
      noBaseline,
    );
    expect(window.latest?.value).toBeCloseTo(-0.05);
    expect(window.comparisonPaths).toHaveLength(0);
    const mismatchedInception = { ...shadow, points: shadow.points.slice(1) };
    expect(
      performanceWindow(
        exportHistory,
        "cumulative_return",
        "All",
        null,
        false,
        mismatchedInception,
      ).comparisonPaths,
    ).toHaveLength(0);
  });

  it("preserves inception values and daily gaps on each compared chart", () => {
    const gap: ShadowBenchmark = {
      ...shadow,
      points: [
        shadow.points[0],
        { ...shadow.points[1], cumulative_return: null },
        shadow.points[2],
      ],
    };
    const window = performanceWindow(
      exportHistory,
      "cumulative_return",
      "All",
      null,
      false,
      gap,
    );
    expect(window.points.map((point) => point.comparisonValue)).toEqual([
      0.05,
      null,
      0.2075,
    ]);
    expect(window.comparisonPaths).toHaveLength(2);
    for (const [metric, expected] of [
      ["net_gain", [155, null, 155]],
      ["drawdown", [-0.08, null, -0.08]],
      ["portfolio_value", [1155, 1155, 1155]],
    ] as const) {
      const compared = performanceWindow(
        exportHistory,
        metric,
        "All",
        null,
        true,
        gap,
      );
      expect(compared.compareShadow).toBe(true);
      expect(compared.points.map((p) => p.comparisonValue)).toEqual(expected);
    }
    expect(
      performanceWindow(exportHistory, "cumulative_return", "All")
        .comparisonPaths,
    ).toHaveLength(0);
  });

  it("reads optional benchmark data without risking the existing account history", () => {
    expect(readShadowBenchmark(exportHistory.shadow_benchmark)).toEqual(shadow);
    expect(readShadowBenchmark(undefined)).toBeNull();
    expect(isGainHistory(accountHistory)).toBe(true);
    const malformed = {
      ...exportHistory,
      shadow_benchmark: {
        ...shadow,
        points: [{ ...shadow.points[0], cash_balance: "-50" }],
      },
    };
    expect(isGainHistory(malformed)).toBe(true);
    expect(readShadowBenchmark(malformed.shadow_benchmark)).toBeNull();
    expect(
      readShadowBenchmark({
        ...shadow,
        points: [shadow.points[0], shadow.points[0]],
      }),
    ).toBeNull();
  });
});

it("preserves the capital line when adding a shadow NAV and anchors export windows to the last completed account day", () => {
  const history: GainHistory = {
    ...exportHistory,
    account_points: accountHistory.account_points.map((p) => ({
      ...p,
      net_contributed_capital: "1000",
    })),
  };
  const plot = performanceWindow(
    history,
    "portfolio_value",
    "Month",
    "2026-03-15",
    true,
    shadow,
  );
  expect(new Date(plot.start).toISOString().slice(0, 10)).toBe("2025-12-31");
  expect(new Date(plot.end).toISOString().slice(0, 10)).toBe("2026-01-02");
  expect(plot.capitalPaths).toHaveLength(1);
  expect(plot.points.at(-1)).toMatchObject({
    value: 1045,
    capitalValue: 1000,
    comparisonValue: 1155,
  });
});

it("selects only the requested KPI period and keeps actual values when the optional benchmark is malformed", () => {
  const actual = {
    ttwror: "0",
    annualized_irr: null,
    max_drawdown: "-0.18",
    net_dividends: "35.10",
  };
  const row = {
    period: "All",
    start: "2025-01-01",
    end: "2026-01-02",
    actual,
    shadow: actual,
  };
  expect(readPeriodKpis([row], "All")).toEqual(row);
  expect(readPeriodKpis([row], "MTD")).toBeNull();
  expect(readPeriodKpis([row, row], "All")).toBeNull();
  expect(
    readPeriodKpis(
      [{ ...row, shadow: { ...actual, net_dividends: "1%" } }],
      "All",
    ),
  ).toEqual({ ...row, shadow: null });
  expect(
    readPeriodKpis(
      [{ ...row, actual: { ...actual, max_drawdown: "0.1" } }],
      "All",
    ),
  ).toBeNull();
});

it("uses the period replay after a historical return gap, including an independently measured window drawdown", () => {
  const actual = {
    ttwror: "0.025",
    annualized_irr: null,
    max_drawdown: "-0.01",
    net_dividends: "0",
  };
  const history: GainHistory = {
    ...exportHistory,
    account_points: accountHistory.account_points.map((p) => ({
      ...p,
      cumulative_return: null,
      drawdown: null,
    })),
    period_kpis: [
      {
        period: "YTD",
        start: "2026-01-01",
        end: "2026-01-02",
        actual,
        shadow: actual,
        actual_curve: [
          ["-0.01", "-0.01"],
          ["0.025", "0"],
        ],
        shadow_curve: [
          ["0.02", "0"],
          ["0.01", "-0.0098"],
        ],
      },
    ],
  };
  const returns = performanceWindow(
    history,
    "cumulative_return",
    "YTD",
    null,
    true,
    shadow,
  );
  expect(returns.points.map((p) => [p.value, p.comparisonValue])).toEqual([
    [0, 0],
    [-0.01, 0.02],
    [0.025, 0.01],
  ]);
  const risk = performanceWindow(
    history,
    "drawdown",
    "YTD",
    null,
    true,
    shadow,
  );
  expect(risk.trough?.value).toBe(-0.01);
  expect(risk.points.at(-1)).toMatchObject({
    value: 0,
    comparisonValue: -0.0098,
  });
});

describe("performance chart", () => {
  it("uses calendar days and clamps year lookbacks in UTC", () => {
    const asOf = "2024-02-29T18:00:00Z";
    const history = {
      ...gainHistory,
      points: [{ day: "2018-01-03", gain: "0" }],
    };
    expect(
      periods.map((period) =>
        new Date(performanceWindow(history, "gain", period, asOf).start)
          .toISOString()
          .slice(0, 10),
      ),
    ).toEqual([
      "2024-02-23",
      "2024-01-31",
      "2024-02-01",
      "2024-01-01",
      "2023-02-28",
      "2022-02-28",
      "2021-02-28",
      "2019-02-28",
      "2018-01-03",
    ]);
  });

  it("rebases linked returns on the actual preceding close and counts only days in view", () => {
    const all = performanceWindow(accountHistory, "cumulative_return", "All");
    const ytd = performanceWindow(accountHistory, "cumulative_return", "YTD");
    expect(all.latest?.value).toBe(0.045);
    expect(ytd.returnBaseline).toBe("2025-12-31");
    expect(ytd.start).toBe(Date.parse("2026-01-01"));
    expect(ytd.plotStart).toBe(Date.parse("2025-12-31"));
    expect(ytd.points[0]).toMatchObject({ day: "2025-12-31", value: 0 });
    expect(ytd.points[1].value).toBeCloseTo(-0.1);
    expect(ytd.latest?.value).toBeCloseTo(-0.05);
    expect(ytd.observedDays).toBe(2);
    expect(ytd.calendarDays).toBe(2);
    expect(ytd.lastRecorded?.value).toBeCloseTo(-0.05);
  });

  it("preserves inception returns when the window covers the whole available source", () => {
    const month = performanceWindow(
      accountHistory,
      "cumulative_return",
      "Month",
    );
    expect(month.returnBaseline).toBeUndefined();
    expect(month.missingReturnBaseline).toBe(false);
    expect(month.points[0]).toMatchObject({ day: "2025-12-31", value: 0.1 });
    expect(month.latest?.value).toBe(0.045);
  });

  it("withholds a range return when the exact preceding close is missing or the index is zero", () => {
    for (const prior of [null, "-1"]) {
      const history = {
        ...accountHistory,
        account_points: [
          { ...accountHistory.account_points[0], day: "2025-12-30" },
          { ...accountHistory.account_points[0], cumulative_return: prior },
          ...accountHistory.account_points.slice(1),
        ],
      };
      const ytd = performanceWindow(history, "cumulative_return", "YTD");
      expect(ytd.missingReturnBaseline).toBe(true);
      expect(ytd.points.map((point) => point.value)).toEqual([null, null]);
      expect(ytd.paths).toEqual([]);
      expect(ytd.latest).toBeUndefined();
      expect(ytd.lastRecorded?.day).toBe("2026-01-02");
    }
  });

  it("withholds rebased points after an estimated return series restarts", () => {
    const history = {
      ...accountHistory,
      account_points: accountHistory.account_points.map((point, index) => ({
        ...point,
        estimated_since: index === 2 ? point.day : "2025-12-31",
        estimated_cumulative_return: ["0.1", "0.21", "0"][index],
      })),
    };
    const ytd = performanceWindow(
      history,
      "estimated_cumulative_return",
      "YTD",
    );
    expect(ytd.returnBaseline).toBe("2025-12-31");
    expect(ytd.estimateRestart).toBe("2026-01-02");
    expect(ytd.points[1].value).toBeCloseTo(0.1);
    expect(ytd.points[2].value).toBeNull();
    expect(ytd.latest?.day).toBe("2026-01-01");
    const month = performanceWindow(
      history,
      "estimated_cumulative_return",
      "Month",
    );
    expect(month.returnBaseline).toBeUndefined();
    expect(month.estimateRestart).toBe("2026-01-02");
    expect(month.latest?.value).toBe(0.21);
    expect(
      performanceWindow(history, "estimated_cumulative_return", "All").latest
        ?.value,
    ).toBe(0);
  });

  it("preserves gain-only history and breaks the plotted line at missing marks", () => {
    expect(isGainHistory(gainHistory)).toBe(true);
    const gains = performanceWindow(gainHistory, "gain", "All");
    expect(gains.paths).toHaveLength(2);
    expect(
      performanceWindow(gainHistory, "cumulative_return", "All").paths,
    ).toEqual([]);
    expect(
      performanceWindow(gainHistory, "drawdown", "Month").trough,
    ).toBeNull();
    expect(
      performanceWindow(gainHistory, "gain_drawdown", "All").paths,
    ).toEqual([]);
  });

  it("shows each series in its own units and preserves the high-water mark outside the date window", () => {
    expect(isGainHistory(accountHistory)).toBe(true);
    const drawdown = performanceWindow(accountHistory, "drawdown", "YTD");
    expect(drawdown.points).toHaveLength(2);
    expect(drawdown.trough).toMatchObject({ day: "2026-01-01", value: -0.1 });
    expect(drawdown.points.at(-1)?.value).toBe(-0.05);
    expect(metricText(-0.05, "drawdown")).toBe("-5%");
    expect(metricText(-5, "gain_drawdown")).toBe("-€5.00");
    expect(metricText(null, "gain")).toBe("Mark unavailable");
  });

  it("offers scoped relative gain and securities value when only the retrospective is available", () => {
    const history = {
      ...gainHistory,
      points: [
        {
          day: "2026-01-02",
          gain: "120",
          gain_drawdown: "0",
          covered_market_value: "1120",
          return_on_purchases: "0.12",
        },
      ],
    };
    expect(isGainHistory(history)).toBe(true);
    expect(firstMetric("cumulative_return", history)).toBe(
      "return_on_purchases",
    );
    expect(firstMetric("portfolio_value", history)).toBe(
      "covered_market_value",
    );
    expect(
      metricText(
        performanceWindow(history, "return_on_purchases", "All").points[0]
          .value,
        "return_on_purchases",
      ),
    ).toBe("12%");
    expect(
      performanceWindow(history, "covered_market_value", "All").points[0].value,
    ).toBe(1120);
    expect(performanceWindow(history, "drawdown", "All").paths).toEqual([]);
  });

  it("uses the covered securities index for relative return and peak drawdown when account coverage is missing", () => {
    const history = {
      ...gainHistory,
      points: [
        {
          day: "2026-01-02",
          gain: "120",
          return_on_purchases: "0.12",
          gain_drawdown: "-18",
          covered_cumulative_return: "0.5",
          covered_drawdown: "-0.25",
        },
      ],
    };
    expect(isGainHistory(history)).toBe(true);
    expect(firstMetric("drawdown", history)).toBe("covered_drawdown");
    expect(firstMetric("cumulative_return", history)).toBe(
      "covered_cumulative_return",
    );
    expect(
      performanceWindow(history, "covered_drawdown", "All").trough?.value,
    ).toBe(-0.25);
    expect(metricText(0.5, "covered_cumulative_return")).toBe("50%");
    expect(metricText(-0.25, "covered_drawdown")).toBe("-25%");
  });

  it("supports valued account snapshots without a published securities history", () => {
    const snapshots = {
      ...accountHistory,
      points: [],
      account_points: [
        accountHistory.account_points[0],
        accountHistory.account_points[2],
      ],
    };
    expect(isGainHistory(snapshots)).toBe(true);
    expect(initialMetric(snapshots)).toBe("portfolio_value");
    expect(firstMetric("gain", snapshots)).toBe("net_gain");
    const nav = performanceWindow(snapshots, "portfolio_value", "All");
    expect(nav.paths).toHaveLength(2);
    expect(
      performanceWindow(snapshots, "net_gain", "All").points.at(-1)?.value,
    ).toBe(45);
    expect(isGainHistory({ ...snapshots, account_points: [] })).toBe(false);
  });

  it("uses the last valued day of the selected metric, including a real zero", () => {
    const history = {
      ...gainHistory,
      points: [
        { day: "2026-01-03", gain: "0" },
        { day: "2026-01-04", gain: null },
      ],
    };
    const window = performanceWindow(
      history,
      "gain",
      "All",
      "2026-01-07T18:00:00Z",
    );
    expect(window.latest).toMatchObject({ day: "2026-01-03", value: 0 });
    expect(window.observedDays).toBe(1);
    expect(window.calendarDays).toBe(5);
    expect(window.paths[0].singleY).not.toBeNull();
    expect(
      performanceWindow(history, "return_on_purchases", "All").lastRecorded,
    ).toBeUndefined();
  });

  it("keeps a past observation outside an empty recent window", () => {
    const window = performanceWindow(
      gainHistory,
      "gain",
      "Month",
      "2026-03-16T18:00:00Z",
    );
    expect(window.observedDays).toBe(0);
    expect(window.calendarDays).toBe(30);
    expect(window.latest).toBeUndefined();
    expect(window.lastRecorded?.day).toBe("2026-01-02");
    expect(window.paths).toEqual([]);
  });

  it("keeps repriced holdings separate from reconciled account values and returns", () => {
    const repriced = {
      ...gainHistory,
      points: [],
      account_points: [
        {
          day: "2026-01-03",
          portfolio_value: null,
          net_gain: null,
          cumulative_return: null,
          drawdown: null,
          confirmed_holdings_value: "1200.00",
          holdings_confirmed_day: "2026-01-01",
        },
      ],
    };
    expect(initialMetric(repriced)).toBe("confirmed_holdings_value");
    expect(isGainHistory(repriced)).toBe(true);
    for (const holdings_confirmed_day of [null, "2026-01-04", "invalid"]) {
      expect(
        isGainHistory({
          ...repriced,
          account_points: [
            { ...repriced.account_points[0], holdings_confirmed_day },
          ],
        }),
      ).toBe(false);
    }
    expect(firstMetric("portfolio_value", repriced)).toBe(
      "confirmed_holdings_value",
    );
    expect(
      performanceWindow(repriced, "confirmed_holdings_value", "All").latest
        ?.value,
    ).toBe(1200);
    for (const metric of [
      "portfolio_value",
      "net_gain",
      "cumulative_return",
      "drawdown",
    ] as const) {
      expect(performanceWindow(repriced, metric, "All").observedDays).toBe(0);
    }
  });

  it("rejects malformed or positive drawdowns at the proxy boundary", () => {
    for (const drawdown of ["0.01", 0, "4%"]) {
      expect(
        isGainHistory({
          ...accountHistory,
          account_points: [{ ...accountHistory.account_points[0], drawdown }],
        }),
      ).toBe(false);
    }
    expect(
      isGainHistory({
        ...gainHistory,
        points: [{ ...gainHistory.points[0], gain_drawdown: "0.5" }],
      }),
    ).toBe(false);
  });

  it("shows a newer account estimate without filling verified history or joining restarted returns", () => {
    const journalPoint = {
      portfolio_value: null,
      net_gain: null,
      cumulative_return: null,
      drawdown: null,
      estimated_portfolio_value: "1020",
      estimated_net_gain: "20",
      estimated_cumulative_return: "0.02",
      estimated_drawdown: "0",
      estimated_since: "2026-01-03",
    };
    const history = {
      ...accountHistory,
      account_points: [
        ...accountHistory.account_points,
        { ...journalPoint, day: "2026-01-04" },
        {
          ...journalPoint,
          day: "2026-01-05",
          estimated_since: "2026-01-05",
          estimated_cumulative_return: "0",
        },
        {
          ...journalPoint,
          day: "2026-01-06",
          estimated_since: "2026-01-05",
          estimated_cumulative_return: null,
        },
      ],
    };
    expect(isGainHistory(history)).toBe(true);
    expect(initialMetric(history)).toBe("estimated_net_gain");
    expect(firstMetric("drawdown", history)).toBe("estimated_drawdown");
    expect(firstMetric("portfolio_value", history)).toBe(
      "estimated_portfolio_value",
    );
    expect(firstMetric("cumulative_return", history)).toBe(
      "estimated_cumulative_return",
    );
    const estimate = performanceWindow(
      history,
      "estimated_cumulative_return",
      "All",
    );
    expect(estimate.paths).toHaveLength(2);
    expect(estimate.latest).toMatchObject({
      day: "2026-01-05",
      estimatedSince: "2026-01-05",
      value: 0,
    });
    expect(estimate.points.at(-1)?.value).toBeNull();
    expect(
      performanceWindow(history, "cumulative_return", "All").latest?.day,
    ).toBe("2026-01-02");
    expect(metricText(0.02, "estimated_cumulative_return")).toBe("2%");
    expect(metricText(-0.02, "estimated_drawdown")).toBe("-2%");
    expect(metricText(20, "estimated_net_gain")).toBe("€20.00");
    for (const invalid of [
      { estimated_since: null },
      { estimated_since: "2026-01-07" },
      { estimated_drawdown: "0.01" },
      { estimated_net_gain: "20 EUR" },
    ]) {
      expect(
        isGainHistory({
          ...history,
          account_points: [{ ...journalPoint, day: "2026-01-06", ...invalid }],
        }),
      ).toBe(false);
    }
  });
});

it("uses the imported cash-inclusive account and its own capital series on the five-chart view", () => {
  const history: GainHistory = {
    ...gainHistory,
    account_source: "PARQET_EXPORT",
    account_export_through: "2026-01-02",
    account_points: [
      {
        ...accountHistory.account_points[0],
        cash_balance: "1100",
        net_contributed_capital: "1000",
      },
      {
        ...accountHistory.account_points[1],
        portfolio_value: null,
        cash_balance: null,
        net_contributed_capital: "1000",
        estimated_since: "2026-01-01",
        estimated_portfolio_value: "3000",
      },
      {
        ...accountHistory.account_points[2],
        cash_balance: "0",
        net_contributed_capital: "1000",
      },
    ],
  };
  expect(isGainHistory(history)).toBe(true);
  expect(isGainHistory({ ...history, account_export_through: "missing" })).toBe(
    false,
  );
  expect(
    isGainHistory({
      ...history,
      account_points: [{ ...history.account_points![0], cash_balance: "1,23" }],
    }),
  ).toBe(false);
  expect(primaryMetric("gain", history)).toBe("net_gain");
  expect(primaryMetric("cumulative_return", history)).toBe("cumulative_return");
  expect(primaryMetric("drawdown", history)).toBe("drawdown");
  const plot = performanceWindow(history, "portfolio_value", "All", null, true);
  expect(
    plot.points.map((p) => [p.value, p.comparisonValue, p.cashBalance]),
  ).toEqual([
    [1100, 1000, 1100],
    [null, 1000, null],
    [1045, 1000, 0],
  ]);
  expect(plot.paths).toHaveLength(2);
  expect(plot.comparisonPaths).toHaveLength(1);
  expect(plot.estimatedDays).toBe(0);
});

it("plots cash-inclusive observations and securities on the same calendar without filling unknown cash", () => {
  const history: GainHistory = {
    portfolio_id: "fixture",
    open_positions: 1,
    closed_positions: 0,
    provisional: [],
    excluded: [],
    points: [
      { day: "2025-01-02", gain: null, covered_market_value: "83" },
      { day: "2025-01-03", gain: null, covered_market_value: null },
      { day: "2025-01-04", gain: null, covered_market_value: "89" },
    ],
    account_points: [
      {
        day: "2025-01-04",
        portfolio_value: "129",
        net_gain: null,
        cumulative_return: null,
        drawdown: null,
      },
      {
        day: "2025-01-05",
        portfolio_value: "131",
        net_gain: null,
        cumulative_return: null,
        drawdown: null,
      },
    ],
  };
  const dual = performanceWindow(history, "portfolio_value", "All", null, true);
  expect(dual.points.map((p) => [p.value, p.comparisonValue])).toEqual([
    [null, 83],
    [null, null],
    [129, 89],
    [131, null],
  ]);
  expect(dual.comparisonPaths).toHaveLength(2);
  expect(dual.observedDays).toBe(2);
  expect(dual.comparisonDays).toBe(2);
  expect(dual.latest?.value).toBe(131);
  const noCash = performanceWindow(
    { ...history, account_points: [] },
    "portfolio_value",
    "All",
    null,
    true,
  );
  expect(noCash.latest).toBeUndefined();
  expect(noCash.latestComparison?.comparisonValue).toBe(89);
  expect(noCash.latestIndex).toBe(2);
  expect(
    performanceWindow(history, "portfolio_value", "All").comparisonPaths,
  ).toHaveLength(0);
});

it("labels account estimates, prefers dated totals and breaks estimate paths at reconfirmations", () => {
  const account_points = [
    {
      day: "2025-01-02",
      portfolio_value: "90",
      estimated_portfolio_value: "99",
      estimated_since: "2025-01-02",
    },
    {
      day: "2025-01-03",
      portfolio_value: null,
      estimated_portfolio_value: "101",
      estimated_since: "2025-01-02",
    },
    {
      day: "2025-01-04",
      portfolio_value: null,
      estimated_portfolio_value: "104",
      estimated_since: "2025-01-04",
    },
  ].map((p) => ({
    ...p,
    net_gain: null,
    cumulative_return: null,
    drawdown: null,
  }));
  const h: GainHistory = { ...gainHistory, account_points };
  const shown = performanceWindow(h, "portfolio_value", "All", null, true);
  expect(shown.latest?.value).toBe(104);
  expect(shown.estimatedDays).toBe(2);
  expect(shown.paths.map((p) => p.estimated)).toEqual([false, true, true]);
  expect(shown.points.find((p) => p.day === "2025-01-02")?.value).toBe(90);
  expect(performanceWindow(h, "portfolio_value", "All").latest?.value).toBe(90);
});
