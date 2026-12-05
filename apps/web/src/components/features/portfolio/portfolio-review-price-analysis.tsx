"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import { isHoldingDecisions } from "@/lib/portfolio-decisions";
import { companyResearchHref } from "../company/company-navigation";
import { MarketExpectations } from "../investor-agents/market-expectations";

export function HoldingPriceAnalysis({
  portfolioId,
  companyId,
  listingId,
}: {
  portfolioId: string;
  companyId: string;
  listingId: string;
}) {
  const [selected, setSelected] = useState("");
  const decisions = useResearch(
    `portfolios/${encodeURIComponent(portfolioId)}/decisions`,
    isHoldingDecisions,
  );
  const models = (
    decisions.data?.find((row) => row.company_id === companyId)?.models ?? []
  ).filter(
    (model) =>
      model.listing_id === listingId &&
      (model.model_type === "UFCF_DCF_10Y_FADE" ||
        model.model_type === "OWNER_CASH_FLOW_10Y"),
  );
  const model =
    models.length === 1 ? models[0] : models.find(({ id }) => id === selected);

  return (
    <div className="space-y-2">
      {!decisions.data && (
        <div
          className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground"
          role="status"
        >
          {decisions.error
            ? "Accepted models could not be loaded."
            : "Checking supported models…"}
          {decisions.error && (
            <Button size="sm" variant="outline" onClick={decisions.retry}>
              Retry models
            </Button>
          )}
        </div>
      )}
      {decisions.data && !models.length && (
        <p className="border-t pt-3 text-xs text-muted-foreground">
          Price analysis needs a supported accepted model for this listing.
        </p>
      )}
      {models.length > 1 && (
        <label className="grid max-w-md gap-1 border-t pt-3 text-xs font-medium">
          Model for price analysis
          <select
            className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm"
            value={model?.id ?? ""}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">Select a model</option>
            {models.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {model && (
        <MarketExpectations
          key={`${model.id}:${model.revision_id}`}
          modelId={model.id}
          revisionId={model.revision_id}
          companyId={companyId}
          listingId={listingId}
          detailsHref={
            companyResearchHref(companyId, {
              view: "valuation",
              listingId,
              modelId: model.id,
              fromPortfolio: true,
            }) + "&desk=market-expectations"
          }
        />
      )}
    </div>
  );
}
