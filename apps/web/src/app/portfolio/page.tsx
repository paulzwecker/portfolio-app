"use client";

import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/app/page-header";
import { PortfolioWorkspace } from "@/components/features/portfolio/portfolio-workspace";
import { PortfolioRoute } from "@/components/features/portfolio/portfolio-route";

export default function PortfolioPage() {
  return (
    <PortfolioRoute
      title="Portfolio"
      empty={
        <>
          <PageHeader
            title="Portfolio"
            description="Your holdings, performance and allocation."
          />
          <Card>
            <CardContent className="py-10">
              <h2 className="text-lg font-medium">No portfolio yet</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Your positions and balances will appear here when a portfolio is
                available.
              </p>
            </CardContent>
          </Card>
        </>
      }
    >
      {(portfolio) => (
        <PortfolioWorkspace key={portfolio.id} portfolio={portfolio} />
      )}
    </PortfolioRoute>
  );
}
