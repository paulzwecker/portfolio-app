import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, Eye } from "lucide-react";
import { ThemeSelector } from "@/components/app/theme-selector";
import { Button } from "@/components/ui/button";
import { visitorPortfolio } from "@/lib/visitor-portfolio";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Visitor view · Portfolio Research",
  robots: { index: false, follow: false },
};

export default async function VisitorPage() {
  const view = await visitorPortfolio();
  const holdings = typeof view === "object" ? view.holdings : [];
  const marketDate =
    typeof view === "object" && view.market_date
      ? new Intl.DateTimeFormat("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date(view.market_date))
      : null;
  const maxWeight = holdings[0]?.weight_percent;
  return (
    <div className="mx-auto max-w-4xl px-4 pb-14 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b py-4 sm:py-6">
        <a
          href="/portfolio"
          aria-label="Portfolio home"
          className="flex items-center gap-2 text-lg font-bold tracking-tight"
        >
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <ChartNoAxesCombined className="size-5" aria-hidden="true" />
          </span>
          Portfolio.
        </a>
        <div className="flex items-center gap-2">
          <ThemeSelector />
          <Button asChild size="sm" variant="outline">
            <Link href="/portfolio/overview" prefetch={false}>
              Open workspace <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </header>
      <main>
        <div className="mt-8 mb-6 sm:mt-12">
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <Eye className="size-4" aria-hidden="true" /> Visitor view · Read
            only
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Portfolio holdings
          </h1>
          {holdings.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              {holdings.length}{" "}
              {holdings.length === 1 ? "position" : "positions"}
              {marketDate && <> · Latest market data {marketDate}</>}
            </p>
          )}
        </div>
        {holdings.length === 0 ? (
          <section className="rounded-xl border bg-card p-6">
            <h2 className="font-semibold">
              {view === "unavailable"
                ? "Holdings couldn’t be loaded"
                : "No holdings are currently shared"}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {view === "unavailable"
                ? "Please try again in a moment."
                : "The owner can still open the private workspace."}
            </p>
            {view === "unavailable" && (
              <a
                className="mt-4 inline-block text-sm font-medium text-primary underline"
                href="/portfolio/visitor"
              >
                Try again
              </a>
            )}
          </section>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border bg-card">
              <table className="w-full table-fixed text-sm">
                <caption className="sr-only">
                  Securities by portfolio weight
                </caption>
                <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium sm:px-6">
                      Security
                    </th>
                    <th
                      scope="col"
                      className="w-[36%] px-4 py-3 text-right font-medium sm:w-[42%] sm:px-6"
                    >
                      Weight
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {holdings.map(
                    ({ name, ticker, weight_percent: weight }, index) => (
                      <tr key={ticker + "-" + index}>
                        <th
                          scope="row"
                          className="px-4 py-3 text-left font-medium wrap-anywhere sm:px-6"
                        >
                          {name}
                          <span className="mt-0.5 block text-xs font-normal tracking-wide text-muted-foreground">
                            {ticker}
                          </span>
                        </th>
                        <td className="px-4 py-3 text-right font-medium tabular-nums sm:px-6">
                          <div className="flex items-center justify-end gap-4">
                            {weight !== null &&
                              maxWeight &&
                              Number(maxWeight) > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="hidden h-2 flex-1 overflow-hidden rounded-full bg-muted sm:block"
                                >
                                  <span
                                    className="block h-full rounded-full bg-primary"
                                    style={{
                                      width:
                                        (100 * Number(weight)) /
                                          Number(maxWeight) +
                                        "%",
                                    }}
                                  />
                                </span>
                              )}
                            <span className="min-w-16">
                              {weight === null ? "Unavailable" : weight + "%"}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-4 max-w-xl text-xs leading-5 text-muted-foreground">
              Weights include cash in the portfolio total. Only securities are
              shown. Weights may be unavailable when prices or exchange rates
              are missing.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
