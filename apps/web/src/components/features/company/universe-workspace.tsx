import { VisitorLink } from "@/components/features/portfolio/visitor/owner-links";
import Link from "next/link";
import UniversePage from "@/components/features/company/universe-page";
import { PageHeader } from "@/components/app/page-header";
import { EarningsCalendar } from "@/components/features/research/earnings-calendar";
import type { VisitorDirectory } from "@/lib/visitor-portfolio";
import { ReadOnlyBadge } from "../portfolio/visitor/owner-links";
export function UniverseWorkspace({
  calendar,
  directory,
}: {
  calendar: boolean;
  directory?: VisitorDirectory;
}) {
  const home = directory
    ? "/portfolio/visitor?section=universe"
    : "/portfolio/universe";
  return (
    <>
      <PageHeader
        title="Universe"
        badge={
          directory ? (
            <ReadOnlyBadge />
          ) : (
            <VisitorLink href="/portfolio/visitor?section=universe" />
          )
        }
        description={
          calendar
            ? directory
              ? "Most recent published filing for each company."
              : "Filings and announced results across all companies."
            : "Compare the companies in your portfolio and watchlist."
        }
      />
      <nav aria-label="Universe views" className="mb-5 flex border-b">
        {["Companies", "Calendar"].map((label, i) => (
          <Link
            key={label}
            href={i ? home + (directory ? "&" : "?") + "view=calendar" : home}
            aria-current={calendar === Boolean(i) ? "page" : undefined}
            className="border-b-2 border-transparent px-4 py-3 text-sm text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
          >
            {label}
          </Link>
        ))}
      </nav>
      {calendar ? (
        <EarningsCalendar directory={directory} />
      ) : (
        <UniversePage directory={directory} />
      )}
    </>
  );
}
