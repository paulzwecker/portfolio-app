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
