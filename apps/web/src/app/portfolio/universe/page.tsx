import { VisitorLink } from "@/components/features/portfolio/visitor/owner-links";
import Link from "next/link";
import UniversePage from "@/components/features/company/universe-page";
import { PageHeader } from "@/components/app/page-header";
import { EarningsCalendar } from "@/components/features/research/earnings-calendar";
export default async function UniverseRoute({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const calendar = (await searchParams).view === "calendar";
  return (
    <>
      <PageHeader
        title="Universe"
        badge={<VisitorLink href="/portfolio/visitor?section=universe" />}
        description={
          calendar
            ? "Filings and announced results across all companies."
            : "Compare the companies in your portfolio and watchlist."
        }
      />
      <nav aria-label="Universe views" className="mb-5 flex border-b">
        {["Companies", "Calendar"].map((label, i) => (
          <Link
            key={label}
            href={
              i ? "/portfolio/universe?view=calendar" : "/portfolio/universe"
            }
            aria-current={calendar === Boolean(i) ? "page" : undefined}
            className="border-b-2 border-transparent px-4 py-3 text-sm text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
          >
            {label}
          </Link>
        ))}
      </nav>
      {calendar ? <EarningsCalendar /> : <UniversePage />}
    </>
  );
}
