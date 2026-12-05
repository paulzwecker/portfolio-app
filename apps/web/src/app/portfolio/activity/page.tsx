"use client";

import { PageHeader } from "@/components/app/page-header";
import { ActivityCaptureWorkspace } from "@/components/features/portfolio/activity-capture-workspace";
import { PortfolioRoute } from "@/components/features/portfolio/portfolio-route";

export default function ActivityPage() {
  return (
    <PortfolioRoute
      title="Add transaction"
      empty={
        <PageHeader
          title="Add transaction"
          description="Create a portfolio before recording broker activity."
        />
      }
    >
      {(portfolio) => (
        <ActivityCaptureWorkspace
          key={portfolio.id}
          portfolioId={portfolio.id}
          portfolioName={portfolio.name}
          baseCurrency={portfolio.base_currency}
        />
      )}
    </PortfolioRoute>
  );
}
