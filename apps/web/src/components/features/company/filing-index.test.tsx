import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { FilingIndex } from "./filing-index";

const useResearch = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-research", () => ({ useResearch }));

it("shows an issuer's direct results and paged filing index without inspected facts", () => {
  const accession = "0001628280-26-065813";
  const folder =
    "https://www.sec.gov/Archives/edgar/data/937966/000162828026065813/";
  const filing = {
    accession,
    form: "6-K",
    filed: "2026-10-14",
    period_end: "2026-09-27",
    review_required: false,
    source_url: folder + accession + "-index.html",
  };
  const result = {
    ...filing,
    source_url: folder + "pressreleasefinancialresul.htm",
  };
  useResearch.mockReturnValue({
    data: {
      filings: [filing],
      latest_results: [result],
      next_cursor: "2026-10-14|" + accession,
    },
  });
  const html = renderToStaticMarkup(<FilingIndex companyId="issuer-id" />);
  expect(html).toContain(result.source_url);
  expect(html).toContain(filing.source_url);
  expect(html).toContain("Earnings disclosures");
  expect(html).toContain("Older filings");
  expect(useResearch.mock.calls[0]?.[0]).toBe(
    "companies/issuer-id/filing-documents",
  );
});
