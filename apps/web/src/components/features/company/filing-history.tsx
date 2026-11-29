"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { isFilingHistory } from "@/lib/filing-history";

export function FilingHistory({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [concept, setConcept] = useState("us-gaap:Revenues");
  const state = useResearch(
    `companies/${companyId}/filing-history`,
    isFilingHistory,
    0,
    open,
  );
  const filings = open ? (state.data ?? []) : [];
  const concepts = [
    ...new Set(filings.flatMap((f) => f.facts.map((r) => r.concept))),
  ].sort();
  const metric = concepts.includes(concept) ? concept : concepts[0];
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <Button
        variant="outline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Close filing history" : "Inspect quarterly filing history"}
      </Button>
      {open &&
        (!state.data ? (
          <PendingOrError {...state} />
        ) : filings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No quarterly filing inspections have been imported for this issuer.
          </p>
        ) : (
          <>
            <label className="block text-sm">
              Reported metric
              <select
                value={metric}
                onChange={(e) => setConcept(e.target.value)}
                className="mt-1 block w-full max-w-full rounded border bg-background p-2"
              >
                {concepts.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {filings.map((f) => (
              <article key={f.accession} className="space-y-3 border-t pt-3">
                <h3 className="font-semibold">Quarter ended {f.period}</h3>
                <a className="text-sm underline" href={f.source}>
                  SEC 10-Q · filed {f.filed}
                </a>
                {f.statements.map((s) => (
                  <div key={s.topic} className="text-sm">
                    <strong>
                      {s.topic === "risk"
                        ? "Management risk"
                        : "Management outlook"}
                    </strong>
                    <p>{s.summary}</p>
                    <details>
                      <summary>Filing excerpt</summary>
                      <q>{s.excerpt}</q>
                    </details>
                  </div>
                ))}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="text-left">{metric}</caption>
                    <thead>
                      <tr>
                        {["Period", "Reported value", "Unit", "Scope"].map(
                          (h) => (
                            <th className="p-1" key={h}>
                              {h}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {f.facts
                        .filter((r) => r.concept === metric)
                        .map((r, i) => (
                          <tr key={i}>
                            <td className="p-1">
                              {r.start ? r.start + " to " : ""}
                              {r.end}
                            </td>
                            <td className="p-1">
                              <a className="underline" href={r.source}>
                                {r.value || r.displayed || "Unavailable"}
                              </a>
                            </td>
                            <td className="p-1">{r.unit}</td>
                            <td className="p-1">
                              {r.dimensions || "Consolidated"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  {!f.facts.some((r) => r.concept === metric) && (
                    <p className="text-sm">No occurrences in this filing.</p>
                  )}
                </div>
              </article>
            ))}
          </>
        ))}
    </section>
  );
}
