import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type {
  CompanyDetail,
  CompanyExpectedReturnHistory,
  CurrentNativeModelCalculation,
} from "@/lib/domain-contracts";
import { CompanyPositionContext } from "./company-position-context";

function detail(target: string | null, gap: string | null, quantity = "2") {
  return {
    company: { id: "issuer", lifecycle: "WATCHLIST" },
    portfolio: { id: "portfolio-a", name: "Personal portfolio" },
    portfolio_context: {
      current_weight: "0.10",
      allocation_gap: gap,
      allocation_status: "VALUED",
    },
    positions: [{ quantity }],
    target_weight: target,
    target_revision_id: target === null ? null : "accepted",
    holding_snapshot: {
      completeness: "COMPLETE",
      effective_at: "2026-11-27T00:00:00Z",
    },
    listings: [{ id: "us-listing", ticker: "ABC", currency: "USD" }],
  } as CompanyDetail;
}
function calculation(
  currency = "USD",
  perspective = "EQUITY",
  listing = "us-listing",
) {
  return {
    model_name: "Accepted owner model",
    market_price: {
      listing_id: listing,
      status: "AVAILABLE",
      quote: "100",
      listing_currency: currency,
      quote_currency: currency,
      effective_at: "2026-11-27T00:00:00Z",
    },
    outputs: {
      price_status: "FRESH",
      model_currency: currency,
      expected_cash_flow_irr: "0.18",
      hurdle: "0.15",
      expected_excess: "0.03",
      return_methodology: {
        perspective,
        code:
          perspective === "EQUITY"
            ? "OWNER_CASH_FLOW_EQUITY_IRR"
            : "ENTERPRISE",
      },
    },
  } as CurrentNativeModelCalculation;
}
function render(
  context: CompanyDetail,
  models: CurrentNativeModelCalculation[] = [],
) {
  const history = {
    company_id: "issuer",
    current_calculations: models,
  } as CompanyExpectedReturnHistory;
  return renderToStaticMarkup(
    <CompanyPositionContext
      detail={context}
      listingId="us-listing"
      history={history}
      researchHref="/research"
      valuationHref="/valuation"
    />,
  );
}
describe("company position context", () => {
  it("uses an actual holding and explicit accepted target, independent of lifecycle", () => {
    expect(render(detail("0.15", "0.05"))).toContain("Review adding");
    expect(render(detail("0.08", "-0.02"))).toContain("Review trimming");
    const exit = render(detail("0", "-0.10"));
    expect(exit).toContain("Review exiting");
    expect(exit).toContain("/portfolio/portfolio-a/decisions?company=issuer");
    expect(render(detail(null, null))).not.toContain("Review exiting");
    expect(render(detail("0", "0", "0"))).not.toContain("Review exiting");
    const partial = detail("0.08", "-0.02");
    partial.holding_snapshot!.completeness = "PARTIAL";
    expect(render(partial)).toContain("Holdings need confirmation");
    expect(render(partial)).not.toContain("Review trimming");
  });
  it("requires exact listing, a fresh comparable price and a single model before positioning a return", () => {
    const context = detail("0.15", "0.05");
    expect(render(context, [calculation()])).toContain(
      "3 pp above the 15% model hurdle",
    );
    expect(render(context, [calculation("EUR")])).toContain(
      "Return unavailable",
    );
    expect(
      render(context, [calculation("USD", "EQUITY", "other-listing")]),
    ).not.toContain("18%");
    expect(render(context, [calculation(), calculation()])).toContain(
      "Multiple valuations",
    );
    const stale = calculation();
    stale.outputs.price_status = "STALE";
    expect(render(context, [stale])).not.toContain("18%");
    const enterprise = render(context, [calculation("USD", "ENTERPRISE")]);
    expect(enterprise).toContain("18% enterprise IRR");
    expect(enterprise).not.toContain("model hurdle");
  });
});
