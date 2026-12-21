import type { components } from "@portfolio/contracts";
import { visitorBackend } from "./server-access";

type Public = components["schemas"];
export type VisitorPortfolio = Public["VisitorPortfolio"];
export type VisitorSummary = Public["VisitorSummary"];
type Check = (v: unknown) => boolean;
const list =
  (entry: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(entry);
const nullable =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const oneOf =
  (...options: string[]): Check =>
  (v) =>
    typeof v === "string" && options.includes(v);

// Validate every field, including nested rows, before a response can enter a
// client component or the server-rendered page. Reject unknown keys on drift.
function closed<T extends object>(fields: Record<keyof T, Check>) {
  const keys = Object.keys(fields) as (keyof T)[];
  return (v: unknown): v is T =>
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((key) => Object.hasOwn(v, key) && fields[key]((v as T)[key]));
}

const name: Check = (v) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= 240;
const day: Check = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v));
const month: Check = (v) =>
  typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const percent = nullable(
  (v) => typeof v === "string" && /^-?\d{1,15}\.\d{2}$/.test(v),
);
const weight = nullable(
  (v) => percent(v) && Number(v) >= 0 && Number(v) <= 100,
);
const holdings = list(
  closed<Public["VisitorHolding"]>({
    name,
    ticker: name,
    weight_percent: weight,
  }),
);
const basic = { market_date: nullable(day), holdings };
const allocation = closed<Public["VisitorAllocation"]>({
  name,
  weight,
  target: weight,
  gap: percent,
});
const exposure = list(
  closed<Public["VisitorExposure"]>({
    label: name,
    weight,
    tickers: list(name),
  }),
);
const overview = closed<VisitorSummary>({
  ...basic,
  allocations: list(allocation),
  cash: allocation,
  top_five: weight,
  country: exposure,
  technology: exposure,
  strategy: nullable(
    closed<Public["VisitorStrategy"]>({
      effective: day,
      required_return: weight,
      max_position: weight,
    }),
  ),
});
const performance = closed<Public["VisitorPerformance"]>({
  periods: list(
    closed<Public["VisitorPeriod"]>({
      period: oneOf(
        "Week",
        "Month",
        "MTD",
        "YTD",
        "1Y",
        "2Y",
        "3Y",
        "5Y",
        "All",
      ),
      start: day,
      end: day,
      total_return: percent,
      annualized_irr: percent,
      drawdown: percent,
      benchmark: percent,
      points: list(
        (p) =>
          Array.isArray(p) &&
          p.length === 3 &&
          day(p[0]) &&
          percent(p[1]) &&
          percent(p[2]),
      ),
    }),
  ),
});
const riskPoint = closed<Public["VisitorRiskPoint"]>({
  name,
  ticker: nullable(name),
  annual_return: percent,
  volatility: percent,
});
const risk = closed<Public["VisitorRisk"]>({
  window: oneOf("6M", "1Y", "3Y"),
  through: day,
  portfolio: riskPoint,
  benchmark: riskPoint,
  holdings: list(riskPoint),
});
const calendar = closed<Public["VisitorCalendar"]>({
  month,
  events: list(
    closed<Public["VisitorEvent"]>({
      day,
      name,
      ticker: nullable(name),
      period_end: nullable(day),
      expected: (v) => typeof v === "boolean",
      form: oneOf(
        "10-K",
        "10-Q",
        "8-K",
        "6-K",
        "20-F",
        "40-F",
        "Results",
        "Filing",
      ),
    }),
  ),
});
const review = closed<Public["VisitorReview"]>({
  items: list(
    closed<Public["VisitorReviewItem"]>({
      name,
      published: nullable(day),
      status: oneOf(
        "Awaiting assessment",
        "In review",
        "Accepted",
        "Rejected",
        "Keep",
        "Revisit",
        "More evidence needed",
        "Reviewed",
        "No publication",
      ),
    }),
  ),
});
const transactions = closed<Public["VisitorTransactions"]>({
  items: list(
    closed<Public["VisitorActivity"]>({
      month,
      kind: oneOf(
        "BUY",
        "SELL",
        "DIVIDEND",
        "SPLIT",
        "DEPOSIT",
        "WITHDRAWAL",
        "INTEREST",
        "FEE",
        "TAX",
        "CASH_TRANSFER",
        "SECURITY_TRANSFER",
      ),
      share: weight,
    }),
  ),
});

async function read<T>(
  suffix: string,
  valid: (data: unknown) => data is T,
): Promise<T | "private" | "unavailable"> {
  try {
    const backend = visitorBackend();
    if (!backend) return "private";
    const url = new URL(backend.url);
    url.pathname += suffix;
    const response = await fetch(url, {
      method: "GET",
      headers: { "X-API-Access-Token": backend.apiToken },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    });
    // During a rolling upgrade the previous API still requires a session
    // for unknown paths. Its holdings-only projection remains available.
    if (
      response.status === 404 ||
      (suffix === "/summary" && response.status === 401)
    )
      return "private";
    if (!response.ok) return "unavailable";
    const data: unknown = await response.json();
    return valid(data) ? data : "unavailable";
  } catch {
    return "unavailable";
  }
}

export const visitorPortfolio = () => read("", closed<VisitorPortfolio>(basic));
export const visitorSummary = () => read("/summary", overview);
export const visitorPerformance = () => read("/performance", performance);
export const visitorReview = () => read("/review", review);
export const visitorTransactions = () => read("/transactions", transactions);

export async function visitorRisk(window: string) {
  if (!["6M", "1Y", "3Y"].includes(window)) return "unavailable";
  const result = await read("/risk/" + window, risk);
  return typeof result === "object" && result.window === window
    ? result
    : "unavailable";
}

export async function visitorCalendar(period: string) {
  if (!month(period)) return "unavailable";
  const result = await read("/calendar/" + period, calendar);
  return typeof result === "object" &&
    result.month === period &&
    result.events.every((event) => event.day.startsWith(period + "-"))
    ? result
    : "unavailable";
}

export type VisitorDirectory = Public["VisitorDirectory"];
export type VisitorIssuer = Public["VisitorIssuer"];
export type VisitorListing = Public["VisitorListing"];
export type VisitorCompany = Public["VisitorCompany"];
export type VisitorModel = Public["VisitorModel"];
export type VisitorSeries = Public["VisitorSeries"];

const publicKey: Check = (v) =>
  typeof v === "string" && /^[a-f0-9]{20}$/.test(v);
const currency: Check = (v) => typeof v === "string" && /^[A-Z]{3}$/.test(v);
const decimal: Check = (v) =>
  typeof v === "string" &&
  /^-?\d+(?:\.\d+)?$/.test(v) &&
  Number.isFinite(Number(v));
const markdown: Check = (v) =>
  typeof v === "string" &&
  !/\b[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b|https?:\/\/|<img\b|<script\b/i.test(
    v,
  );
const directory = closed<VisitorDirectory>({
  issuers: list(
    closed<VisitorIssuer>({
      key: publicKey,
      name,
      currency: nullable(currency),
      lifecycle: nullable(oneOf("PORTFOLIO", "WATCHLIST", "CANDIDATE", "DROP")),
      listings: list(
        closed<VisitorListing>({
          key: publicKey,
          ticker: name,
          venue: name,
          currency: nullable(currency),
          security: name,
          model_date: nullable(day),
          paper_date: nullable(day),
        }),
      ),
      paper_date: nullable(day),
      filing_date: nullable(day),
    }),
  ),
});
const filingLink: Check = (v) => {
  if (typeof v !== "string" || /[\s\\?#@]/.test(v)) return false;
  try {
    const url = new URL(v);
    return (
      url.protocol === "https:" &&
      ((url.host === "www.sec.gov" &&
        url.pathname.startsWith("/Archives/edgar/")) ||
        url.host === "www.syensqo.com" ||
        url.host === "cdn.financialreports.eu")
    );
  } catch {
    return false;
  }
};
const method = oneOf(
  "Enterprise DCF",
  "Owner cash flow",
  "Residual income",
  "Source scenarios",
);
const coordinates = {
  scenario: oneOf("BASELINE", "BEAR", "BASE", "BULL", "POINT"),
  year: (v: unknown) =>
    typeof v === "number" && Number.isSafeInteger(v) && v >= 0,
  label: name,
  unit: name,
};
const model = closed<VisitorModel>({
  method,
  currency,
  as_of: day,
  effective: day,
  status: oneOf("COMPLETE", "PARTIAL", "UNAVAILABLE"),
  reasoning: markdown,
  scenarios: list(
    closed<Public["VisitorScenario"]>({
      name: oneOf("BEAR", "BASE", "BULL"),
      probability: decimal,
      fair_value: decimal,
      reasoning: markdown,
    }),
  ),
  fair_value: nullable(decimal),
  irr: nullable(decimal),
  return_basis: nullable(
    oneOf(
      "Enterprise UFCF",
      "Enterprise UFCF · H-model",
      "Equity · Owner cash flow",
      "Equity · Reviewed return",
      "Equity · Residual income",
    ),
  ),
  reference_date: nullable(day),
  reference_status: nullable(
    oneOf(
      "FRESH",
      "STALE",
      "QUALITY_CHECK",
      "NO_DATA",
      "CURRENCY_MISMATCH",
      "CURRENCY_UNKNOWN",
    ),
  ),
  assumptions: list(
    closed<Public["VisitorInput"]>({ ...coordinates, value: decimal }),
  ),
  conditions: list(
    closed<Public["VisitorCondition"]>({
      ...coordinates,
      original: nullable(decimal),
      current: nullable(decimal),
      status: oneOf("UNCHANGED", "CHANGED", "UNAVAILABLE"),
    }),
  ),
});
export type VisitorComparison = Public["VisitorComparison"];
const scoreList = list(
  closed<Public["VisitorScore"]>({
    name: oneOf("COMPOUNDER_QUALITY", "DURABILITY_10Y", "EXECUTION", "RISK"),
    score: decimal,
    maximum: decimal,
    direction: oneOf("HIGHER_IS_RISK", "HIGHER_IS_BETTER"),
    effective: day,
  }),
);
const comparison = closed<VisitorComparison>({
  ratings: list(
    closed<Public["VisitorRating"]>({ issuer: publicKey, scores: scoreList }),
  ),
  quotes: list(
    closed<Public["VisitorClose"]>({
      listing: publicKey,
      day,
      currency,
      close: decimal,
      return_3m: nullable(decimal),
    }),
  ),
});
export const visitorComparison = () => read("/comparison", comparison);

const company = closed<VisitorCompany>({
  issuer: publicKey,
  listing: (v) => v === "none" || publicKey(v),
  as_of: day,
  scores: scoreList,
  models: list(model),
  papers: list(
    closed<Public["VisitorPaper"]>({
      kind: oneOf("Company paper", "Model paper", "Model reasoning"),
      method: nullable(method),
      published: day,
      markdown,
    }),
  ),
  series: list(
    closed<VisitorSeries>({
      key: (v) =>
        typeof v === "string" &&
        /^(annual|quarterly|actual|estimate|guidance|model|segment|price|fair)(?::annual|:quarterly)?:[a-f0-9]{20}$/.test(
          v,
        ),
      label: name,
      unit: name,
      points: list(
        closed<Public["VisitorObservation"]>({
          day,
          value: decimal,
          source: oneOf(
            "Reported",
            "Consensus",
            "Guidance",
            "Accepted model",
            "Operating data",
            "Daily close",
            "Accepted fair value",
          ),
        }),
      ),
    }),
  ),
  filings: list(
    closed<Public["VisitorFiling"]>({
      kind: oneOf(
        "10-K",
        "10-Q",
        "8-K",
        "20-F",
        "6-K",
        "ANNUAL_REPORT",
        "EARNINGS_RELEASE",
        "OTHER",
      ),
      published: day,
      period: nullable(day),
      url: nullable(filingLink),
    }),
  ),
});
export const visitorDirectory = () => read("/directory", directory);
export async function visitorCompany(issuer: string, listing: string) {
  if (!publicKey(issuer) || (listing !== "none" && !publicKey(listing)))
    return "unavailable";
  const result = await read("/companies/" + issuer + "/" + listing, company);
  return typeof result === "object" &&
    result.issuer === issuer &&
    result.listing === listing &&
    result.series.every(
      (s) =>
        (!s.key.startsWith("price:") && !s.key.startsWith("fair:")) ||
        currency(s.unit),
    )
    ? result
    : "unavailable";
}
