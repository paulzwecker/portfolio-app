import { describe, expect, it } from "vitest";
import { isGainHistory } from "@/lib/domain-contracts";
import {
  firstMetric,
  initialMetric,
  metricText,
  performanceWindow,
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

describe("performance chart", () => {
  it("preserves gain-only history and breaks the plotted line at missing marks", () => {
    expect(isGainHistory(gainHistory)).toBe(true);
    const gains = performanceWindow(gainHistory, "gain", "All");
    expect(gains.paths).toHaveLength(2);
    expect(
      performanceWindow(gainHistory, "cumulative_return", "All").paths,
    ).toEqual([]);
    expect(performanceWindow(gainHistory, "drawdown", "30D").trough).toBeNull();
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
});
