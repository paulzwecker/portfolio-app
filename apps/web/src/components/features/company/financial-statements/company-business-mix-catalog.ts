import {
  publishedGeography,
  publishedOutlook,
} from "./company-mix-asml-disclosures";
import type { BusinessBreakdown } from "./company-business-mix-data";

type Commentary = {
  as_of: string;
  target: string;
  classification: "QUALITATIVE_OUTLOOK" | "INVESTOR_DAY_SCENARIO";
  summary: string;
  source_url: string;
  locator: string;
};

type BusinessMixSource = {
  dimensions: readonly BusinessBreakdown[];
  commentary?: {
    anchor: string;
    dimension: string;
    publisher: string;
    entries: readonly Commentary[];
  };
};

const regions = Object.keys(publishedGeography.periods[0].slices) as Array<
  keyof (typeof publishedGeography.periods)[0]["slices"]
>;

const netSystemSales = {
  measure: "share",
  publishers: ["ASML", "ASML Holding N.V."],
  sourceTitle: "ASML presentation",
  scopes: [
    {
      cadences: ["quarterly"],
      basis: "Issuer-reported share of net system sales",
    },
  ],
} as const;
const annualGeographyBasis =
  "Issuer-defined non-IFRS net revenue by merchant-requested billing location; distinct from IFRS non-interest revenue and from underlying end-customer location";
const interimGeographyBasis =
  "Adyen non-IFRS net revenue, merchant-requested billing location; denominator is total consolidated net revenue";
const netRevenue = {
  measure: "amount",
  publishers: ["Adyen", "Adyen N.V."],
  amountUnit: "EUR m",
  totalLabel: "Total net revenue",
} as const;
const thousandEuros = { unit: "EUR thousand", amountScale: 1000 } as const;

/** Match legacy metric identifiers and disclosed denominators to display metadata. */
const sources: Readonly<Record<string, BusinessMixSource>> = {
  "AMS:ASML": {
    dimensions: [
      {
        id: "revenue",
        title: "Annual revenue geography",
        menuLabel: "Revenue geography",
        basis: "Total net sales by customer facility · IFRS",
        sourceTitle: "ASML 2025 annual report · Geographical information",
        totalLabel: "Total net sales",
        measure: "published",
        amountUnit: "EUR m",
        categories: regions.map((region) => [region, region] as const),
        periods: publishedGeography.periods.map((period) => ({
          end: period.period_end,
          period: `FY${period.period_end.slice(0, 4)}`,
          source: publishedGeography.source_url,
          total: period.total,
          issues: 0,
          slices: regions.map((region) => ({
            id: region,
            label: region,
            share: (period.slices[region] / period.total) * 100,
            amount: period.slices[region],
          })),
        })),
      },
      {
        ...netSystemSales,
        id: "technology",
        title: "Technology",
        basis: "Issuer-reported share of net system sales",
        categories: [
          ["asml.euv_share", "EUV"],
          ["asml.arfi_share", "ArF immersion"],
          ["asml.arf_dry_share", "ArF dry"],
          ["asml.krf_share", "KrF"],
          ["asml.i_line_share", "I-line"],
          ["asml.metrology_inspection_share", "Metrology and inspection"],
        ],
      },
      {
        ...netSystemSales,
        id: "endMarket",
        title: "End market",
        basis: "Issuer-reported share of net system sales",
        categories: [
          ["asml.logic_share", "Logic"],
          ["asml.memory_share", "Memory"],
        ],
      },
      {
        ...netSystemSales,
        id: "shipTo",
        title: "Shipment destination",
        basis: "Issuer-reported ship-to share of net system sales",
        scopes: [
          {
            cadences: ["quarterly"],
            basis: "Issuer-reported ship-to share of net system sales",
          },
        ],
        categories: [
          ["asml.ship_to_south_korea_share", "South Korea"],
          ["asml.ship_to_taiwan_share", "Taiwan"],
          ["asml.ship_to_china_share", "Mainland China"],
          ["asml.ship_to_us_share", "United States"],
          ["asml.ship_to_japan_share", "Japan"],
          ["asml.ship_to_rest_of_asia_share", "Rest of Asia"],
        ],
      },
    ],
    commentary: {
      anchor: "asml-geography-outlook-title",
      dimension: "revenue",
      publisher: "ASML",
      entries: publishedOutlook,
    },
  },
  "AMS:ADYEN": {
    dimensions: [
      {
        ...netRevenue,
        id: "revenue",
        title: "Revenue geography",
        basis:
          "Consolidated net revenue by merchant-requested billing location",
        scopes: [
          {
            ...thousandEuros,
            cadences: ["annual"],
            basis: annualGeographyBasis,
            totalMetric: "adyen.geography_total_net_revenue",
            totalBasis: annualGeographyBasis,
          },
          {
            ...thousandEuros,
            cadences: ["half-year"],
            basis: interimGeographyBasis,
            totalMetric: "adyen.geography_total_net_revenue",
            totalBasis: interimGeographyBasis,
          },
        ],
        categories: [
          ["adyen.emea_net_revenue", "Europe, Middle East and Africa"],
          ["adyen.north_america_net_revenue", "North America"],
          ["adyen.apac_net_revenue", "Asia-Pacific"],
          ["adyen.latam_net_revenue", "Latin America"],
        ],
      },
      {
        ...netRevenue,
        id: "commercialPillars",
        title: "Commercial pillars",
        basis: "Commercial pillar share of consolidated net revenue",
        scopes: [
          {
            ...thousandEuros,
            cadences: ["annual"],
            basis: "Issuer-defined net revenue by business pillar",
            totalMetric: "adyen.geography_total_net_revenue",
            totalBasis: annualGeographyBasis,
          },
          {
            ...thousandEuros,
            cadences: ["half-year"],
            basis:
              "Adyen non-IFRS net revenue by commercial pillar; denominator is total consolidated net revenue",
            totalMetric: "adyen.geography_total_net_revenue",
            totalBasis: interimGeographyBasis,
          },
          {
            unit: "EUR million",
            amountScale: 1,
            cadences: ["quarterly"],
            basis: "Issuer-defined net revenue by business pillar",
            totalMetric: "net_revenue",
            totalBasis: "Group reported currency",
          },
        ],
        categories: [
          ["adyen.digital_net_revenue", "Digital"],
          ["adyen.unified_commerce_net_revenue", "Unified Commerce"],
          ["adyen.platforms_net_revenue", "Platforms"],
        ],
      },
    ],
  },
};

export function companyMixSource(
  listings: readonly { venue: string; ticker: string }[],
): BusinessMixSource | undefined {
  const keys = new Set(
    listings.map(({ venue, ticker }) => `${venue}:${ticker}`),
  );
  const matches = [...keys]
    .map((key) => sources[key])
    .filter((source) => source !== undefined);
  return matches.length === 1 ? matches[0] : undefined;
}
