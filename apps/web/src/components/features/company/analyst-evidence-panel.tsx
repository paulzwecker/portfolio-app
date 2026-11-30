"use client";

import { ExternalLink } from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  return (
    <Card>
      <CardHeader>
        <CardTitle>Analyst estimates &amp; reported actuals</CardTitle>
      </CardHeader>
      <CardContent>
        {!state.data ? (
          <PendingOrError {...state} />
        ) : state.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No published estimates or reported figures have been collected for
            this company’s current models.
          </p>
        ) : (
          <ul className="divide-y border-y">
            {state.data.map((row) => (
              <li
                key={row.id}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
              >
                <div>
                  <p className="break-words text-sm font-semibold first-letter:uppercase">
                    {statusLabel(row.metric)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.fiscal_period} · {dateOnly(row.period_end)}
                  </p>
                </div>
                <p className="col-start-2 row-start-1 max-w-44 break-words text-right text-base font-semibold tabular-nums sm:col-start-3">
                  {quantity(row.value)} {row.unit}
                </p>
                <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                  <p className="flex items-center gap-2 text-xs font-medium">
                    <span
                      aria-hidden
                      className={`size-2 rounded-full ${row.kind === "REPORTED_ACTUAL" ? "bg-[var(--chart-1)]" : row.kind === "MANAGEMENT_GUIDANCE" ? "bg-[var(--chart-3)]" : "bg-[var(--chart-2)]"}`}
                    />
                    {labels[row.kind]}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    As of {dateOnly(row.as_of)}
                  </p>
                </div>
                <details className="col-span-full text-xs">
                  <summary className="w-fit cursor-pointer text-muted-foreground">
                    Source and basis
                  </summary>
                  <div className="mt-2 space-y-1 border-l-2 pl-3 leading-5">
                    <a
                      className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
                      href={row.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {row.publisher}
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                    <p>{row.locator}</p>
                    <p className="text-muted-foreground">{row.basis}</p>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
