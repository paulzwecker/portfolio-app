"use client";

import { useState } from "react";
import { PendingOrError } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import { dateOnly } from "@/lib/display";
import { isFilingPage } from "@/lib/filing-history";

export function FilingIndex({ companyId }: { companyId: string }) {
  const [history, setHistory] = useState<string[]>([]);
  const cursor = history.at(-1);
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/filing-documents${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    isFilingPage,
  );
  const data = state.data;
  if (!data) return <PendingOrError {...state} />;
  return (
    <section
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
      aria-label="SEC filings"
    >
      {data.latest_results.length > 0 && (
        <div>
          <h3 className="font-semibold">Earnings disclosures</h3>
          <ul className="flex flex-wrap gap-2 pt-2">
            {data.latest_results.map((r) => (
              <li key={r.accession}>
                <a
                  className="inline-block rounded-md border px-3 py-2 text-sm underline"
                  href={r.source_url}
                >
                  {r.period_end
                    ? `Period ended ${dateOnly(r.period_end)}`
                    : `Filed ${dateOnly(r.filed)}`}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="font-semibold">SEC filing index</h3>
      {data.filings.length > 0 ? (
        <ul className="divide-y">
          {data.filings.map((filing) => (
            <li
              key={filing.accession}
              className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm"
            >
              <a className="font-medium underline" href={filing.source_url}>
                {filing.form} · {dateOnly(filing.filed)}
              </a>
              <span className="text-muted-foreground">
                {filing.review_required
                  ? "Metadata under review"
                  : filing.period_end
                    ? `Period ended ${dateOnly(filing.period_end)}`
                    : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No SEC filing links are available for this issuer.
        </p>
      )}
      {(cursor || data.next_cursor) && (
        <div className="flex items-center justify-between gap-3">
          <Button
            size="sm"
            variant="outline"
            disabled={!cursor}
            onClick={() => setHistory((previous) => previous.slice(0, -1))}
          >
            Newer filings
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!data.next_cursor}
            onClick={() => {
              if (data.next_cursor) setHistory([...history, data.next_cursor]);
            }}
          >
            Older filings
          </Button>
        </div>
      )}
    </section>
  );
}
