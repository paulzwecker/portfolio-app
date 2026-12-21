"use client";

import { useState } from "react";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyMetricActualList,
  isCompanyMetricDefinitionList,
  isModelInputEvidenceList,
} from "@/lib/domain-contracts";
import { dateOnly } from "@/lib/display";
import { companyMixSource } from "./company-business-mix-catalog";
import { evidenceMixPeriods } from "./company-business-mix-data";
import { canonicalBusinessMix } from "./company-business-mix-observations";
import { CompanyMixComparison } from "./company-mix-comparison";
import { evidenceCadence } from "./metric-outlook";

const periods = {
  annual: "Annual",
  "half-year": "Half-year",
  quarterly: "Quarterly",
  other: "Other",
} as const;
const observationLimit = 1000;

export function CompanyBusinessMix({
  companyId,
  listings,
  financialsHref,
}: {
  companyId: string;
  listings: readonly { venue: string; ticker: string }[];
  financialsHref: string;
}) {
  const sources = companyMixSource(listings);
  const [dimension, setDimension] = useState("revenue");
  const [requestedCadence, setRequestedCadence] = useState<string>();
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    sources?.dimensions.some((entry) => entry.measure !== "published") ?? false,
  );
  const definitions = useResearch(
    `company-metric-definitions?company_id=${encodeURIComponent(companyId)}`,
    isCompanyMetricDefinitionList,
  );
  const actuals = useResearch(
    `companies/${encodeURIComponent(companyId)}/metric-observations?limit=${observationLimit}`,
    isCompanyMetricActualList,
  );
  // The endpoint sorts by descending period end. The terminal period can be
  // fragmented at the row limit, so only use periods fully inside the result.
  const cutoff =
    actuals.data?.length === observationLimit
      ? actuals.data.at(-1)?.period_end
      : undefined;
  const completeActuals = actuals.data?.filter(
    (observation) => !cutoff || observation.period_end > cutoff,
  );
  const views = [
    ...(sources?.dimensions ?? []),
    ...canonicalBusinessMix(
      definitions.data ?? [],
      completeActuals ?? [],
      companyId,
    ),
  ]
    .map((definition) => ({
      definition,
      observations:
        definition.measure === "published"
          ? definition.periods
          : evidenceMixPeriods(state.data ?? [], definition),
    }))
    .filter(
      (entry) =>
        !state.data ||
        entry.definition.measure === "published" ||
        entry.observations.length > 0,
    );
  const current =
    views.find(({ definition }) => dimension === definition.id) ?? views[0];
  const cadences = [
    ...new Set(
      current?.observations.map((observation) =>
        evidenceCadence(observation.period),
      ) ?? [],
    ),
  ];
  const latest = current?.observations.at(-1);
  const cadence =
    cadences.find((entry) => entry === requestedCadence) ??
    (latest ? evidenceCadence(latest.period) : undefined);
  const selected = current?.observations.filter(
    (observation) => evidenceCadence(observation.period) === cadence,
  );
  const financialsLink = (metric: string) => {
    const [path, query] = financialsHref.split("?", 2);
    const params = new URLSearchParams(query);
    params.set("metric", metric);
    if (cadence) params.set("metricPeriod", cadence);
    return `${path}?${params}`;
  };

  return (
    <BusinessMixPanel
      controls={
        <>
          {current && (
            <div className="flex min-w-0 max-w-full flex-wrap items-end gap-3">
              <label className="grid min-w-0 max-w-full gap-1 text-xs font-medium text-muted-foreground">
                Breakdown
                <select
                  value={current.definition.id}
                  className="min-h-11 max-w-full rounded-lg border bg-card px-3 text-sm text-foreground"
                  onChange={(event) => {
                    setDimension(event.target.value);
                    setRequestedCadence(undefined);
                  }}
                >
                  {views.map(({ definition }) => (
                    <option key={definition.id} value={definition.id}>
                      {definition.menuLabel ?? definition.title}
                    </option>
                  ))}
                </select>
              </label>
              {cadences.length > 1 && (
                <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                  Periods
                  <select
                    value={cadence}
                    className="min-h-11 rounded-lg border bg-card px-3 text-sm text-foreground"
                    onChange={(event) =>
                      setRequestedCadence(event.target.value)
                    }
                  >
                    {cadences.map((entry) => (
                      <option key={entry} value={entry}>
                        {periods[entry]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </>
      }
    >
      {current &&
      current.definition.measure !== "published" &&
      (state.error || !state.data) ? (
        <div className="rounded-xl border bg-card p-4 sm:p-5">
          <PendingOrError error={state.error} retry={state.retry} />
        </div>
      ) : current && selected?.some((period) => period.slices.length > 0) ? (
        <CompanyMixComparison
          key={`${companyId}:${current.definition.id}:${cadence}`}
          title={current.definition.title}
          basis={current.definition.basis}
          sourceTitle={current.definition.sourceTitle}
          amountUnit={
            current.definition.measure === "share"
              ? undefined
              : current.definition.amountUnit
          }
          totalLabel={current.definition.totalLabel}
          periods={selected}
          categories={current.definition.categories.map(([id, label]) => ({
            id,
            label,
            href:
              current.definition.measure === "published"
                ? undefined
                : financialsLink(id),
          }))}
        />
      ) : !current &&
        (definitions.error ||
          actuals.error ||
          !definitions.data ||
          !actuals.data) ? (
        <div className="rounded-xl border bg-card p-4 sm:p-5">
          <PendingOrError
            error={definitions.error ?? actuals.error}
            retry={definitions.error ? definitions.retry : actuals.retry}
          />
        </div>
      ) : (
        <EmptyState
          title="No comparable reported breakdown"
          description={
            selected?.some((period) => period.issues > 0)
              ? "The latest source is missing a comparable total or reports conflicting figures."
              : undefined
          }
        />
      )}
      {cutoff &&
        (!current || current.definition.id.startsWith("canonical:")) && (
          <p className="text-xs text-muted-foreground">
            Showing the most recent complete periods available in this view.
          </p>
        )}
      {sources?.commentary &&
        current?.definition.id === sources.commentary.dimension && (
          <section
            id={sources.commentary.anchor}
            className="space-y-2 rounded-xl border bg-card p-4 sm:p-5"
            aria-label="Management commentary"
          >
            <h3 className="text-sm font-semibold">Management commentary</h3>
            <ol className="divide-y">
              {sources.commentary.entries.map((event) => (
                <li key={event.as_of} className="space-y-1 py-2 text-sm">
                  <p className="font-medium">
                    {event.as_of.length === 10
                      ? dateOnly(event.as_of)
                      : new Intl.DateTimeFormat([], {
                          year: "numeric",
                          month: "long",
                          timeZone: "UTC",
                        }).format(new Date(event.as_of))}{" "}
                    · {event.target} ·{" "}
                    {event.classification === "INVESTOR_DAY_SCENARIO"
                      ? "Investor Day scenario"
                      : "Qualitative outlook"}
                  </p>
                  <p>{event.summary}</p>
                  <a
                    href={event.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-primary underline underline-offset-4"
                  >
                    {sources.commentary?.publisher} · {event.locator}
                  </a>
                </li>
              ))}
            </ol>
          </section>
        )}
    </BusinessMixPanel>
  );
}
export function BusinessMixPanel({
  controls,
  children,
}: {
  controls?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id="business-mix"
      aria-labelledby="business-mix-title"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2
          id="business-mix-title"
          className="text-xl font-semibold tracking-tight"
        >
          Business mix
        </h2>
        {controls}
      </div>
      {children}
    </section>
  );
}
