import type { components } from "@portfolio/contracts";
import { visitorBackend } from "./server-access";

export type VisitorPortfolio = components["schemas"]["VisitorPortfolio"];

function isVisitorPortfolio(value: unknown): value is VisitorPortfolio {
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).length !== 2 ||
    !("market_date" in value) ||
    !("holdings" in value) ||
    !Array.isArray(value.holdings)
  )
    return false;
  const date = value.market_date;
  if (
    date !== null &&
    (typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)))
  )
    return false;
  return value.holdings.every(
    (row: unknown) =>
      !!row &&
      typeof row === "object" &&
      Object.keys(row).length === 3 &&
      "name" in row &&
      typeof row.name === "string" &&
      row.name.trim().length > 0 &&
      "ticker" in row &&
      typeof row.ticker === "string" &&
      row.ticker.trim().length > 0 &&
      "weight_percent" in row &&
      (row.weight_percent === null ||
        (typeof row.weight_percent === "string" &&
          /^\d{1,3}\.\d{2}$/.test(row.weight_percent) &&
          Number(row.weight_percent) <= 100)),
  );
}

export async function visitorPortfolio(): Promise<
  VisitorPortfolio | "private" | "unavailable"
> {
  try {
    const backend = visitorBackend();
    if (!backend) return "private";
    const response = await fetch(backend.url, {
      method: "GET",
      headers: { "X-API-Access-Token": backend.apiToken },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404) return "private";
    if (!response.ok) return "unavailable";
    const data: unknown = await response.json();
    return isVisitorPortfolio(data) ? data : "unavailable";
  } catch {
    return "unavailable";
  }
}
