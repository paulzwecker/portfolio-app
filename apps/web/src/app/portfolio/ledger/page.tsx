"use client";

import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { PortfolioLedgerWorkspace } from "@/components/features/portfolio/portfolio-ledger-workspace";
import { PortfolioRoute } from "@/components/features/portfolio/portfolio-route";

export default function PortfolioLedgerPage() {
  return (
    <PortfolioRoute
      title="Transaction ledger review"
      empty={
        <div className="space-y-4">
          <PageHeader
            title="Transaction ledger review"
            description="A canonical portfolio and complete observed snapshot are required."
          />
          <Link href="/portfolio/overview" className="text-sm underline">
            Open portfolio
          </Link>
        </div>
      }
    >
      {(portfolio) => (
        <PortfolioLedgerWorkspace
          key={portfolio.id}
          portfolioId={portfolio.id}
          portfolioName={portfolio.name}
        />
      )}
    </PortfolioRoute>
  );
}
