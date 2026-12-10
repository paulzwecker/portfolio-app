import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import type {
  AttentionEvent,
  AttentionFeed,
  CompanyDetail,
  CompanyExecutionPace,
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
      id: "snapshot",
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
    model_id: "model",
    model_name: "Accepted owner model",
    revision_id: "revision",
    market_price: {
      listing_id: listing,
      status: "AVAILABLE",
      quote: "100",
      listing_currency: currency,
      quote_currency: currency,
      observation_id: "quote",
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
  options: Partial<ComponentProps<typeof CompanyPositionContext>> = {},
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
      attention={{
        as_of: "2026-11-27T00:00:00Z",
        lookback_days: 30,
        events: [],
        total: 0,
      }}
      researchHref="/research"
      valuationHref="/valuation"
      {...options}
    />,
  );
}
describe("company position context", () => {
  it("shows the canonical gap separately from the execution status", () => {
    expect(render(detail("0.15", "0.05"))).toContain("5 pp below target");
    expect(render(detail("0.08", "-0.02"))).toContain("2 pp above target");
    const exit = render(detail("0", "-0.10"), [calculation()]);
    expect(exit).toContain("10 pp above target");
    expect(exit).toContain("Portfolio decision pending");
    expect(exit).toContain("/portfolio/portfolio-a/decisions?company=issuer");
    expect(render(detail(null, null))).toContain("Set an allocation target");
    expect(render(detail("0", "0", "0"), [calculation()])).toContain(
      "On the watchlist",
    );
    const partial = detail("0.08", "-0.02");
    partial.holding_snapshot!.completeness = "PARTIAL";
    expect(render(partial)).toContain("Holdings need confirmation");
    expect(render(partial)).not.toContain("above target");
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

  it("uses an execution pace only when the exact snapshot, target, listing, revision and price still match", () => {
    const execution = {
      current: {
        run: { portfolio_id: "portfolio-a" },
        decision: {
          company_id: "issuer",
          holding_snapshot_id: "snapshot",
          target_revision_id: "accepted",
          model_revision_id: "revision",
          price_observation_id: "quote",
          decision_status: "AVAILABLE",
          pace: "WAIT_LIMIT",
          reason: "The quote is above the model’s required entry price.",
          input_snapshot: {
            valuation_listing_id: "us-listing",
            holdings_freshness: "FRESH",
            price_freshness: "FRESH",
          },
        },
      },
    } as CompanyExecutionPace;
    const context = detail("0.15", "0.05");
    const options = { execution, latestPriceObservationId: "quote" };
    expect(render(context, [calculation()], options)).toContain(
      "Watch entry price",
    );
    execution.current!.decision.price_observation_id = "older-quote";
    expect(render(context, [calculation()], options)).toContain(
      "Execution needs review",
    );
  });

  it("leads with the highest-priority review for this issuer and links to its evidence", () => {
    const event = {
      company_id: "issuer",
      status: "REVIEW",
      event_type: "NEW_FILING",
      severity: "MEDIUM",
      title: "New operating update",
      effective_at: "2026-11-27T00:00:00Z",
      href: "/company/issuer?view=research#source-documents",
    } as AttentionEvent;
    const attention = {
      as_of: "2026-11-27T00:00:00Z",
      lookback_days: 30,
      total: 3,
      events: [
        {
          ...event,
          company_id: "another-issuer",
          severity: "HIGH",
          title: "Other company",
        },
        { ...event, severity: "LOW", title: "Lower priority" },
        event,
      ],
    } satisfies AttentionFeed;
    const html = render(detail("0.15", "0.05"), [calculation()], { attention });
    expect(html).toContain("Review new evidence");
    expect(html).toContain("New operating update");
    expect(html).toContain(event.href);
    expect(html).not.toContain("Other company");
    expect(html).not.toContain("Lower priority");
    expect(html).not.toContain("Execution needs review");
  });
});
