"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useCompanyThesis } from "@/hooks/use-company-thesis";
import { useResearch } from "@/hooks/use-research";
import {
  isAttentionFeed,
  isCompanyExecutionPace,
  isCompanyExpectedReturnHistory,
  isScoreCurrents,
  type CompanyDetail,
  type ListingMarketData,
  type ScoreCurrent,
  type ScoreDimension,
} from "@/lib/domain-contracts";
import { quantity, statusLabel } from "@/lib/display";
import { companyResearchHref } from "./company-navigation";
import { CompanyOverviewAlerts } from "./company-overview-alerts";
import { CompanyOverviewOutlook } from "./company-overview-outlook";
import {
  PositionBrief,
  CompanyPositionContext,
  companyDecisionAlert,
} from "./company-position-context";
import { CompanyPriceComparison } from "./company-price-comparison";
import { companyHref } from "../portfolio/visitor/links";
import { fraction } from "../portfolio/visitor/data";
import { SeriesHistory } from "./company-series";
import type {
  CompanyIdentity,
  CompanyPublication,
} from "./company-publication";
import { formatPercent, formatCurrency } from "@/lib/display";
import type { CompanyView } from "./company-view-tabs";

const scoreLabels: Record<ScoreDimension, string> = {
  DURABILITY_10Y: "10Y durability",
  COMPOUNDER_QUALITY: "Compounder quality",
  EXECUTION: "Business execution",
  RISK: "Structural risk",
};

function scoreDisplay(score: ScoreCurrent | undefined) {
  if (!score?.assessment) return "Not assessed";
  if (score.assessment.status !== "ASSESSED")
    return statusLabel(score.assessment.status);
  return `${quantity(score.assessment.score)} / ${quantity(score.definition.maximum_score)}`;
}

export function CompanyOverview({
  shared,
  detail,
  market,
  listingId,
  fromPortfolio,
  backToModels,
  modelId,
}: {
  detail: CompanyDetail | CompanyIdentity;
  shared?: CompanyPublication;
  market?: ListingMarketData;
  listingId: string;
  fromPortfolio: boolean;
  backToModels?: boolean;
  modelId?: string | null;
}) {
  const useNativeHistory =
    market?.history.length === 0 &&
    (Boolean(market.native_history?.length) ||
      (market.latest?.split_adjusted_close == null &&
        market.latest?.native_close != null));
  const history = useNativeHistory ? market?.native_history : market?.history;
  const prices = history?.length
    ? history
    : market?.latest?.price_kind === "DAILY_CLOSE" &&
        (market.latest.data_quality === "PASS" ||
          market.latest.data_quality === "PASS_VERIFIED_FALLBACK")
      ? [market.latest]
      : [];
  const companyId = detail.company.id;
  const researchHref = (view: CompanyView) =>
    shared
      ? companyHref(shared.issuer, shared.listing, view)
      : companyResearchHref(companyId, {
          view,
          listingId,
          fromPortfolio,
          backToModels,
          modelId,
        });
  const scores = useResearch(
    `companies/${encodeURIComponent(companyId)}/scores/current`,
    isScoreCurrents,
  );
  const thesis = useCompanyThesis(companyId);
  const expectedState = useResearch(
    `companies/${encodeURIComponent(companyId)}/expected-return-history`,
    isCompanyExpectedReturnHistory,
  );
  const execution = useResearch(
    `companies/${encodeURIComponent(companyId)}/execution-pace`,
    isCompanyExecutionPace,
  );
  const attention = useResearch(
    `attention?company_id=${encodeURIComponent(companyId)}&status=REVIEW&lookback_days=30&limit=5`,
    isAttentionFeed,
  );
  const revision = thesis.data?.streams.find(
    (stream) => stream.current_revision.status === "PUBLISHED",
  )?.current_revision;
  const model =
    shared?.data.models.length === 1 ? shared.data.models[0] : undefined;
  const hasScores =
    !!shared?.data.scores.length ||
    scores.data?.some((score) => score.assessment !== null);
  const thesisHref = researchHref("thesis");

  return (
    <section
      id="overview"
      aria-labelledby="company-overview-title"
      className="min-w-0 space-y-4 scroll-mt-5 sm:space-y-5"
    >
      <div
        className={`grid min-w-0 items-start gap-4 ${market || shared?.listing ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]" : ""}`}
      >
        <section className="min-w-0 space-y-2.5">
          <h2
            id="company-overview-title"
            className="scroll-mt-20 text-xl font-semibold tracking-tight"
          >
            Decision brief
          </h2>
          {shared ? (
            <PositionBrief
              listing={shared.listing}
              brief={{
                title: model
                  ? "Accepted valuation"
                  : shared.data.models.length
                    ? "Multiple models"
                    : "Investment case",
                reason: model
                  ? formatCurrency(
                      model.fair_value,
                      model.currency,
                      2,
                      "Unavailable",
                    ) +
                    " per share · " +
                    model.method
                  : shared.data.models.length
                    ? "Choose a valuation method."
                    : shared.issuer.name,
                href: researchHref(
                  shared.data.models.length ? "valuation" : "thesis",
                ),
                action: shared.data.models.length
                  ? "Explore valuation"
                  : "Thesis & risks",
              }}
              result={{
                value: model?.irr ? formatPercent(model.irr, 2) : "Unavailable",
                note: model?.return_basis ?? undefined,
              }}
              actual={fraction(shared.allocation?.weight ?? null)}
              target={fraction(shared.allocation?.target ?? null)}
              gap={fraction(shared.allocation?.gap ?? null)}
              held={!!shared.allocation}
            />
          ) : (
            "positions" in detail && (
              <CompanyPositionContext
                detail={detail}
                listingId={listingId}
                modelId={modelId}
                latestPriceObservationId={market?.latest?.id}
                history={expectedState.data}
                historyError={expectedState.error}
                execution={execution.data}
                attention={attention.data}
                attentionError={attention.error}
                researchHref={researchHref("research")}
                financialsHref={researchHref("financials")}
                valuationHref={researchHref("valuation")}
              />
            )
          )}
        </section>
        {(market || shared?.listing) && (
          <Card className="min-w-0">
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
              <h2 className="text-base font-semibold leading-snug tracking-tight">
                Price &amp; fair value
              </h2>
              <OverviewLink
                href={researchHref("history")}
                label="Full history"
              />
            </CardHeader>
            <CardContent>
              {shared ? (
                <SeriesHistory publication={shared} compact />
              ) : (
                market && (
                  <CompanyPriceComparison
                    key={market.listing.id}
                    compactOverview
                    allowRange
                    valuationState={expectedState}
                    market={market}
                    observations={prices}
                    native={useNativeHistory}
                    label={`Closing price overview for ${market.listing.ticker}`}
                  />
                )
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {!shared && (
        <CompanyOverviewOutlook
          companyId={companyId}
          listingId={listingId}
          reportingCurrency={detail.company.reporting_currency}
          modelId={modelId}
          financialsHref={researchHref("financials")}
        />
      )}

      {(revision?.thesis_statement || hasScores || scores.error) && (
        <Card className="min-w-0">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-3">
            <h2 className="text-base font-semibold leading-snug tracking-tight">
              {revision?.thesis_statement
                ? "Investment case"
                : "Business assessment"}
            </h2>
            <OverviewLink
              href={
                !shared && hasScores && !revision?.thesis_statement
                  ? `${thesisHref}#investment-quality`
                  : thesisHref
              }
              label={
                shared || revision?.thesis_statement
                  ? "Thesis & risks"
                  : "Inspect assessments"
              }
            />
          </CardHeader>
          <CardContent className="space-y-3">
            {revision?.thesis_statement && (
              <p className="max-w-3xl break-words text-sm leading-6">
                {revision.thesis_statement}
              </p>
            )}
            {hasScores && (
              <dl
                className="grid grid-cols-2 gap-2 lg:grid-cols-4"
                aria-label="Business assessment"
              >
                {(Object.keys(scoreLabels) as ScoreDimension[]).map(
                  (dimension) => (
                    <div
                      key={dimension}
                      className="min-w-0 rounded-lg bg-muted/40 px-2.5 py-2 sm:px-3"
                    >
                      <dt className="text-xs text-muted-foreground">
                        {scoreLabels[dimension]}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums">
                        {shared
                          ? publishedScore(shared, dimension)
                          : scoreDisplay(
                              scores.data?.find(
                                (score) =>
                                  score.definition.dimension === dimension,
                              ),
                            )}
                        {dimension === "RISK" && (
                          <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                            Higher means more risk
                          </span>
                        )}
                      </dd>
                    </div>
                  ),
                )}
              </dl>
            )}
            {scores.error && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <p role="status">Business assessment unavailable.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={scores.retry}
                >
                  Retry
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {!shared && (
        <CompanyOverviewAlerts
          companyId={companyId}
          featuredEventId={companyDecisionAlert(attention.data, companyId)?.id}
        />
      )}
    </section>
  );
}

function OverviewLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {label}
      <ArrowRight aria-hidden="true" className="size-3.5" />
    </Link>
  );
}

function publishedScore(
  { data }: CompanyPublication,
  dimension: ScoreDimension,
) {
  const score = data.scores.find((s) => s.name === dimension);
  return score
    ? quantity(score.score) + " / " + quantity(score.maximum)
    : "Not assessed";
}
