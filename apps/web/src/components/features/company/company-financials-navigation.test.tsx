import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CompanyExplorerWorkspace } from "./company-explorer-workspace";
import {
  companyViewFromLocation,
  isOperatingCompanyAnchor,
} from "./company-view-tabs";

const route = vi.hoisted(() => ({ search: "", ticker: "ASML" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(route.search),
}));
vi.mock("@/hooks/use-research", () => ({
  useResearch: (path: string) => ({
    data:
      path === "companies/company"
        ? {
            company: { id: "company", name: route.ticker },
            listings: [{ id: "listing", venue: "AMS", ticker: route.ticker }],
            positions: [],
          }
        : undefined,
    retry: () => {},
  }),
}));
vi.mock("./company-identity-header", () => ({
  CompanyIdentityHeader: () => null,
}));
vi.mock("./company-operating-drivers", () => ({
  CompanyOperatingDriversWorkspace: ({
    observationId,
  }: {
    observationId?: string;
  }) => <div id="observation-proposals">{observationId}</div>,
}));
vi.mock("./financial-statements/asml-metric-workspace", () => ({
  AsmlMetricWorkspace: () => <div>Financial metric workspace</div>,
}));

function visit(search: string, ticker = "ASML") {
  route.search = search;
  route.ticker = ticker;
  return renderToStaticMarkup(<CompanyExplorerWorkspace companyId="company" />);
}

it("keeps the ASML Financials overview compact until the driver review is opened", () => {
  const html = visit("view=financials");
  expect(html).toContain("Financial metric workspace");
  expect(html).toContain("Geography &amp; outlook");
  expect(html).toContain("Driver review");
  expect(html).not.toContain("<summary");
  expect(html).not.toContain('id="company-tab-operating"');
  expect(html).not.toContain('id="observation-proposals"');
});

it("selects ASML Financials and immediately opens a linked legacy proposal", () => {
  const html = visit("view=operating&observation=saved-proposal");
  expect(html).toContain('aria-labelledby="company-tab-financials"');
  expect(html).not.toContain('id="company-tab-operating"');
  expect(html).toContain(
    '<div id="observation-proposals">saved-proposal</div>',
  );
});

it("preserves the operating destination for other companies", () => {
  const html = visit("view=operating&observation=saved-proposal", "OTHER");
  expect(html).toContain('aria-labelledby="company-tab-operating"');
  expect(html).toContain('id="company-tab-operating"');
  expect(html).toContain("saved-proposal");
  expect(html).not.toContain("Financial metric workspace");
});

it("recognizes legacy guidance and proposal anchors alongside explicit views", () => {
  for (const hash of ["#management-guidance", "#observation-proposals"]) {
    expect(companyViewFromLocation("", hash)).toBe("operating");
    expect(companyViewFromLocation("?view=financials", hash)).toBe(
      "financials",
    );
    expect(isOperatingCompanyAnchor(hash)).toBe(true);
  }
  expect(isOperatingCompanyAnchor("#consensus-estimates")).toBe(false);
});
