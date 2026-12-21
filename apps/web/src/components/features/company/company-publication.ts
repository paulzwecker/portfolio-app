import type {
  VisitorIssuer,
  VisitorListing,
  VisitorCompany,
  VisitorSummary,
} from "@/lib/visitor-portfolio";
import type { CompanyDetail } from "@/lib/domain-contracts";

export type CompanyPublication = {
  data: VisitorCompany;
  issuer: VisitorIssuer;
  listing?: VisitorListing;
  allocation?: VisitorSummary["allocations"][number];
};

export type CompanyIdentity = {
  company: Pick<
    CompanyDetail["company"],
    "id" | "name" | "reporting_currency" | "lifecycle" | "is_demo"
  >;
  listings: Pick<
    CompanyDetail["listings"][number],
    "id" | "ticker" | "venue" | "currency"
  >[];
};

export function publishedIdentity({
  issuer,
}: CompanyPublication): CompanyIdentity {
  return {
    company: {
      id: issuer.key,
      name: issuer.name,
      reporting_currency: issuer.currency,
      lifecycle: issuer.lifecycle,
      is_demo: false,
    },
    listings: issuer.listings.map(({ key, ticker, venue, currency }) => ({
      id: key,
      ticker,
      venue,
      currency,
    })),
  };
}

export function publishedPrice({ data, listing }: CompanyPublication) {
  return data.series.find(
    (s) => s.key.startsWith("price:") && s.unit === listing?.currency,
  );
}
