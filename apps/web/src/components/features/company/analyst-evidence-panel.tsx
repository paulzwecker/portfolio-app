"use client";

import { PendingOrError } from "@/components/app/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import {
  isModelInputEvidenceList,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, statusLabel } from "@/lib/display";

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
            No sourced estimates or actuals have been staged for this company’s
            current models.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Source observations for current model revisions
              </caption>
              <thead>
                <tr>
                  {[
                    "Metric & period",
                    "Observation",
                    "Value",
                    "Source & date",
                  ].map((label) => (
                    <th key={label} scope="col" className="p-2">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {state.data.map((row) => (
                  <tr key={row.id} className="border-t align-top">
                    <th scope="row" className="p-2 font-medium">
                      {statusLabel(row.metric)}
                      <small className="block text-muted-foreground">
                        {row.fiscal_period} · {dateOnly(row.period_end)}
                      </small>
                    </th>
                    <td className="p-2">
                      {labels[row.kind]}
                      <small className="block text-muted-foreground">
                        {row.basis}
                      </small>
                    </td>
                    <td className="p-2 tabular-nums">
                      {row.value.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1")}{" "}
                      {row.unit}
                    </td>
                    <td className="p-2">
                      <a
                        href={row.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        {row.publisher}
                      </a>
                      <small className="block">{dateOnly(row.as_of)}</small>
                      <small className="block text-muted-foreground">
                        {row.locator}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
