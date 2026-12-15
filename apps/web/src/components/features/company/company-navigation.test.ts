import { describe, expect, it } from "vitest";
import {
  companyResearchHref,
  selectedCompanyListing,
} from "./company-navigation";
import type { CompanyDetail } from "@/lib/domain-contracts";
const detail = {
  listings: [{ id: "first" }, { id: "held" }],
  positions: [{ listing_id: "held" }],
} as CompanyDetail;
describe("research listing navigation", () => {
  it("defaults to a held identity and honors another canonical listing", () => {
    expect(selectedCompanyListing(detail, null)).toBe("held");
    expect(selectedCompanyListing(detail, "first")).toBe("first");
    expect(selectedCompanyListing(detail, "foreign-company-listing")).toBe(
      "held",
    );
    expect(
      selectedCompanyListing(
        { ...detail, listings: [], positions: [] },
        "held",
      ),
    ).toBe("");
  });
  it("keeps company, listing and portfolio origin across research views without accepting a return URL", () => {
    const url = new URL(
      companyResearchHref("company", {
        listingId: "held",
        fromPortfolio: true,
        view: "history",
      }),
      "https://example.test",
    );
    expect(url.pathname).toBe("/portfolio/company/company");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      listing: "held",
      from: "portfolio",
      view: "history",
    });
    expect(companyResearchHref("company")).toBe("/portfolio/company/company");
  });
  it("keeps the chosen model on a detour to its financials", () => {
    const href = companyResearchHref("company", {
      view: "financials",
      listingId: "held",
      modelId: "operating",
      fromPortfolio: true,
      backToModels: true,
    });
    const query = new URL(href, "https://example.test").searchParams;
    expect(query.get("model")).toBe("operating");
    expect(query.get("back")).toBe("models");
  });
  it("preserves the selected listing and model when drilling in from the portfolio directory", () => {
    const href = companyResearchHref("hold", {
      view: "valuation",
      listingId: "held",
      fromPortfolio: true,
      modelId: "operating",
      backToModels: true,
    });
    const url = new URL(href, "https://example.test");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      view: "valuation",
      model: "operating",
      listing: "held",
      from: "portfolio",
      back: "models",
    });
  });
});
