"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { ActivityHistoryPanel } from "@/components/features/portfolio/activity-capture-history";
import { PortfolioRoute } from "@/components/features/portfolio/portfolio-route";

export default function TransactionsPage() {
  return (
    <PortfolioRoute
      title="Transaction history"
      empty={
        <PageHeader
          title="Transaction history"
          description="Create a portfolio to view its transactions."
        />
      }
    >
      {(portfolio) => (
        <div className="space-y-5">
          <PageHeader
            title="Transaction history"
            eyebrow={portfolio.name}
            actions={
              <Button asChild size="sm">
                <Link href={`/portfolio/activity?portfolio=${portfolio.id}`}>
                  <Plus aria-hidden="true" />
                  Add transaction
                </Link>
              </Button>
            }
          />
          <ActivityHistoryPanel key={portfolio.id} portfolioId={portfolio.id} />
        </div>
      )}
    </PortfolioRoute>
  );
}
