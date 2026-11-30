"use client";

import { ExternalLink } from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isModelInputEvidenceList,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, quantity, statusLabel } from "@/lib/display";

const labels: Record<ModelInputEvidence["kind"], string> = {
  ANALYST_CONSENSUS: "Analyst consensus",
  ANALYST_ESTIMATE: "Individual analyst estimate",
  MANAGEMENT_GUIDANCE: "Management guidance",
  REPORTED_ACTUAL: "Reported actual",
};

export function AnalystEvidencePanel({ companyId }: { companyId: string }) {
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
  );
  if (!state.data) return <PendingOrError {...state} />;
  if (!state.data.length)
    return (
      <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
        No estimates or reported figures are available for this company’s
        current models.
      </p>
    );

  const groups = new Map<string, ModelInputEvidence[]>();
  for (const row of [...state.data].sort(
    (a, b) =>
      b.period_end.localeCompare(a.period_end) ||
      b.as_of.localeCompare(a.as_of),
  )) {
    // A fiscal label can occur on multiple model revisions with different definitions.
    const key = JSON.stringify([
      row.revision_id,
      row.metric,
      row.fiscal_period,
      row.period_end,
    ]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return (
    <div className="space-y-3">
      {[...groups].map(([key, items]) => (
        <section
          key={key}
          className="min-w-0 overflow-hidden rounded-xl border bg-card"
        >
          <header className="flex flex-wrap items-baseline justify-between gap-2 bg-muted/40 px-4 py-3">
            <h3 className="break-words text-base font-semibold first-letter:uppercase">
              {statusLabel(items[0].metric)}
            </h3>
            <span className="text-xs font-medium text-muted-foreground">
              {items[0].fiscal_period} · {dateOnly(items[0].period_end)}
            </span>
          </header>
          <ul className="divide-y">
            {items.map((row) => (
              <li
                key={row.id}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)] gap-x-3 gap-y-1 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{labels[row.kind]}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    As of {dateOnly(row.as_of)}
                  </p>
                </div>
                <p className="max-w-44 break-words text-right text-lg font-semibold tabular-nums">
                  {quantity(row.value)} {row.unit}
                </p>
                <details className="col-span-full text-xs">
                  <summary className="w-fit cursor-pointer py-1 text-muted-foreground">
                    {row.publisher} · Source and basis
                  </summary>
                  <div className="mt-1 space-y-1.5 border-l-2 pl-3 leading-5">
                    <a
                      className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
                      href={row.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open source{" "}
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                    <p>{row.locator}</p>
                    <p>{row.basis}</p>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
