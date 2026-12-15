import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  isFinancialModelEvidenceRead,
  type FinancialModelRevisionSummary,
} from "@/lib/domain-contracts";
import { dateOnly, statusLabel } from "@/lib/display";
import { sourceLink, sourceRelationships } from "@/lib/model-narrative";
import { CompanyDisclosure } from "./company-disclosure";

export function ModelRevisionReasoning({
  revision,
  listing,
  openMarketExpectations,
  openReviews,
  openWhatIf,
  children,
}: {
  revision: FinancialModelRevisionSummary;
  listing: string;
  openMarketExpectations?: () => void;
  openReviews: () => void;
  openWhatIf?: () => void;
  children?: ReactNode;
}) {
  const rationale =
    typeof revision.rationale === "string" ? revision.rationale.trim() : "";
  const source =
    sourceLink(revision.proposal_source_reference) ??
    sourceLink(revision.source);
  const evidence = Array.isArray(revision.supporting_evidence)
    ? revision.supporting_evidence.filter(isFinancialModelEvidenceRead)
    : [];
  return (
    <section
      aria-labelledby="model-reasoning-title"
      className="min-w-0 space-y-4 rounded-xl border border-primary/20 bg-card p-4 sm:p-5"
    >
      <header className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          Accepted revision {revision.revision_number} · {listing} ·{" "}
          {dateOnly(revision.effective_at)}
        </p>
        <h3 id="model-reasoning-title" className="text-xl font-semibold">
          Model reasoning
        </h3>
        <p className="max-w-3xl whitespace-pre-line break-words text-sm leading-6">
          {rationale || "This revision has no recorded rationale."}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button
            asChild
            size="sm"
            className="min-h-11 min-w-0 whitespace-normal leading-snug"
          >
            <a href="#model-investment-case">Investment case</a>
          </Button>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="min-h-11 min-w-0 whitespace-normal leading-snug"
          >
            <a href="#model-review-conditions">Review conditions</a>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="min-h-11 min-w-0 whitespace-normal leading-snug"
            onClick={openReviews}
          >
            Financial evidence
          </Button>
          {openMarketExpectations && (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 min-w-0 whitespace-normal leading-snug"
              onClick={openMarketExpectations}
            >
              Market expectations
            </Button>
          )}
          {openWhatIf && (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 min-w-0 whitespace-normal leading-snug"
              onClick={openWhatIf}
            >
              Sensitivity
            </Button>
          )}
        </div>
      </header>
      {children}
      {(source || evidence.length > 0) && (
        <CompanyDisclosure title="Sources recorded with this revision">
          {source && (
            <a
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              href={source}
              target="_blank"
              rel="noreferrer"
            >
              Open revision source
            </a>
          )}
          {evidence.length > 0 && (
            <ul className="divide-y">
              {evidence.map((item) => {
                const link = sourceLink(item.source_reference);
                const title = item.summary || statusLabel(item.evidence_type);
                return (
                  <li
                    key={item.evidence_type + item.reference_id}
                    className="space-y-1 break-words py-2 text-sm"
                  >
                    <p className="text-xs text-muted-foreground">
                      {sourceRelationships[item.relationship]}
                      {item.observed_at && ` · ${dateOnly(item.observed_at)}`}
                    </p>
                    {link ? (
                      <a
                        className="font-medium text-primary underline-offset-4 hover:underline"
                        href={link}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {title}
                      </a>
                    ) : (
                      <p className="font-medium">{title}</p>
                    )}
                    {item.note && <p>{item.note}</p>}
                    {item.resolution_status === "UNRESOLVED" && (
                      <p className="text-xs text-warning">
                        {item.resolution_issue || "Source verification pending"}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CompanyDisclosure>
      )}
    </section>
  );
}
