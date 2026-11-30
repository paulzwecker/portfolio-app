"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { dateOnly } from "@/lib/display";
import { isFilingHistory } from "@/lib/filing-history";

import type { components } from "@portfolio/contracts";

function conceptLabel(concept: string) {
  return (concept.split(":").pop() ?? concept)
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2");
}

function ReportMaterial({
  material,
  path,
}: {
  path: string;
  material: components["schemas"]["FilingMaterial"];
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const detail = useResearch(path, isFilingHistory, 0, expanded);
  const blocks =
    detail.data?.[0]?.materials?.find((m) => m.source === material.source)
      ?.sections ?? [];
  const term = query.trim().toLowerCase();
  const sections = expanded
    ? blocks.filter((s) => s.toLowerCase().includes(term))
    : [];
  return (
    <details
      className="rounded-lg border bg-card px-3 text-sm"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary className="cursor-pointer py-3 font-medium">
        {material.label} · published {material.published}
      </summary>
      {expanded && (
        <>
          <a className="text-sm underline" href={material.source}>
            Original report
          </a>
          <label className="block text-sm">
            Find a line item or phrase
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="my-2 block w-full rounded border bg-background p-2"
            />
          </label>
          <div className="max-h-96 overflow-auto">
            {!detail.data ? (
              <PendingOrError {...detail} />
            ) : (
              sections.length === 0 && <p>No matching sections.</p>
            )}
            {sections.map((text, i) => (
              <pre key={i} className="border-t p-2 text-xs whitespace-pre">
                {text}
              </pre>
            ))}
          </div>
        </>
      )}
    </details>
  );
}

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
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <Button
        variant="outline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Close filing history" : "Inspect filing history"}
      </Button>
      {open &&
        (!state.data ? (
          <PendingOrError {...state} />
        ) : filings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No detailed filings are available for this company yet.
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
                  <option key={k} value={k}>
                    {conceptLabel(k)}
                  </option>
                ))}
              </select>
            </label>
            {filings.map((f) => (
              <article key={f.accession} className="space-y-3 border-t pt-3">
                <h3 className="font-semibold">
                  Period ended {dateOnly(f.period)}
                </h3>
                <a className="text-sm underline" href={f.source}>
                  {f.form ?? "Filing"} · published {dateOnly(f.filed)}
                </a>
                {f.statements.map((s) => (
                  <div key={s.topic} className="text-sm">
                    <strong>
                      {s.topic === "risk"
                        ? "Management risk"
                        : "Management commentary"}
                    </strong>
                    <p>{s.summary}</p>
                    <blockquote className="border-l-2 pl-2">
                      <q>{s.excerpt}</q>
                      {s.source && (
                        <a href={s.source} className="ml-2 underline">
                          Source ·{" "}
                          {f.materials?.find((m) => m.source === s.source)
                            ?.published ?? f.filed}
                        </a>
                      )}
                    </blockquote>
                  </div>
                ))}
                {(f.materials ?? []).map((material) => (
                  <ReportMaterial
                    key={material.source}
                    material={material}
                    path={`companies/${companyId}/filing-history?accession=${encodeURIComponent(f.accession)}`}
                  />
                ))}
                <div
                  className="overflow-x-auto rounded-lg border"
                  role="region"
                  aria-label="Reported filing values"
                  tabIndex={0}
                >
                  <table className="w-full text-left text-sm">
                    <caption
                      className="bg-muted/30 px-3 py-2 text-left font-medium"
                      title={metric}
                    >
                      {metric ? conceptLabel(metric) : "Reported values"}
                    </caption>
                    <thead className="border-y bg-muted/50 text-xs text-muted-foreground">
                      <tr>
                        {["Period", "Reported value", "Unit", "Scope"].map(
                          (h) => (
                            <th
                              scope="col"
                              className={`px-3 py-2 ${h === "Reported value" ? "text-right" : ""}`}
                              key={h}
                            >
                              {h}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {f.facts
                        .filter((r) => r.concept === metric)
                        .map((r, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2">
                              {r.start ? r.start + " to " : ""}
                              {r.end}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                              <a className="underline" href={r.source}>
                                {r.value || r.displayed || "Unavailable"}
                              </a>
                            </td>
                            <td className="px-3 py-2">{r.unit}</td>
                            <td className="px-3 py-2">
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
