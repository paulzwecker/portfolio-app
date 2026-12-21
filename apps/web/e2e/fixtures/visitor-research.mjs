// Public research fixture deliberately contains company amounts and no account figures.
export const issuer = "a".repeat(20);
export const exchange = "b".repeat(20);
const second = "c".repeat(20);
const day = "2026-12-17";
const listing = {
  key: exchange,
  ticker: "SUN",
  venue: "NYSE",
  security: "Sunrise Manufacturing",
  currency: "USD",
  model_date: day,
  paper_date: day,
};
const empty = {
  as_of: day,
  scores: [],
  papers: [],
  series: [],
  models: [],
  filings: [],
};

function series(
  prefix,
  index,
  label,
  source,
  values,
  dates = ["2023-12-31", "2024-12-31", "2025-12-31"],
) {
  return {
    key: prefix + ":" + String(index).padStart(20, "0"),
    label,
    unit: "USD",
    points: values.map((value, i) => ({
      day: dates[i],
      value: String(value),
      source,
    })),
  };
}

export function visitorResearch(path) {
  if (path === "comparison")
    return {
      ratings: [
        {
          issuer,
          scores: [
            {
              name: "DURABILITY_10Y",
              score: "8",
              maximum: "10",
              direction: "HIGHER_IS_BETTER",
              effective: day,
            },
          ],
        },
      ],
      quotes: [
        {
          listing: exchange,
          currency: "USD",
          close: "80.25",
          day,
          return_3m: "0.075",
        },
      ],
    };
  if (path === "directory")
    return {
      issuers: [
        {
          key: issuer,
          name: "Sunrise Manufacturing",
          currency: "USD",
          lifecycle: "PORTFOLIO",
          listings: [
            listing,
            {
              ...listing,
              key: second,
              ticker: "SRM",
              venue: "XETRA",
              currency: "EUR",
              model_date: null,
              paper_date: null,
            },
          ],
          paper_date: day,
          filing_date: day,
        },
        {
          key: "d".repeat(20),
          name: "Winter Research",
          currency: null,
          lifecycle: "WATCHLIST",
          listings: [],
          paper_date: null,
          filing_date: null,
        },
      ],
    };
  if (path === "companies/" + issuer + "/" + second)
    return { ...empty, issuer, listing: second };
  if (path === "companies/" + "d".repeat(20) + "/none")
    return { ...empty, issuer: "d".repeat(20), listing: "none" };
  if (path !== "companies/" + issuer + "/" + exchange) return null;
  const revenue = series(
    "annual",
    1,
    "Revenue",
    "Reported",
    [122000000, 141000000, 165000000],
  );
  const dates = Array.from({ length: 60 }, (_, i) =>
    new Date(Date.UTC(2026, 9, 20 + i)).toISOString().slice(0, 10),
  );
  return {
    ...empty,
    issuer,
    listing: exchange,
    scores: [
      ["COMPOUNDER_QUALITY", "9"],
      ["DURABILITY_10Y", "8"],
      ["EXECUTION", "7"],
      ["RISK", "3"],
    ].map(([name, score]) => ({
      name,
      score,
      maximum: "10",
      direction: name === "RISK" ? "HIGHER_IS_RISK" : "HIGHER_IS_BETTER",
      effective: day,
    })),
    series: [
      revenue,
      series(
        "annual",
        2,
        "Operating profit",
        "Reported",
        [17300000, 23100000, 26800000],
      ),
      series(
        "quarterly",
        3,
        "Quarterly sales",
        "Reported",
        [42, 47],
        ["2026-03-31", "2026-06-30"],
      ),
      series(
        "segment",
        4,
        "Industrial robotics",
        "Operating data",
        [32, 38, 53],
      ),
      series(
        "estimate:annual",
        5,
        "Revenue",
        "Consensus",
        [186000000],
        ["2026-12-31"],
      ),
      series(
        "price",
        6,
        "Split-adjusted close",
        "Daily close",
        dates.map((_, i) =>
          (70 + 0.22 * i + Math.sin(i / 4) * 4 + Math.sin(i / 1.3)).toFixed(2),
        ),
        dates,
      ),
      series(
        "fair",
        7,
        "Enterprise DCF · Fair value",
        "Accepted fair value",
        [86, 92],
        [dates[0], dates[54]],
      ),
    ],
    models: [
      {
        method: "Enterprise DCF",
        currency: "USD",
        as_of: day,
        effective: day,
        status: "COMPLETE",
        reasoning:
          "Recurring service contracts support pricing power. The model assumes margins expand as the installed base grows.",
        fair_value: "92",
        irr: "0.146",
        return_basis: "Enterprise UFCF",
        reference_date: day,
        reference_status: "FRESH",
        scenarios: ["BEAR", "BASE", "BULL"].map((name, i) => ({
          name,
          probability: i === 1 ? "0.5" : "0.25",
          fair_value: ["62", "92", "122"][i],
          reasoning: [
            "Orders slow as customers delay equipment upgrades.",
            "Service revenue grows with the installed base.",
            "New production lines reach full capacity early.",
          ][i],
        })),
        assumptions: [
          {
            scenario: "BASELINE",
            year: 0,
            label: "Revenue",
            unit: "USD billion",
            value: "0.165",
          },
          ...["BEAR", "BASE", "BULL"].flatMap((scenario, i) => [
            {
              scenario,
              year: 0,
              label: "Terminal growth",
              unit: "ratio",
              value: ["0.01", "0.02", "0.03"][i],
            },
            ...[
              "Revenue growth",
              "EBIT margin",
              "Tax rate",
              "Discount rate",
            ].flatMap((label, k) =>
              Array.from({ length: 5 }, (_, j) => ({
                label,
                scenario,
                year: j + 1,
                value: String(
                  [
                    0.09 + i * 0.03 - 0.01 * j,
                    0.14 + i * 0.02 + 0.005 * j,
                    0.25,
                    0.1,
                  ][k].toFixed(4),
                ),
                unit: "ratio",
              })),
            ),
          ]),
        ],
        conditions: [
          {
            scenario: "BASE",
            year: 1,
            label: "Revenue growth",
            unit: "ratio",
            original: "0.12",
            current: "0.12",
            status: "UNCHANGED",
          },
        ],
      },
    ],
    papers: [
      {
        kind: "Model paper",
        method: "Enterprise DCF",
        published: day,
        markdown:
          "# A growing service business\n\nTechnicians service a growing fleet of industrial robots.\n\n## Competitive advantage\n\nFactory downtime is expensive. Customers renew contracts to secure fast repairs.\n\n```portfolio\n" +
          JSON.stringify({
            kind: "chart",
            title: "Annual revenue",
            keys: [revenue.key],
            type: "bar",
          }) +
          "\n```\n\n## Thesis breakers\n\nMonitor customer retention and service margins.",
      },
    ],
    filings: [
      {
        kind: "10-Q",
        period: "2026-09-30",
        published: day,
        url: "https://www.sec.gov/Archives/edgar/data/example.htm",
      },
      {
        kind: "10-K",
        period: "2025-12-31",
        published: "2026-03-04",
        url: null,
      },
    ],
  };
}
