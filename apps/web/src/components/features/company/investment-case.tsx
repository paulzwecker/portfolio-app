"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCompanyThesis, papersForModels } from "@/hooks/use-company-thesis";
import {
  PaperIntroduction,
  PaperReader,
} from "@/components/editor/paper-reader";
import { PaperContext, usePaperData } from "@/components/editor/paper-figures";
import { ThesisDocument } from "./thesis-document";
import { MarkdownDocument } from "@/components/editor/markdown-document";
import type {
  InvestmentThesisRevision,
  InvestmentThesisStream,
  InvestmentThesisEvidence,
} from "@/lib/domain-contracts";
import { dateOnly } from "@/lib/display";
import {
  sourceLink,
  sourceRelationships,
  conditionTypes,
  claimStatuses,
} from "@/lib/model-narrative";

const textLink = "font-medium text-primary underline underline-offset-2";
export function ConditionSources({
  evidence,
  reviewer,
}: {
  evidence: InvestmentThesisEvidence[];
  reviewer: string;
}) {
  const sources = evidence.filter(
    (e) =>
      !e.external_identifier?.startsWith("model-assumption:") &&
      !e.external_identifier?.startsWith("model-narrative-review:"),
  );
  const receipt = evidence.find((e) =>
    e.external_identifier?.startsWith("model-narrative-review:"),
  );
  return (
    <div>
      <p className="text-xs text-muted-foreground">
        {receipt?.note && "Proposed by " + receipt.note + " · "}Reviewed by{" "}
        {reviewer}
      </p>
      <ul className="mt-2 space-y-2">
        {sources.map((e) => {
          const url =
            sourceLink(e.source_url) ??
            sourceLink(e.source_document_url) ??
            sourceLink(e.reported_fundamental?.source_url);
          return (
            <li key={e.id} className="break-words">
              <span className="mr-2 text-xs text-muted-foreground">
                {sourceRelationships[e.relationship]}
              </span>
              {url ? (
                <a
                  href={url}
                  className={textLink}
                  rel="noreferrer"
                  target="_blank"
                >
                  {e.source_name}
                </a>
              ) : (
                e.source_name
              )}
              {e.published_at && (
                <span className="text-xs text-muted-foreground">
                  {" "}
                  · {dateOnly(e.published_at)}
                </span>
              )}
              {e.excerpt && (
                <blockquote className="whitespace-pre-wrap">
                  {e.excerpt}
                </blockquote>
              )}
              {e.note && <p className="text-xs">{e.note}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type CaseProps = {
  company: string;
  name: string;
  listing: string;
  modelId: string;
  revisionId: string;
  security?: string;
  brief?: InvestmentThesisRevision | null;
  streams?: InvestmentThesisStream[];
  discuss?: (topic: string) => void;
  disabled?: boolean;
  compact?: boolean;
  saved: () => void;
  reviewContext?: string;
};

export function InvestmentCase({
  company,
  name,
  listing,
  modelId,
  revisionId,
  security,
  brief: bound,
  streams,
  discuss,
  disabled,
  compact,
  saved,
  reviewContext,
}: CaseProps) {
  const { data } = usePaperData(company, listing);
  const fallback = useCompanyThesis(company, !bound && !streams);
  const [editing, setEditing] = useState<{
    revision?: InvestmentThesisRevision;
  }>();
  const model = data?.models.find(
    (m) => m.id === modelId && m.revision === revisionId,
  );
  const key = `model-brief:${modelId}:${revisionId}`;
  const records =
    streams ??
    (fallback.data?.company_id === company ? fallback.data.streams : undefined);
  // A review is bound to its accepted brief. Never take a different model's paper.
  const { active, streams: papers } = papersForModels(records ?? [], [
    { id: modelId, revision: revisionId },
  ]);
  const candidate = bound ?? active?.current_revision;
  const isModelPaper = candidate?.stream_key.startsWith("model-brief:");
  const prior = isModelPaper && candidate?.stream_key !== key;
  const brief =
    candidate?.status === "PUBLISHED" &&
    candidate.company_id === company &&
    (!isModelPaper || !security || candidate.security_id === security) &&
    candidate.stream_key === (bound ? key : active?.stream_key)
      ? candidate
      : undefined;
  const stale =
    !!data?.models.some((m) => m.id === modelId && m.revision !== revisionId) ||
    (!bound && active?.stream_key === key);
  const canWrite =
    !stale && (brief ? !prior || !!model : !!records && !papers.length);
  const sections =
    brief?.claims.map((claim) => {
      const [first, ...rest] = claim.statement.split("\n");
      const hasTitle =
        rest.length > 0 && first.length <= 140 && !/^[#>*|_-]/.test(first);
      return {
        claim,
        title: hasTitle ? first : conditionTypes[claim.claim_type],
        body: hasTitle ? rest.join("\n") : claim.statement,
      };
    }) ?? [];
  const body = brief && (
    <>
      <PaperIntroduction name={name} revision={brief} />
      {brief.source_id === "workbook-review" && (
        <p className="text-xs text-muted-foreground">
          Workbook commentary · figures reflect the source at the time of
          writing. See Assumptions for accepted values.
        </p>
      )}
      {sections.map(({ claim, title, body }) => (
        <article
          id={"case-" + claim.id}
          key={claim.id}
          className="scroll-mt-20 space-y-2 border-t pt-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h4 className="font-semibold">{title}</h4>
            {discuss && (
              <button
                className="min-h-9 rounded-lg border px-3 text-xs font-medium text-primary hover:bg-muted"
                onClick={() => discuss(title)}
              >
                Discuss ↗
              </button>
            )}
          </div>
          {claim.status !== "ACTIVE" && (
            <p className="text-xs text-warning">
              {claimStatuses[claim.status]}
            </p>
          )}
          <MarkdownDocument value={body} />
          {claim.uncertainty && (
            <div className="text-warning">
              <MarkdownDocument value={claim.uncertainty} />
            </div>
          )}
          <ConditionSources
            evidence={claim.evidence}
            reviewer={brief.author_id}
          />
        </article>
      ))}
    </>
  );
  return (
    <PaperContext.Provider value={data}>
      <section
        id="model-investment-case"
        tabIndex={-1}
        aria-label="Investment case"
        className="scroll-mt-24 min-w-0 space-y-3 rounded-xl border border-primary/25 bg-card p-3 text-sm leading-6 wrap-anywhere sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">Investment case</h3>
            {brief && (
              <span className="text-xs text-muted-foreground">
                {prior
                  ? "Earlier model paper · Review against current assumptions"
                  : bound
                    ? "Model paper"
                    : "Company thesis"}{" "}
                · Revision {brief.revision_number} · Observed{" "}
                {dateOnly(brief.observed_at)}
              </span>
            )}
          </div>
          {canWrite && (
            <Button
              size="sm"
              type="button"
              aria-haspopup="dialog"
              disabled={disabled}
              onClick={() => setEditing({ revision: brief })}
            >
              {brief ? "Edit & discuss" : "Write company thesis"}
            </Button>
          )}
        </div>
        {stale && (
          <p role="status">
            The accepted model or paper changed. Reload before editing.
          </p>
        )}
        {!brief ? (
          <p className="text-muted-foreground">
            No investment case has been reviewed for this model revision.
          </p>
        ) : compact ? (
          body
        ) : (
          <PaperReader>{body}</PaperReader>
        )}
        {editing && (
          <ThesisDocument
            company={company}
            name={name}
            model={model}
            modelRevision={revisionId}
            reviewContext={reviewContext}
            revision={editing.revision}
            close={() => setEditing(undefined)}
            saved={() => {
              setEditing(undefined);
              saved();
            }}
          />
        )}
      </section>
    </PaperContext.Provider>
  );
}
