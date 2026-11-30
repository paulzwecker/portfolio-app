"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyResearch,
  isModelInputEvidenceList,
  isModelRevisionProposalList,
  type CompanyResearch,
  type ModelInputEvidence,
  type ModelRevisionProposalRead,
  type ResearchRevision,
} from "@/lib/domain-contracts";
import { dateOnly, formatPercent } from "@/lib/display";
import { companyResearchHref } from "./company-navigation";
import { evidenceLabels } from "./financial-statements/metric-outlook";
import { EvidenceMetricHistory } from "./analyst-evidence-panel";

export type EvidenceModel = {
  native: boolean;
  method: string | null;
  modelId: string | null;
  revisionId: string | null;
  listingId: string | null;
  name: string;
  revisionNumber: number | null;
};
type Assessment = NonNullable<ResearchRevision["earnings_review"]>;
const dcf = "UFCF_DCF_10Y_FADE";
const reviewedMethods = [
  dcf,
  "OWNER_CASH_FLOW_10Y",
  "RESIDUAL_INCOME_10Y_FADE",
];
const conclusionLabels: Record<Assessment["conclusion"], string> = {
  RETAIN: "Keep the assumption",
  CHANGE: "Review a change",
  INSUFFICIENT_EVIDENCE: "Wait for evidence",
};
const driverLabels: Record<Assessment["driver"], string> = {
  revenue_growth: "Revenue growth",
  ebit_margin: "EBIT margin",
  capex_to_revenue: "Capital spending / revenue",
};
const linkClass =
  "font-medium text-primary underline decoration-primary/40 underline-offset-4";

function hasIdentity(model: EvidenceModel) {
  return Boolean(
    model.native && model.listingId && model.modelId && model.revisionId,
  );
}

export function selectedAssessments(
  companyId: string,
  model: EvidenceModel,
  research?: CompanyResearch,
) {
  if (
    !hasIdentity(model) ||
    model.method !== dcf ||
    research?.company_id !== companyId
  )
    return [];
  // Published assessments identify the model via its immutable accepted revision.
  return research.streams
    .flatMap(({ current_revision: packet }) => {
      const review = packet.earnings_review;
      if (
        packet.company_id !== companyId ||
        packet.status !== "PUBLISHED" ||
        !review ||
        review.listing_id !== model.listingId ||
        review.base_revision_id !== model.revisionId
      )
        return [];
      const source = packet.evidence.find(
        (item) =>
          item.source_url === packet.source_reference && item.excerpt?.trim(),
      );
      return source ? [{ packet, review, source }] : [];
    })
    .sort(
      (a, b) =>
        b.review.period_end.localeCompare(a.review.period_end) ||
        Date.parse(b.packet.observed_at) - Date.parse(a.packet.observed_at) ||
        a.packet.id.localeCompare(b.packet.id),
    );
}

export function selectedReviewProposals(
  companyId: string,
  model: EvidenceModel,
  rows: ModelRevisionProposalRead[] = [],
) {
  if (!hasIdentity(model)) return [];
  return rows.filter(
    ({ proposal }) =>
      proposal.company_id === companyId &&
      proposal.model_id === model.modelId &&
      proposal.base_revision_id === model.revisionId &&
      proposal.valuation_listing_id === model.listingId &&
      proposal.method.methodology === model.method,
  );
}

function EvidenceLink({
  companyId,
  model,
  proposal,
  metric,
  children,
  className,
}: {
  companyId: string;
  model: EvidenceModel;
  proposal?: string;
  metric?: string;
  children: ReactNode;
  className: string;
}) {
  const query = useSearchParams();
  const destination = companyResearchHref(companyId, {
    view: proposal ? "valuation" : "financials",
    listingId: model.listingId,
    modelId: model.modelId,
    fromPortfolio: query?.get("from") === "portfolio",
    backToModels: query?.get("back") === "models",
  });
  const path = proposal
    ? `&proposal=${encodeURIComponent(proposal)}#model-proposals-title`
    : (metric && model.revisionId
        ? `&metric=${encodeURIComponent(metric)}&evidenceRevision=${encodeURIComponent(model.revisionId)}`
        : "") + "#consensus-estimates";
  return (
    <Link href={destination + path} className={className}>
      {children}
    </Link>
  );
}

function citesAssessment(
  row: ModelRevisionProposalRead,
  packet: ResearchRevision,
) {
  return (
    row.proposal.source_reference === packet.source_reference &&
    row.proposal.supporting_evidence.some(
      (evidence) =>
        evidence.evidence_type === "RESEARCH_REVISION" &&
        evidence.reference_id === packet.id,
    )
  );
}

function EarningsReview({
  item,
  proposals,
  companyId,
  model,
  proposalsLoaded,
}: {
  item: ReturnType<typeof selectedAssessments>[number];
  proposals: ModelRevisionProposalRead[];
  companyId: string;
  model: EvidenceModel;
  proposalsLoaded: boolean;
}) {
  const { packet, review, source } = item;
  const matches = proposals.filter((row) => citesAssessment(row, packet));
  const open = matches.filter(
    (p) => p.status === "PENDING" || p.status === "READY",
  );
  const linked = open.length === 1 ? open[0] : undefined;
  const method = linked?.proposal.method;
  const proposed =
    method?.methodology === dcf && review.conclusion === "CHANGE"
      ? method.inputs.scenarios
          .find((s) => s.scenario === "BASE")
          ?.years.find((y) => y.forecast_year === 1)?.[review.driver]
      : undefined;
  return (
    <article className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {review.period} · Period ended {dateOnly(review.period_end)}
      </p>
      <h4 className="font-semibold">{conclusionLabels[review.conclusion]}</h4>
      <p className="text-sm">{packet.rationale}</p>
      {packet.uncertainty && (
        <p className="text-sm text-muted-foreground">{packet.uncertainty}</p>
      )}
      <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">
            Accepted base year 1 · {driverLabels[review.driver]}
          </dt>
          <dd className="font-semibold tabular-nums">
            {formatPercent(review.accepted_base_year_one, 4)}
          </dd>
        </div>
        {proposed != null && (
          <div>
            <dt className="text-xs text-muted-foreground">
              Proposed · {driverLabels[review.driver]}
            </dt>
            <dd className="font-semibold tabular-nums">
              {formatPercent(proposed, 4)}
            </dd>
          </div>
        )}
      </dl>
      <p className="text-xs text-muted-foreground">
        {review.comparable_period}
      </p>
      {review.conclusion === "CHANGE" &&
        proposalsLoaded &&
        proposed == null && (
          <p className="text-sm">
            {open.length > 1
              ? "Multiple proposals cite this assessment. Review their competing values."
              : "No open replacement value was returned for this assessment and revision."}
          </p>
        )}
      <p className="text-xs text-muted-foreground">
        <a
          className={linkClass}
          href={source.source_url!}
          target="_blank"
          rel="noreferrer"
        >
          {source.source_name}
        </a>
        {" · "}
        {source.published_at
          ? `Published ${dateOnly(source.published_at)}`
          : `Observed ${dateOnly(packet.observed_at)}`}
      </p>
      <details className="rounded-lg border px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium">
          Issuer evidence
        </summary>
        <blockquote className="my-2 border-l-2 pl-3">
          {source.excerpt}
        </blockquote>
      </details>
      {matches.map((p) => (
        <p key={p.id} className="text-sm">
          <EvidenceLink
            className={linkClass}
            companyId={companyId}
            model={model}
            proposal={p.id}
          >
            Review proposal
          </EvidenceLink>
          <span className="ml-2 text-xs text-muted-foreground">
            {p.status.toLowerCase()} · Submitted {dateOnly(p.submitted_at)}
          </span>
        </p>
      ))}
    </article>
  );
}

function InputEvidenceLinks({
  companyId,
  model,
  rows,
}: {
  companyId: string;
  model: EvidenceModel;
  rows: ModelInputEvidence[];
}) {
  const matching = rows.filter(
    (row) => hasIdentity(model) && row.revision_id === model.revisionId,
  );
  const grouped = new Map<string, ModelInputEvidence[]>();
  for (const row of matching) {
    const existing = grouped.get(row.metric);
    if (existing) existing.push(row);
    else grouped.set(row.metric, [row]);
  }
  return (
    <div className="space-y-2 border-t pt-3">
      <h4 className="text-sm font-semibold">
        Estimates &amp; reported results
      </h4>
      {grouped.size ? (
        <ul className="divide-y">
          {[...grouped].map(([metric, observations]) => {
            const recent = observations.reduce((a, b) =>
              a.as_of > b.as_of ? a : b,
            );
            return (
              <li key={metric} className="py-2">
                <details>
                  <summary className="cursor-pointer text-sm font-medium">
                    Compare {metric.replaceAll("_", " ")}
                  </summary>
                  <div className="mt-3 space-y-3">
                    <EvidenceMetricHistory rows={observations} />
                    <EvidenceLink
                      companyId={companyId}
                      model={model}
                      metric={metric}
                      className={`${linkClass} text-sm`}
                    >
                      Open financial comparison
                    </EvidenceLink>
                  </div>
                </details>
                <p className="mt-1 text-xs text-muted-foreground">
                  {[
                    ...new Set(observations.map((r) => evidenceLabels[r.kind])),
                  ].join(" · ")}
                </p>
                <p className="text-xs text-muted-foreground">
                  Latest source · {recent.publisher} · {dateOnly(recent.as_of)}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {hasIdentity(model)
              ? "No analyst estimate, guidance or reported observation is linked to this accepted revision."
              : "Company-level figures can be explored separately from this model."}
          </p>
          <EvidenceLink
            companyId={companyId}
            model={model}
            className={`${linkClass} text-sm`}
          >
            Explore company estimates &amp; actuals
          </EvidenceLink>
        </>
      )}
    </div>
  );
}

export function SelectedModelEvidence({
  companyId,
  model,
}: {
  companyId: string;
  model: EvidenceModel;
}) {
  const exact = hasIdentity(model);
  const canReview = exact && model.method === dcf;
  const canPropose = exact && reviewedMethods.includes(model.method ?? "");
  const research = useResearch(
    `companies/${encodeURIComponent(companyId)}/research`,
    isCompanyResearch,
    0,
    canReview,
  );
  const proposals = useResearch(
    `model-revision-proposals?company_id=${encodeURIComponent(companyId)}&limit=100`,
    isModelRevisionProposalList,
    0,
    canPropose,
  );
  const evidence = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    exact,
  );
  const reviews = selectedAssessments(companyId, model, research.data);
  const candidates = selectedReviewProposals(companyId, model, proposals.data);
  const first = reviews[0];
  const unlinked = candidates.filter(
    (p) =>
      (p.status === "READY" || p.status === "PENDING") &&
      !reviews.some(({ packet }) => citesAssessment(p, packet)),
  );
  return (
    <section
      aria-label="Evidence & assumption review"
      className="space-y-4 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5"
    >
      <header>
        <h3 className="font-semibold">Evidence &amp; assumption review</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {model.name}
          {model.revisionNumber != null &&
            ` · Accepted revision ${model.revisionNumber}`}
        </p>
      </header>
      {canReview && !research.data ? (
        <PendingOrError {...research} />
      ) : first ? (
        <>
          <EarningsReview
            proposalsLoaded={Boolean(proposals.data)}
            item={first}
            proposals={candidates}
            companyId={companyId}
            model={model}
          />
          {reviews.length > 1 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Other published assessments ({reviews.length - 1})
              </summary>
              <div className="mt-3 space-y-4">
                {reviews.slice(1).map((item) => (
                  <EarningsReview
                    proposalsLoaded={Boolean(proposals.data)}
                    key={item.packet.id}
                    item={item}
                    proposals={candidates}
                    companyId={companyId}
                    model={model}
                  />
                ))}
              </div>
            </details>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {!exact
            ? "An earnings assessment needs an accepted model revision and valuation listing. This model has no verified link to both."
            : !canReview
              ? "Published earnings assessments cover year-one enterprise DCF assumptions. This method has no comparable keep or change assessment."
              : "No published earnings assessment cites this listing and accepted revision. A keep or change conclusion is unavailable."}
        </p>
      )}
      {unlinked.map((p) => (
        <article key={p.id} className="space-y-1 border-t pt-3 text-sm">
          <h4 className="font-semibold">Proposed model revision</h4>
          <p>{p.proposal.rationale}</p>
          <p className="text-xs text-muted-foreground">
            Authored {dateOnly(p.proposal.authored_at)} · {p.producer_id} ·{" "}
            {p.status.toLowerCase()}
          </p>
          <div className="flex flex-wrap gap-4">
            <EvidenceLink
              className={linkClass}
              companyId={companyId}
              model={model}
              proposal={p.id}
            >
              Review proposed assumptions
            </EvidenceLink>
            <a
              className={linkClass}
              href={p.proposal.source_reference}
              target="_blank"
              rel="noreferrer"
            >
              Proposal source
            </a>
          </div>
        </article>
      ))}
      {canPropose && proposals.error && <PendingOrError {...proposals} />}
      {exact && !evidence.data ? (
        <PendingOrError {...evidence} />
      ) : (
        <InputEvidenceLinks
          companyId={companyId}
          model={model}
          rows={evidence.data ?? []}
        />
      )}
    </section>
  );
}
