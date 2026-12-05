import type { components } from "@portfolio/contracts";
import { isRecord } from "@/lib/domain-contracts";

export type PortfolioRisk = components["schemas"]["PortfolioRiskRead"];
export type RiskPoint = components["schemas"]["RiskPoint"];
export type RiskWindow = PortfolioRisk["window"];

export const riskWindows = ["6M", "1Y", "3Y"] as const;
const weeks: Record<RiskWindow, number> = { "6M": 26, "1Y": 52, "3Y": 156 };
const riskFreeSource =
  "https://data.ecb.europa.eu/data/datasets/EST/EST.B.EU000A2QQF08.CI";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const matchesId = (v: unknown) => typeof v === "string" && uuid.test(v);
const dateOnly = (v: unknown) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v));
const decimal = (v: unknown) =>
  typeof v === "string" &&
  /^-?\d+(?:\.\d+)?$/.test(v) &&
  Number.isFinite(Number(v));
const nullableDecimal = (v: unknown) => v === null || decimal(v);
const count = (v: unknown, maximum: number) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= maximum;

function point(v: unknown, maximum: number, through: string) {
  return (
    isRecord(v) &&
    typeof v.label === "string" &&
    (v.listing_id === null || matchesId(v.listing_id)) &&
    (v.ticker === null || typeof v.ticker === "string") &&
    (v.venue === null || typeof v.venue === "string") &&
    count(v.observations, maximum) &&
    (v.observations === 0
      ? v.first_week === null && v.last_week === null
      : dateOnly(v.first_week) &&
        dateOnly(v.last_week) &&
        String(v.first_week) <= String(v.last_week) &&
        String(v.last_week) <= through) &&
    [
      v.annual_return,
      v.annual_volatility,
      v.sharpe,
      v.beta,
      v.annual_alpha,
    ].every(nullableDecimal) &&
    (v.annual_volatility === null || Number(v.annual_volatility) >= 0)
  );
}

function concentration(v: unknown) {
  return (
    isRecord(v) &&
    (v.as_of === null ||
      (typeof v.as_of === "string" && Number.isFinite(Date.parse(v.as_of)))) &&
    nullableDecimal(v.top_five_weight) &&
    Array.isArray(v.positions) &&
    v.positions.length <= 5 &&
    v.positions.every(
      (p: unknown) =>
        isRecord(p) &&
        typeof p.name === "string" &&
        decimal(p.weight) &&
        Number(p.weight) > 0 &&
        ((matchesId(p.company_id) && p.listing_id === null) ||
          (p.company_id === null && matchesId(p.listing_id))),
    )
  );
}

export function isPortfolioRisk(v: unknown): v is PortfolioRisk {
  if (
    !isRecord(v) ||
    !riskWindows.includes(v.window as RiskWindow) ||
    !dateOnly(v.through)
  )
    return false;
  const maximum = weeks[v.window as RiskWindow];
  const through = String(v.through);
  return (
    matchesId(v.portfolio_id) &&
    v.expected_weeks === maximum &&
    v.minimum_weeks === Math.ceil(maximum * 0.8) &&
    count(v.risk_free_weeks, maximum) &&
    (v.risk_free_weeks === 0
      ? v.risk_free_source_url === null
      : v.risk_free_source_url === riskFreeSource) &&
    point(v.portfolio, maximum, through) &&
    point(v.benchmark, maximum, through) &&
    Array.isArray(v.holdings) &&
    v.holdings.every(
      (row: unknown) =>
        isRecord(row) &&
        matchesId(row.listing_id) &&
        point(row, maximum, through),
    ) &&
    new Set(v.holdings.map((row) => row.listing_id)).size ===
      v.holdings.length &&
    concentration(v.concentration) &&
    Array.isArray(v.issues) &&
    v.issues.every((issue: unknown) => typeof issue === "string")
  );
}
