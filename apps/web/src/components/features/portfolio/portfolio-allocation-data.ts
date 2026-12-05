import { companyResearchHref } from "../company/company-navigation";
import type { Overview } from "@/lib/domain-contracts";
import { currency, nullableNumber, portfolioPositions } from "./portfolio-data";

type ExposureItem = {
  key: string;
  kind: "security" | "cash";
  name: string;
  detail: string;
  baseValue: string | null;
  weight: string | null;
  status: string;
  href?: string;
};

export function allocationItems(overview: Overview): ExposureItem[] {
  const heldListings = new Set(
    portfolioPositions(overview).map((position) => position.listing_id),
  );
  const companies: ExposureItem[] = overview.companies
    .filter((row) =>
      row.positions.some((position) => heldListings.has(position.listing_id)),
    )
    .map((row) => ({
      key: `company-${row.company.id}`,
      kind: "security",
      name: row.company.name,
      detail:
        row.positions
          .map((position) => `${position.ticker} · ${position.venue}`)
          .join(", ") || "No listing context",
      weight: row.current_weight,
      baseValue: row.current_market_value,
      status: row.allocation_status,
      href: companyResearchHref(row.company.id, {
        listingId: row.positions[0]?.listing_id,
        fromPortfolio: true,
      }),
    }));
  const standalone: ExposureItem[] = overview.standalone_positions
    .filter((position) => heldListings.has(position.listing_id))
    .map((position) => ({
      key: `listing-${position.listing_id}`,
      kind: "security",
      name: position.security_name,
      detail: `${position.ticker} · ${position.venue} · ${position.currency ?? "Currency unknown"}`,
      weight: position.portfolio_weight ?? null,
      baseValue: position.base_market_value,
      status: position.valuation_status,
    }));
  const cash: ExposureItem[] = overview.cash_valuations.map((item) => ({
    key: `cash-${item.currency}`,
    kind: "cash",
    name: `${item.currency} cash`,
    detail:
      item.balance === null
        ? "Balance unavailable"
        : currency(item.balance, item.currency),
    weight: item.portfolio_weight ?? null,
    baseValue: item.base_market_value,
    status: item.valuation_status,
  }));
  return [...companies, ...standalone, ...cash].sort((left, right) => {
    const a = nullableNumber(left.weight);
    const b = nullableNumber(right.weight);
    if (a === null) return b === null ? left.name.localeCompare(right.name) : 1;
    if (b === null) return -1;
    return b - a;
  });
}
