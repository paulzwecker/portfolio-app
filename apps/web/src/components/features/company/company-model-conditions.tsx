"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { dateOnly } from "@/lib/display";
import type { InvestmentThesisStream } from "@/lib/domain-contracts";
import {
  assumptionAmount,
  claimStatuses,
  conditionTypes,
  isModelNarrative,
  modelConditionAnchor,
  sourceLink,
  sourceRelationships,
  yearLabel,
} from "@/lib/model-narrative";
import { companyResearchHref } from "./company-navigation";

type Context = {
  companyId: string;
  listingId: string;
  fromPortfolio: boolean;
  backToModels: boolean;
};

function BoundConditions({
  modelId,
  streams,
  companyId,
  listingId,
  fromPortfolio,
  backToModels,
}: Context & {
  modelId: string;
  streams: Map<string, InvestmentThesisStream>;
}) {
  const state = useResearch(
    `financial-models/${encodeURIComponent(modelId)}/narrative`,
    isModelNarrative,
  );
  if (!state.data) return <PendingOrError {...state} />;
  const model = state.data;
  if (model.company_id !== companyId || model.model_id !== modelId)
    return (
      <p className="text-sm text-muted-foreground">
        Model conditions could not be matched to this company.
      </p>
    );

  if (model.listing_id !== listingId)
    return (
      <p className="mt-2 text-sm text-muted-foreground">
        Published conditions for this model belong to a different listing.
      </p>
    );

  const rows = model.conditions.flatMap((row) => {
    const revision = streams.get(row.stream_key)?.current_revision;
    if (
      !revision ||
      revision.id !== row.thesis_revision_id ||
      revision.company_id !== companyId ||
      revision.security_id !== model.security_id
    )
      return [];
    const claim = revision.claims.find(
      (item) => item.claim_key === row.claim_key,
    );
    return claim ? [{ row, revision, claim }] : [];
  });
  const href =
    companyResearchHref(companyId, {
      view: "valuation",
      modelId,
      listingId,
      fromPortfolio,
      backToModels,
    }) + "&desk=narrative";

  return (
    <div className="divide-y">
      {rows.map(({ row, revision, claim }) => {
        const latest = claim.evidence
          .flatMap((item) =>
            item.published_at &&
            !item.external_identifier?.startsWith("model-assumption:") &&
            !item.external_identifier?.startsWith("model-narrative-review:")
              ? [{ item, publishedAt: item.published_at }]
              : [],
          )
          .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];
        const source =
          latest &&
          (sourceLink(latest.item.source_url) ??
            sourceLink(latest.item.source_document_url) ??
            sourceLink(latest.item.reported_fundamental?.source_url));
        const label =
          latest?.item.source_document_title ?? latest?.item.source_name;

        return (
          <article className="space-y-2 py-3" key={row.stream_key}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>
                {conditionTypes[claim.claim_type]} ·{" "}
                {claimStatuses[claim.status]}
              </span>
              <time dateTime={revision.observed_at}>
                Reviewed {dateOnly(revision.observed_at)}
              </time>
              {row.numeric_status === "CHANGED" && (
                <span className="font-medium text-warning">
                  Assumption changed
                </span>
              )}
            </div>
            <h4 className="break-words text-sm font-semibold">
              {claim.statement}
            </h4>
            {claim.uncertainty && (
              <p className="break-words text-sm text-muted-foreground">
                <strong>Revisit if</strong> · {claim.uncertainty}
              </p>
            )}
            <div className="rounded-md bg-muted/40 px-3 py-2 text-sm">
              <p className="break-words font-medium">
                {row.label} · {row.scenario} · {yearLabel(row.forecast_year)}
              </p>
              {row.numeric_status === "UNAVAILABLE" ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Comparable values unavailable
                </p>
              ) : (
                <dl className="mt-1 grid grid-cols-2 gap-3">
                  {[
                    ["When reviewed", row.bound_value],
                    ["Current assumption", row.current_value],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="break-words font-semibold tabular-nums">
                        {value === null
                          ? "Unavailable"
                          : assumptionAmount(value, row.unit)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
            {latest && (
              <p className="break-words text-xs text-muted-foreground">
                Latest evidence ·{" "}
                {sourceRelationships[latest.item.relationship]} ·{" "}
                {source ? (
                  <a
                    href={source}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    {label}
                  </a>
                ) : (
                  label
                )}{" "}
                · {dateOnly(latest.publishedAt)}
              </p>
            )}
            <Link
              href={`${href}#${modelConditionAnchor(revision.id)}`}
              className="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Review model condition{" "}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </article>
        );
      })}
      {rows.length !== streams.size && (
        <p className="py-2 text-sm text-muted-foreground">
          Some model conditions could not be matched to the published thesis.{" "}
          <button
            type="button"
            onClick={state.retry}
            className="font-medium text-primary underline"
          >
            Retry model read
          </button>
        </p>
      )}
    </div>
  );
}

export function CompanyModelConditions({
  streams,
  ...context
}: Context & { streams: InvestmentThesisStream[] }) {
  const models = new Map<string, Map<string, InvestmentThesisStream>>();
  for (const stream of streams) {
    const modelId = stream.stream_key.split(":")[1];
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(modelId)) continue;
    const entries =
      models.get(modelId) ?? new Map<string, InvestmentThesisStream>();
    entries.set(stream.stream_key, stream);
    models.set(modelId, entries);
  }
  if (!models.size) return null;
  return (
    <section
      aria-label="Model-linked conditions"
      className="rounded-xl border bg-card px-3 py-3 sm:px-4"
    >
      <h3 className="text-sm font-semibold">Model-linked conditions</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Conditions tied to accepted assumptions for the selected listing.
      </p>
      {[...models].map(([modelId, entries]) => (
        <BoundConditions
          key={modelId}
          {...context}
          modelId={modelId}
          streams={entries}
        />
      ))}
    </section>
  );
}
