"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/app/page-header";
import { PendingOrError } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import { isPortfolios, type Portfolio } from "@/lib/domain-contracts";

type Props = {
  title: string;
  empty: ReactNode;
  children: (portfolio: Portfolio) => ReactNode;
};
function SelectedPortfolio({ title, empty, children }: Props) {
  const state = useResearch("portfolios", isPortfolios);
  const requested = useSearchParams().getAll("portfolio");
  const path = usePathname();
  if (!state.data)
    return (
      <>
        <PageHeader title={title} />
        <PendingOrError error={state.error} retry={state.retry} />
      </>
    );
  if (state.data.length === 0) return empty;
  const portfolio =
    requested.length === 1
      ? state.data.find((item) => item.id === requested[0])
      : requested.length === 0 && state.data.length === 1
        ? state.data[0]
        : undefined;
  if (portfolio) return children(portfolio);
  return (
    <>
      <PageHeader
        title={title}
        description={
          requested.length
            ? "This portfolio could not be selected. Choose one of your portfolios."
            : "Choose the portfolio you want to open."
        }
      />
      <div className="flex flex-wrap gap-3">
        {state.data.map((item) => (
          <Button asChild key={item.id} variant="outline">
            <Link href={path + "?portfolio=" + encodeURIComponent(item.id)}>
              {item.name}
            </Link>
          </Button>
        ))}
      </div>
    </>
  );
}
export function PortfolioRoute(props: Props) {
  return (
    <Suspense fallback={<PageHeader title={props.title} />}>
      <SelectedPortfolio {...props} />
    </Suspense>
  );
}
