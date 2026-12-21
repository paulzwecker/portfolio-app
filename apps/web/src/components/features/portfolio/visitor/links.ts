import type {
  VisitorDirectory,
  VisitorIssuer,
  VisitorListing,
  VisitorPortfolio,
} from "@/lib/visitor-portfolio";
import type { CompanyView } from "../../company/company-view-tabs";

export const visitorHome = "/portfolio/visitor";
export function companyHref(
  issuer: VisitorIssuer,
  listing: VisitorListing | undefined = issuer.listings[0],
  view: CompanyView = "overview",
) {
  return visitorCompanyPath(issuer.key, listing?.key ?? "none", view);
}

export function visitorCompanyPath(
  issuer: string,
  listing: string,
  view: CompanyView,
) {
  return (
    visitorHome +
    "?" +
    new URLSearchParams({ section: "company", issuer, listing, view })
  );
}

// Match visitor_publication.public_key on UUID bytes, independent of formatting.
export async function publicationKey(id: string) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return null;
  const hex = id.replaceAll("-", "");
  const bytes = Uint8Array.from({ length: 16 }, (_, i) =>
    Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16),
  );
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash, 0, 10), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function identifyHolding(
  directory: VisitorDirectory | undefined,
  holding: VisitorPortfolio["holdings"][number],
) {
  const matches = directory?.issuers.flatMap((issuer) =>
    issuer.listings
      .filter(
        (listing) =>
          listing.ticker === holding.ticker &&
          listing.security === holding.name,
      )
      .map((listing) => ({ issuer, listing })),
  );
  return matches?.length === 1 ? matches[0] : undefined;
}
export function preferredIssuer(
  directory: VisitorDirectory,
  portfolio: VisitorPortfolio,
) {
  for (const h of portfolio.holdings) {
    const match = identifyHolding(directory, h);
    if (match) return match;
  }
  const issuer =
    directory.issuers.find((i) => i.listings.some((l) => l.model_date)) ??
    directory.issuers[0];
  return issuer ? { issuer, listing: issuer.listings[0] } : undefined;
}
export const linkStyle =
  "font-medium text-primary underline-offset-4 hover:underline focus-visible:underline";
export const selectStyle =
  "min-h-10 max-w-full rounded-lg border bg-card px-2 text-sm";
export function pretty(value: string) {
  return value[0] + value.slice(1).replaceAll("_", " ").toLowerCase();
}
