import { MarkdownDocument } from "@/components/editor/markdown-document";
import type {
  InvestmentThesisRevision,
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

export function InvestmentCase({
  brief,
  discuss,
}: {
  brief?: InvestmentThesisRevision | null;
  discuss?: (topic: string) => void;
}) {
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
  return (
    <section
      id="model-investment-case"
      tabIndex={-1}
      aria-label="Investment case"
      className="scroll-mt-24 space-y-3 rounded-xl border border-primary/25 bg-card p-3 text-sm leading-6 wrap-anywhere sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Investment case</h3>
        {brief && (
          <span className="text-xs text-muted-foreground">
            Source observed · {dateOnly(brief.observed_at)}
          </span>
        )}
      </div>
      {!brief ? (
        <p className="text-muted-foreground">
          No investment case has been reviewed for this model revision.
        </p>
      ) : (
        <>
          <div className="font-medium text-primary">
            <MarkdownDocument value={brief.thesis_statement ?? ""} />
          </div>
          <MarkdownDocument value={brief.rationale} />
          {brief.uncertainty && (
            <div className="border-l-2 border-warning pl-3">
              <h4 className="text-xs font-semibold text-warning">
                What would break the thesis?
              </h4>
              <MarkdownDocument value={brief.uncertainty} />
            </div>
          )}
          {brief.source_id === "workbook-review" && (
            <p className="text-xs text-muted-foreground">
              Workbook commentary · figures reflect the source at the time of
              writing. See Assumptions for accepted values.
            </p>
          )}
          {sections.length > 1 && (
            <nav
              aria-label="Investment case sections"
              className="flex flex-wrap gap-1"
            >
              {sections.map(({ claim, title }) => (
                <button
                  type="button"
                  className="max-w-full rounded-lg border px-2 py-1.5 text-left text-xs hover:bg-muted"
                  key={claim.id}
                  onClick={() =>
                    document
                      .getElementById("case-" + claim.id)
                      ?.scrollIntoView({ block: "start" })
                  }
                >
                  {title}
                </button>
              ))}
            </nav>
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
      )}
    </section>
  );
}
