"use client";

import { dateOnly } from "@/lib/display";
import { AsmlMixComparison } from "./asml-mix-comparison";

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

const regions = Object.keys(geography.periods[0].slices) as Array<
  keyof (typeof geography.periods)[0]["slices"]
>;

export function AsmlIssuerDisclosures() {
  return (
    <div id="asml-geography-outlook-title" className="min-w-0 space-y-4">
      <AsmlMixComparison
        title="Annual revenue geography"
        basis="Total net sales by customer facility · IFRS"
        sourceTitle="ASML 2025 annual report · Geographical information"
        amountUnit="EUR m"
        categories={regions.map((region) => ({ id: region, label: region }))}
        periods={geography.periods.map((period) => ({
          end: period.period_end,
          period: `FY${period.period_end.slice(0, 4)}`,
          source: geography.source_url,
          total: period.total,
          issues: 0,
          slices: regions.map((region) => ({
            id: region,
            label: region,
            share: (period.slices[region] / period.total) * 100,
            amount: period.slices[region],
          })),
        }))}
      />
      <section
        className="space-y-2 rounded-xl border bg-card p-4 sm:p-5"
        aria-label="ASML outlook notes"
      >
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
  );
}
