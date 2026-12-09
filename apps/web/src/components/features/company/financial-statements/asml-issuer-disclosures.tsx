"use client";

import { useState } from "react";
import { dateOnly, formatNumber } from "@/lib/display";

const geography = {
  source_url:
    "https://ourbrand.asml.com/m/6ea363f69344ebd4/original/asml-2025-annual-report-based-on-ifrs.pdf#page=281",
  locator: "Geographical information, customer-facility total net sales",
  basis:
    "ASML 2025 IFRS annual report comparative table; total net sales by customer facility",
  unit: "EUR million",
  periods: [
    {
      period_end: "2023-12-31",
      total: 27558.5,
      slices: {
        Japan: 613.6,
        "South Korea": 6949.2,
        Singapore: 282.1,
        Taiwan: 8074.6,
        China: 7251.8,
        "Rest of Asia": 3.9,
        Netherlands: 25.1,
        EMEA: 1206.8,
        "United States": 3151.4,
      },
    },
    {
      period_end: "2024-12-31",
      total: 28262.9,
      slices: {
        Japan: 1156,
        "South Korea": 6408.8,
        Singapore: 285,
        Taiwan: 4354,
        China: 10195.1,
        "Rest of Asia": 3.5,
        Netherlands: 16.6,
        EMEA: 1322.1,
        "United States": 4521.8,
      },
    },
    {
      period_end: "2025-12-31",
      total: 32667.3,
      slices: {
        Japan: 1420.9,
        "South Korea": 8159.6,
        Singapore: 608.4,
        Taiwan: 8337.9,
        China: 9519.7,
        "Rest of Asia": 2.7,
        Netherlands: 4.7,
        EMEA: 524.3,
        "United States": 4089.1,
      },
    },
  ],
} as const;
const outlook = [
  {
    as_of: "2026-10-14",
    target: "FY2027–FY2028",
    classification: "QUALITATIVE_OUTLOOK",
    summary:
      "Management expected planned supply to fall short of demand and was evaluating further 2028 capacity expansion.",
    source_url:
      "https://investor.asml.com/news-releases/news-release-details/asml-reports-eu11.7-billion-total-net-sales-and-eu5.0-billion-net-income-q3-2026",
    locator: "CEO statement and outlook",
  },
  {
    as_of: "2025-10-15",
    target: "FY2026",
    classification: "QUALITATIVE_OUTLOOK",
    summary:
      "Management did not expect total sales below FY2025 and expected China sales to decline significantly versus 2024 and 2025.",
    source_url:
      "https://investor.asml.com/news-releases/news-release-details/q3-2025-financial-results",
    locator: "CEO statement and outlook",
  },
  {
    as_of: "2025-07-16",
    target: "FY2026",
    classification: "QUALITATIVE_OUTLOOK",
    summary:
      "Management was preparing for growth but could not confirm FY2026 growth at the time.",
    source_url:
      "https://investor.asml.com/news-releases/news-release-details/q2-2025-financial-results",
    locator: "CEO statement and outlook",
  },
  {
    as_of: "2024-11",
    target: "FY2030",
    classification: "INVESTOR_DAY_SCENARIO",
    summary:
      "Scenario opportunity of approximately EUR 44–60 billion revenue and approximately 56–60% gross margin. Original presentation month retained as documented in the 2025 annual report.",
    source_url: "https://www.investor.asml.com/annual-reports/2025/financials",
    locator: "Long-term growth opportunity for 2030",
  },
] as const;

export function AsmlIssuerDisclosures() {
  const [selectedEnd, setSelectedEnd] = useState<string>(
    geography.periods.at(-1)!.period_end,
  );
  const selected =
    geography.periods.find((period) => period.period_end === selectedEnd) ??
    geography.periods.at(-1)!;
  const regions = Object.keys(geography.periods[0].slices) as Array<
    keyof (typeof geography.periods)[0]["slices"]
  >;

  return (
    <section
      className="rounded-xl border bg-card px-4 py-3"
      aria-label="Revenue geography and outlook"
    >
      <div className="space-y-5" id="asml-geography-outlook-title">
        <section className="space-y-2" aria-label="ASML revenue geography">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-semibold">Annual revenue geography</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Total net sales by customer facility · IFRS
              </p>
            </div>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Reported year
              <select
                value={selected.period_end}
                onChange={(event) => setSelectedEnd(event.target.value)}
                className="min-h-11 rounded-lg border bg-background px-3 text-sm text-foreground"
              >
                {geography.periods.map((period) => (
                  <option key={period.period_end} value={period.period_end}>
                    FY{period.period_end.slice(0, 4)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ul
            className="space-y-3 pb-3"
            aria-label="Largest reported shares of total net sales"
          >
            {[...regions]
              .sort((a, b) => selected.slices[b] - selected.slices[a])
              .slice(0, 4)
              .map((region) => {
                const share = (selected.slices[region] / selected.total) * 100;
                return (
                  <li key={region}>
                    <p className="flex items-baseline justify-between gap-3 text-sm">
                      <span>{region}</span>
                      <span className="font-semibold tabular-nums">
                        {formatNumber(String(share), 1)}%
                      </span>
                    </p>
                    <div
                      className="mt-1.5 h-1.5 rounded-full bg-muted"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  </li>
                );
              })}
          </ul>
          <div
            className="overflow-x-auto rounded-md border focus-visible:ring-2 focus-visible:ring-ring"
            tabIndex={0}
            role="region"
            aria-label="Annual revenue by country and region"
          >
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th scope="col" className="px-2 py-2 sm:px-3">
                    Country or region · EUR m
                  </th>
                  {geography.periods.map((period) => (
                    <th
                      key={period.period_end}
                      scope="col"
                      className="px-2 py-2 text-right sm:px-3"
                    >
                      FY{period.period_end.slice(0, 4)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {regions.map((region) => (
                  <tr key={region}>
                    <th scope="row" className="px-2 py-2 font-medium sm:px-3">
                      {region}
                    </th>
                    {geography.periods.map((period) => (
                      <td
                        key={period.period_end}
                        className="px-2 py-2 text-right tabular-nums sm:px-3"
                      >
                        {formatNumber(String(period.slices[region]), 1)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t font-semibold">
                <tr>
                  <th scope="row" className="px-2 py-2 sm:px-3">
                    Total net sales
                  </th>
                  {geography.periods.map((period) => (
                    <td
                      key={period.period_end}
                      className="px-2 py-2 text-right tabular-nums sm:px-3"
                    >
                      {formatNumber(String(period.total), 1)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
          <a
            href={geography.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-primary underline underline-offset-4"
          >
            ASML 2025 annual report · Geographical information
          </a>
        </section>
        <section className="space-y-2" aria-label="ASML outlook notes">
          <h3 className="text-sm font-semibold">Management commentary</h3>
          <ol className="divide-y">
            {outlook.map((event) => (
              <li key={event.as_of} className="space-y-1 py-2 text-sm">
                <p className="font-medium">
                  {event.as_of.length === 10
                    ? dateOnly(event.as_of)
                    : "November 2024"}{" "}
                  · {event.target} ·{" "}
                  {event.classification === "INVESTOR_DAY_SCENARIO"
                    ? "Investor Day scenario"
                    : "Qualitative outlook"}
                </p>
                <p>{event.summary}</p>
                <a
                  href={event.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-primary underline underline-offset-4"
                >
                  ASML · {event.locator}
                </a>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </section>
  );
}
