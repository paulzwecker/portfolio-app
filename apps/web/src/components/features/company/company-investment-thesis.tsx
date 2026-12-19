"use client";

import { PaperContext, usePaperData } from "@/components/editor/paper-figures";
import { headings, type PaperModel } from "@/components/editor/paper";
import Link from "next/link";
import { ThesisDocument } from "./thesis-document";
import {
  MarkdownDocument,
  MarkdownInline,
} from "@/components/editor/markdown-document";
import { DocumentChanges } from "@/components/editor/document-changes";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowRight, ChevronRight, FileQuestion, History } from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { PageSection } from "@/components/app/page-section";
import { SourceReference } from "@/components/app/source-reference";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCompanyThesis } from "@/hooks/use-company-thesis";
import { useResearch } from "@/hooks/use-research";
import { CompanyModelConditions } from "./company-model-conditions";
import {
  isResearchQueue,
  type InvestmentThesisClaim,
  type InvestmentThesisEvidence,
  type InvestmentThesisRevision,
  type InvestmentThesisStream,
  type ResearchQueueTask,
} from "@/lib/domain-contracts";
import {
  dateOnly,
  dateTime,
  formatCurrency,
  quantity,
  statusLabel,
} from "@/lib/display";

const claimTypeLabels: Record<string, string> = {
  COMPETITIVE_ADVANTAGE: "Competitive advantage",
  DURABILITY: "Durability",
  GROWTH_DRIVER: "Growth driver",
  PRINCIPAL_RISK: "Principal risk",
  THESIS_BREAKER: "Thesis breaker",
  CATALYST: "Catalyst",
  IMPORTANT_DEVELOPMENT: "Important development",
  UNRESOLVED_QUESTION: "Unresolved question",
};

const claimGroupLabels: Record<string, string> = {
  COMPETITIVE_ADVANTAGE: "Advantage & durability",
  DURABILITY: "Advantage & durability",
  GROWTH_DRIVER: "Growth & reinvestment",
  PRINCIPAL_RISK: "Risks & thesis breakers",
  THESIS_BREAKER: "Risks & thesis breakers",
  CATALYST: "Catalysts",
  IMPORTANT_DEVELOPMENT: "Developments",
  UNRESOLVED_QUESTION: "Open questions",
};

export function reportedFactPeriodLabel(
  fiscalYear: number | null,
  fiscalPeriod: string | null,
) {
  if (fiscalYear === null)
    return fiscalPeriod?.replaceAll("_", " ") ?? "Period unavailable";
  if (!fiscalPeriod || fiscalPeriod === "FY") return `FY${fiscalYear}`;
  return `FY${fiscalYear} · ${fiscalPeriod}`;
}

export function thesisClaimTypeLabel(claimType: string) {
  return claimTypeLabels[claimType] ?? statusLabel(claimType);
}

export function thesisClaimGroupLabel(claimType: string) {
  return claimGroupLabels[claimType] ?? "Other claims";
}

export function thesisEvidenceCounts(claim: InvestmentThesisClaim) {
  return {
    supporting: claim.evidence.filter(
      (item) => item.relationship === "SUPPORTS",
    ).length,
    contradicting: claim.evidence.filter(
      (item) => item.relationship === "CONTRADICTS",
    ).length,
    context: claim.evidence.filter((item) => item.relationship === "CONTEXT")
      .length,
  };
}

type RevisionDelta = {
  added: InvestmentThesisClaim[];
  removed: InvestmentThesisClaim[];
  changed: InvestmentThesisClaim[];
  evidenceChanged: InvestmentThesisClaim[];
  unchanged: number;
};

function evidenceSignature(claim: InvestmentThesisClaim) {
  return claim.evidence
    .map((evidence) =>
      [
        evidence.id,
        evidence.relationship,
        evidence.source_document_id,
        evidence.reported_fundamental_observation_id,
        evidence.external_identifier,
        evidence.source_url,
        evidence.published_at,
        evidence.excerpt,
        evidence.note,
      ]
        .map((value) => value ?? "")
        .join("|"),
    )
    .sort()
    .join("\n");
}

export function compareThesisRevisions(
  current: InvestmentThesisRevision,
  prior: InvestmentThesisRevision,
): RevisionDelta {
  const currentByKey = new Map(
    current.claims.map((claim) => [claim.claim_key, claim]),
  );
  const priorByKey = new Map(
    prior.claims.map((claim) => [claim.claim_key, claim]),
  );
  const added = current.claims.filter(
    (claim) => !priorByKey.has(claim.claim_key),
  );
  const removed = prior.claims.filter(
    (claim) => !currentByKey.has(claim.claim_key),
  );
  const changed: InvestmentThesisClaim[] = [];
  const evidenceChanged: InvestmentThesisClaim[] = [];
  let unchanged = 0;

  current.claims.forEach((claim) => {
    const previous = priorByKey.get(claim.claim_key);
    if (!previous || added.some((item) => item.claim_key === claim.claim_key))
      return;
    const same =
      previous.statement === claim.statement &&
      previous.status === claim.status &&
      previous.confidence === claim.confidence &&
      previous.uncertainty === claim.uncertainty;
    const sameEvidence =
      evidenceSignature(previous) === evidenceSignature(claim);
    if (!same) changed.push(claim);
    if (!sameEvidence) evidenceChanged.push(claim);
    if (same && sameEvidence) unchanged += 1;
  });
  return { added, removed, changed, evidenceChanged, unchanged };
}

function claimSummary(claim: InvestmentThesisClaim) {
  const counts = thesisEvidenceCounts(claim);
  const evidence = [
    counts.supporting ? `${counts.supporting} supporting` : null,
    counts.contradicting ? `${counts.contradicting} contradicting` : null,
    counts.context ? `${counts.context} contextual` : null,
  ].filter(Boolean);
  return evidence.length > 0 ? evidence.join(" · ") : "No linked evidence";
}

function ThesisEvidenceItem({
  evidence,
  onInspect,
  inspectRef,
}: {
  evidence: InvestmentThesisEvidence;
  onInspect: (evidence: InvestmentThesisEvidence) => void;
  inspectRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <li className="rounded-md border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusIndicator status={evidence.relationship} />
        <span className="font-medium">{evidence.source_name}</span>
        {evidence.published_at && (
          <time
            dateTime={evidence.published_at}
            className="text-xs text-muted-foreground"
          >
            Published {dateOnly(evidence.published_at)}
          </time>
        )}
      </div>
      {evidence.excerpt && (
        <blockquote className="mt-2 border-l-2 pl-3 text-xs leading-5 text-muted-foreground">
          {evidence.excerpt}
        </blockquote>
      )}
      {evidence.note && (
        <p className="mt-2 text-xs leading-5">{evidence.note}</p>
      )}
      {evidence.reported_fundamental && (
        <p className="mt-2 text-xs tabular-nums">
          Linked reported fact ·{" "}
          {evidence.reported_fundamental.metric.replaceAll("_", " ")} ·{" "}
          {evidence.reported_fundamental.unit === "currency"
            ? formatCurrency(
                evidence.reported_fundamental.value,
                evidence.reported_fundamental.currency,
                2,
              )
            : `${quantity(evidence.reported_fundamental.value)} ${evidence.reported_fundamental.currency ?? evidence.reported_fundamental.unit}`}{" "}
          ·{" "}
          {reportedFactPeriodLabel(
            evidence.reported_fundamental.fiscal_year,
            evidence.reported_fundamental.fiscal_period,
          )}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <SourceReference
          className="max-w-full"
          label={evidence.source_document_title ?? evidence.source_name}
          href={evidence.source_document_url ?? evidence.source_url}
          reference={
            evidence.external_identifier ?? evidence.source_document_type
          }
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          ref={inspectRef}
          onClick={() => onInspect(evidence)}
        >
          Inspect evidence
        </Button>
      </div>
    </li>
  );
}

function EvidenceDetails({ evidence }: { evidence: InvestmentThesisEvidence }) {
  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusIndicator status={evidence.relationship} />
        {evidence.source_document_type && (
          <StatusIndicator
            status={evidence.source_document_type}
            label={statusLabel(evidence.source_document_type)}
          />
        )}
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Published</dt>
          <dd className="mt-1">
            {evidence.published_at
              ? dateOnly(evidence.published_at)
              : "Date unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">External identifier</dt>
          <dd className="mt-1 break-all">
            {evidence.external_identifier ?? "Not recorded"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Source document</dt>
          <dd className="mt-1 break-all">
            {evidence.source_document_id ?? "Not linked"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Reported fact</dt>
          <dd className="mt-1 break-all">
            {evidence.reported_fundamental_observation_id ?? "Not linked"}
          </dd>
        </div>
      </dl>
      {evidence.reported_fundamental && (
        <div className="rounded-md border bg-muted/20 p-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Linked reported fact
          </h3>
          <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Period</dt>
              <dd className="mt-1">
                {reportedFactPeriodLabel(
                  evidence.reported_fundamental.fiscal_year,
                  evidence.reported_fundamental.fiscal_period,
                )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Value</dt>
              <dd className="mt-1 tabular-nums">
                {evidence.reported_fundamental.unit === "currency"
                  ? formatCurrency(
                      evidence.reported_fundamental.value,
                      evidence.reported_fundamental.currency,
                      2,
                    )
                  : `${quantity(evidence.reported_fundamental.value)} ${evidence.reported_fundamental.unit}`}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Observed</dt>
              <dd className="mt-1">
                {dateTime(evidence.reported_fundamental.observed_at)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Recorded</dt>
              <dd className="mt-1">
                {dateTime(evidence.reported_fundamental.recorded_at)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Provider</dt>
              <dd className="mt-1">
                {evidence.reported_fundamental.provider_id}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Data quality</dt>
              <dd className="mt-1">
                {statusLabel(evidence.reported_fundamental.data_quality)}
              </dd>
            </div>
          </dl>
        </div>
      )}
      {evidence.excerpt && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Excerpt
          </h3>
          <blockquote className="mt-2 border-l-2 pl-3 leading-6">
            {evidence.excerpt}
          </blockquote>
        </div>
      )}
      {evidence.note && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Research note
          </h3>
          <p className="mt-2 leading-6">{evidence.note}</p>
        </div>
      )}
      <SourceReference
        label={evidence.source_document_title ?? evidence.source_name}
        href={evidence.source_document_url ?? evidence.source_url}
        reference={
          evidence.external_identifier ?? evidence.source_document_type
        }
      />
    </div>
  );
}

function ClaimExplorer({ claims }: { claims: InvestmentThesisClaim[] }) {
  const [selected, setSelected] = useState<InvestmentThesisClaim | null>(null);
  const [evidence, setEvidence] = useState<InvestmentThesisEvidence | null>(
    null,
  );
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const inspectButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (evidence) backButton.current?.focus();
    else if (returnTo) inspectButton.current?.focus();
  }, [evidence, returnTo]);
  if (!claims.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No structured claims in this revision.
      </p>
    );
  }
  const risks = "Risks & thesis breakers";
  const groups = new Map<string, InvestmentThesisClaim[]>([[risks, []]]);
  for (const claim of claims) {
    const group = thesisClaimGroupLabel(claim.claim_type);
    const entries = groups.get(group) ?? [];
    entries.push(claim);
    groups.set(group, entries);
  }
  function close() {
    setReturnTo(null);
    setEvidence(null);
    setSelected(null);
  }
  return (
    <section aria-label="Thesis claims" className="space-y-3">
      {[...groups]
        .filter(([, rows]) => rows.length)
        .map(([group, rows]) => (
          <div key={group} className="border-t pt-4">
            <h3 className="border-b px-3 py-2 text-sm font-semibold sm:px-4">
              {group}
            </h3>
            <ul className="divide-y">
              {rows.map((claim) => {
                const published = claim.evidence.reduce<string | null>(
                  (latest, item) =>
                    item.published_at && (!latest || item.published_at > latest)
                      ? item.published_at
                      : latest,
                  null,
                );
                return (
                  <li key={claim.id} className="space-y-2 py-4">
                    <h4 className="font-semibold">
                      {thesisClaimTypeLabel(claim.claim_type)}
                    </h4>
                    <MarkdownDocument value={claim.statement} />
                    {claim.uncertainty && (
                      <div className="border-l-2 border-warning/40 pl-3">
                        <strong className="text-sm">Uncertainty</strong>
                        <MarkdownDocument value={claim.uncertainty} />
                      </div>
                    )}
                    <button
                      aria-label={"Inspect evidence · " + claim.statement}
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setSelected(claim)}
                      className="flex min-h-12 w-full items-center gap-3 px-3 py-3 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4"
                    >
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          Inspect evidence
                          <StatusIndicator status={claim.status} />
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {claimSummary(claim)}
                          {published && (
                            <>
                              {" "}
                              · Latest source{" "}
                              <time dateTime={published}>
                                {dateOnly(published)}
                              </time>
                            </>
                          )}
                        </span>
                      </span>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      <DetailDrawer
        open={selected !== null}
        onOpenChange={(open) => !open && close()}
        title={evidence ? `${evidence.source_name} evidence` : "Thesis claim"}
      >
        {evidence ? (
          <div className="space-y-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              ref={backButton}
              onClick={() => {
                setReturnTo(evidence.id);
                setEvidence(null);
              }}
            >
              Back to claim
            </Button>
            <EvidenceDetails evidence={evidence} />
          </div>
        ) : (
          selected && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <StatusIndicator status={selected.status} />
                <StatusIndicator
                  status={selected.confidence}
                  label={`${statusLabel(selected.confidence)} confidence`}
                />
              </div>
              {selected.statement.includes("\n") ? (
                <MarkdownDocument value={selected.statement} />
              ) : (
                <h3 className="font-semibold">
                  <MarkdownInline value={selected.statement} />
                </h3>
              )}
              {selected.uncertainty && (
                <div className="text-sm text-muted-foreground">
                  <strong>Uncertainty</strong>
                  <MarkdownDocument value={selected.uncertainty} />
                </div>
              )}
              {selected.evidence.length ? (
                <ul className="space-y-2" aria-label="Linked evidence">
                  {selected.evidence.map((item) => (
                    <ThesisEvidenceItem
                      key={item.id}
                      evidence={item}
                      onInspect={setEvidence}
                      inspectRef={
                        returnTo === item.id ? inspectButton : undefined
                      }
                    />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No linked evidence for this claim.
                </p>
              )}
            </div>
          )
        )}
      </DetailDrawer>
    </section>
  );
}

function RevisionHistory({ stream }: { stream: InvestmentThesisStream }) {
  const [comparison, setComparison] = useState<string>();
  const prior = stream.history.filter(
    (revision) => revision.id !== stream.current_revision.id,
  );
  if (!prior.length)
    return <p className="text-sm text-muted-foreground">No prior revisions.</p>;
  return (
    <div className="space-y-3">
      {prior.map((revision) => {
        const delta = compareThesisRevisions(stream.current_revision, revision);
        return (
          <Card key={revision.id} className="shadow-none">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm">
                  Revision {revision.revision_number} ·{" "}
                  {dateTime(revision.recorded_at)}
                </CardTitle>
                <div className="flex flex-wrap gap-2">
                  <StatusIndicator status={revision.status} />
                  <StatusIndicator status={revision.confidence} />
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {revision.thesis_statement && (
                <MarkdownDocument value={revision.thesis_statement} />
              )}
              <button
                type="button"
                className="text-primary underline"
                aria-expanded={comparison === revision.id}
                onClick={() =>
                  setComparison((id) =>
                    id === revision.id ? undefined : revision.id,
                  )
                }
              >
                Compare text with current revision
              </button>
              {comparison === revision.id && (
                <div>
                  {(
                    ["thesis_statement", "rationale", "uncertainty"] as const
                  ).map(
                    (k) =>
                      revision[k] !== stream.current_revision[k] && (
                        <div key={k} className="py-2">
                          <strong>
                            {
                              {
                                thesis_statement: "Thesis",
                                rationale: "Rationale",
                                uncertainty: "Thesis breakers",
                              }[k]
                            }
                          </strong>
                          <DocumentChanges
                            before={revision[k] ?? ""}
                            after={stream.current_revision[k] ?? ""}
                          />
                        </div>
                      ),
                  )}
                  {revision.claims.map((c) => {
                    const current = stream.current_revision.claims.find(
                      (a) => a.claim_key === c.claim_key,
                    );
                    return (
                      current &&
                      (c.statement !== current.statement ||
                        c.uncertainty !== current.uncertainty) && (
                        <div key={c.id} className="py-2">
                          <strong>{thesisClaimTypeLabel(c.claim_type)}</strong>
                          <DocumentChanges
                            before={[c.statement, c.uncertainty].join("\n")}
                            after={[
                              current.statement,
                              current.uncertainty,
                            ].join("\n")}
                          />
                        </div>
                      )
                    );
                  })}
                </div>
              )}
              <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                <span>{delta.added.length} added</span>
                <span>{delta.changed.length} changed</span>
                <span>{delta.evidenceChanged.length} evidence updated</span>
                <span>
                  {delta.removed.length} removed · {delta.unchanged} unchanged
                </span>
              </div>
              {(delta.added.length > 0 ||
                delta.changed.length > 0 ||
                delta.evidenceChanged.length > 0 ||
                delta.removed.length > 0) && (
                <ul className="space-y-1 border-t pt-3 text-xs">
                  {delta.added.map((claim) => (
                    <li key={`added-${claim.id}`}>
                      <StatusIndicator
                        status="AVAILABLE"
                        label="Added"
                        className="mr-2"
                      />
                      <MarkdownInline value={claim.statement} />
                    </li>
                  ))}
                  {delta.changed.map((claim) => (
                    <li key={`changed-${claim.id}`}>
                      <StatusIndicator
                        status="REVIEW"
                        label="Changed"
                        className="mr-2"
                      />
                      <MarkdownInline value={claim.statement} />
                    </li>
                  ))}
                  {delta.evidenceChanged.map((claim) => (
                    <li key={`evidence-${claim.id}`}>
                      <StatusIndicator
                        status="INFO"
                        label="Evidence updated"
                        className="mr-2"
                      />
                      <MarkdownInline value={claim.statement} />
                    </li>
                  ))}
                  {delta.removed.map((claim) => (
                    <li key={`removed-${claim.id}`}>
                      <StatusIndicator
                        status="INVALID"
                        label="Removed"
                        className="mr-2"
                      />
                      <MarkdownInline value={claim.statement} />
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>
                  {revision.author_id} · {revision.source_id}
                </span>
                <span>Observed {dateTime(revision.observed_at)}</span>
              </div>
              <SourceReference
                label={revision.source_id}
                href={
                  revision.source_reference.startsWith("http")
                    ? revision.source_reference
                    : null
                }
                reference={revision.source_reference}
              />
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function ResearchFollowUp({
  companyId,
  companyName,
}: {
  companyId: string;
  companyName: string;
}) {
  const queue = useResearch("research-queue", isResearchQueue);
  if (!queue.data) {
    if (!queue.error) return null;
    return (
      <p className="text-sm text-muted-foreground">
        Research queue unavailable.{" "}
        <button
          type="button"
          onClick={queue.retry}
          className="font-medium text-primary underline"
        >
          Retry
        </button>
      </p>
    );
  }
  const tasks: ResearchQueueTask[] = queue.data.tasks.filter(
    (task) => task.company.id === companyId && task.status === "OPEN",
  );
  return (
    <section
      id="thesis-research-next"
      aria-label="Research next"
      className="rounded-xl border bg-card p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Research next</h3>
        <Link
          href={`/research-queue?search=${encodeURIComponent(companyName)}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          Open research queue{" "}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      {tasks.length ? (
        <ul className="mt-2 divide-y text-sm">
          {tasks.map((task) => (
            <li key={task.task_id} className="break-words py-2">
              <p className="font-medium">{task.title}</p>
              <p className="mt-1 leading-5 text-muted-foreground">
                {task.reason}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {statusLabel(task.owner_workflow)}
                {task.source_published_at &&
                  ` · Source published ${dateOnly(task.source_published_at)}`}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">
          No open research items for this company.
        </p>
      )}
    </section>
  );
}

function PaperReader({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<
    { target: HTMLElement; text: string; depth: number }[]
  >([]);
  const [active, select] = useState(0);
  useEffect(() => {
    const root = ref.current!;
    const rows = Array.from(
      root.querySelectorAll<HTMLElement>(
        "summary[data-chapter],h1,h2,h3,h4,h5,h6",
      ),
    ).map((target) => ({
      target,
      text: target.textContent ?? "",
      depth: Number(target.dataset.chapter ?? target.tagName.slice(1)),
    }));
    setItems(rows);
    let frame = 0;
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const index = rows.findLastIndex(
          ({ target }) =>
            target.getClientRects().length &&
            target.getBoundingClientRect().top <=
              Math.max(180, window.innerHeight * 0.26),
        );
        select(Math.max(index, 0));
      });
    }
    update();
    window.addEventListener("scroll", update, true);
    root.addEventListener("toggle", update, true);
    return () => {
      window.removeEventListener("scroll", update, true);
      root.removeEventListener("toggle", update, true);
      cancelAnimationFrame(frame);
    };
  }, [children]);
  function jump(target: HTMLElement) {
    let node = target.closest("details");
    while (node) {
      node.open = true;
      node = node.parentElement?.closest("details") ?? null;
    }
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }
  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(11rem,1fr)_minmax(0,74ch)_minmax(0,0.5fr)]">
      <nav
        aria-label="Paper contents"
        className="min-w-0 text-sm lg:sticky lg:top-32 lg:max-h-[calc(100dvh-10rem)] lg:overflow-auto"
      >
        <strong className="mb-2 block text-xs uppercase tracking-widest text-muted-foreground">
          Contents
        </strong>
        <div className="flex gap-1 overflow-x-auto lg:block">
          {items.map(({ text, target, depth }, i) => (
            <button
              type="button"
              key={i}
              aria-current={active === i ? "location" : undefined}
              className="block shrink-0 rounded-md py-2 pr-2 text-left text-muted-foreground hover:bg-muted aria-current:bg-primary/10 aria-current:text-primary lg:w-full lg:[overflow-wrap:anywhere]"
              style={{ paddingLeft: 10 + Math.max(depth - 2, 0) * 12 }}
              onClick={() => jump(target)}
            >
              {text}
            </button>
          ))}
        </div>
      </nav>
      <div
        ref={ref}
        className="min-w-0 [&_:is(summary,h1,h2,h3,h4,h5,h6)]:scroll-mt-40"
      >
        {children}
      </div>
    </div>
  );
}
function PaperContents({ value }: { value: string }) {
  const rows = headings(value);
  function section(start: number, end: number, level: number) {
    const children = rows.filter(
      (h) => h.start >= start && h.start < end && h.level > level,
    );
    const depth = Math.min(...children.map((h) => h.level));
    const nodes = children.filter((h) => h.level === depth);
    return (
      <>
        <MarkdownDocument value={value.slice(start, nodes[0]?.start ?? end)} />
        {nodes.map((h, i) => (
          <details key={h.start} open className="mt-5">
            <summary
              data-chapter={h.level}
              className="mb-3 cursor-pointer text-lg font-semibold"
            >
              {h.name}
            </summary>
            {section(h.end, nodes[i + 1]?.start ?? end, h.level)}
          </details>
        ))}
      </>
    );
  }
  return (
    <div className="mx-auto max-w-[74ch] py-5 text-base">
      {section(0, value.length, 1)}
    </div>
  );
}
function Archive({
  company,
  listing,
  revision,
}: {
  company: string;
  listing: string;
  revision: InvestmentThesisRevision;
}) {
  const { data } = usePaperData(company, listing, revision.id);
  return (
    <PaperContext.Provider value={data}>
      <PaperContents
        value={[
          revision.thesis_statement,
          revision.rationale && "## Rationale\n\n" + revision.rationale,
          revision.uncertainty &&
            "## Thesis breakers\n\n" + revision.uncertainty,
        ]
          .filter(Boolean)
          .join("\n\n")}
      />
    </PaperContext.Provider>
  );
}
function ThesisStream({
  name,
  model,
  listing,
  archive = false,
  stream,
  edit,
}: {
  name: string;
  model?: PaperModel;
  listing: string;
  archive?: boolean;
  stream: InvestmentThesisStream;
  edit: (key: string) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const revision = stream.current_revision;
  const withdrawn = revision.status === "WITHDRAWN";
  const priorCount = stream.history.filter(
    (item) => item.id !== revision.id,
  ).length;

  return (
    <div className="space-y-3">
      <article className="space-y-3 rounded-xl border border-primary/20 bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <StatusIndicator
            status={revision.status}
            label={withdrawn ? "Thesis withdrawn" : "Accepted thesis"}
          />
          <span>Revision {revision.revision_number}</span>
          <time dateTime={revision.observed_at}>
            Observed {dateOnly(revision.observed_at)}
          </time>
          {!withdrawn && (
            <span>{statusLabel(revision.confidence)} confidence</span>
          )}
        </div>
        {model && (
          <p className="text-xs text-muted-foreground">
            Latest model · {model.name} · r{model.number}
            {(stream.stream_key.startsWith("model-brief:")
              ? stream.stream_key.split(":")[2] !== model.revision
              : Date.parse(model.recorded) >
                Date.parse(revision.recorded_at)) && (
              <span className="ml-2 text-warning">
                New model revision · Review paper
              </span>
            )}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {!archive && !withdrawn && (
            <Button size="sm" type="button" onClick={() => edit("thesis")}>
              Edit & discuss
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-haspopup="dialog"
            className="ml-0"
            onClick={() => setHistoryOpen(true)}
          >
            <History aria-hidden="true" className="size-4" />
            Thesis record{priorCount > 0 && ` · ${priorCount} prior`}
          </Button>
        </div>
        {withdrawn ? (
          <p>Withdrawn on {dateTime(revision.recorded_at)}.</p>
        ) : archive ? (
          <Archive
            company={revision.company_id}
            listing={listing}
            revision={revision}
          />
        ) : (
          <PaperReader>
            <PaperContents
              value={[
                (revision.thesis_statement?.startsWith("# ")
                  ? ""
                  : "# " + name + "\n\n") + (revision.thesis_statement ?? ""),
                revision.rationale && "## Rationale\n\n" + revision.rationale,
                revision.uncertainty &&
                  "## Thesis breakers\n\n" + revision.uncertainty,
              ]
                .filter(Boolean)
                .join("\n\n")}
            />
            <div className="mx-auto max-w-[74ch] text-base">
              <ClaimExplorer key={revision.id} claims={revision.claims} />
            </div>
          </PaperReader>
        )}
      </article>
      <DetailDrawer
        title="Thesis record"
        open={historyOpen}
        onOpenChange={setHistoryOpen}
      >
        <div className="space-y-4">
          <div className="space-y-1 text-sm">
            <h3 className="font-semibold">
              Revision {revision.revision_number} ·{" "}
              {withdrawn ? "Withdrawn" : "Accepted"}
            </h3>
            <p className="break-words text-muted-foreground">
              {revision.author_id} · Recorded {dateTime(revision.recorded_at)}
            </p>
            <SourceReference
              label={revision.source_id}
              href={
                revision.source_reference.startsWith("http")
                  ? revision.source_reference
                  : null
              }
              reference={revision.source_reference}
            />
          </div>
          {historyOpen && (
            <PaperContext.Provider value={undefined}>
              <RevisionHistory stream={stream} />
            </PaperContext.Provider>
          )}
        </div>
      </DetailDrawer>
    </div>
  );
}

export function CompanyInvestmentThesis({
  companyId,
  companyName,
  listingId,
  fromPortfolio,
  backToModels,
  riskHref,
}: {
  companyId: string;
  companyName: string;
  listingId: string;
  fromPortfolio: boolean;
  backToModels: boolean;
  riskHref: string;
}) {
  const state = useCompanyThesis(companyId);
  const packet = usePaperData(companyId, listingId);
  const [archivesOpen, setArchivesOpen] = useState(false);
  const models = packet.data?.models ?? [];
  const streams = [...(state.data?.streams ?? [])].sort(
    (a, b) =>
      Date.parse(b.current_revision.recorded_at) -
      Date.parse(a.current_revision.recorded_at),
  );
  const active =
    streams.find((s) =>
      models.some(
        (m) => s.stream_key === "model-brief:" + m.id + ":" + m.revision,
      ),
    ) ??
    streams.find(
      (s) =>
        !s.stream_key.startsWith("model-brief:") ||
        models.some((m) => m.id === s.stream_key.split(":")[1]),
    ) ??
    (!packet.data ? streams[0] : undefined);
  const model = active?.stream_key.startsWith("model-brief:")
    ? models.find((m) => m.id === active.stream_key.split(":")[1])
    : models.length === 1
      ? models[0]
      : undefined;
  const [editing, setEditing] = useState<{
    company: string;
    revision?: InvestmentThesisRevision;
    listing: string;
    model?: PaperModel;
  }>();
  const [published, setPublished] = useState(false);
  if (editing?.company === companyId && editing.listing === listingId)
    return (
      <PaperContext.Provider value={packet.data}>
        <ThesisDocument
          key={companyId + editing.revision?.id}
          company={companyId}
          name={companyName}
          revision={editing.revision}
          model={
            editing.model ??
            (active?.current_revision.id === editing.revision?.id
              ? model
              : undefined)
          }
          close={() => setEditing(undefined)}
          saved={() => {
            setEditing(undefined);
            setPublished(true);
            state.retry();
          }}
        />
      </PaperContext.Provider>
    );
  return (
    <PageSection
      title="Investment thesis"
      id="investment-thesis"
      actions={
        <Link
          href={riskHref}
          className="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          Risk assessments <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      }
    >
      <div className="space-y-4">
        {!state.data ? (
          <PendingOrError {...state} />
        ) : (
          <>
            {published && (
              <p role="status" className="text-sm text-positive">
                Thesis revision published.
              </p>
            )}
            {state.data.company_id === companyId &&
              !state.data.streams.length && (
                <Button
                  type="button"
                  variant={state.data.streams.length ? "outline" : "default"}
                  size="sm"
                  onClick={() =>
                    setEditing({
                      company: companyId,
                      listing: listingId,
                      model,
                    })
                  }
                >
                  Write company thesis
                </Button>
              )}
            {!state.data.streams.length &&
              (state.modelStreams.length ? (
                <p className="text-sm text-muted-foreground">
                  No company-wide thesis has been recorded.
                </p>
              ) : (
                <EmptyState
                  title="No accepted thesis revision"
                  description="A reviewed investment case has yet to be recorded for this company."
                  icon={<FileQuestion aria-hidden="true" className="size-4" />}
                />
              ))}
            {packet.error && (
              <button
                type="button"
                className="text-warning"
                onClick={packet.retry}
              >
                Model status unavailable · Retry
              </button>
            )}
            {active && (
              <PaperContext.Provider value={packet.data}>
                <ThesisStream
                  key={active.stream_key}
                  stream={active}
                  name={companyName}
                  listing={listingId}
                  model={model}
                  edit={() =>
                    setEditing({
                      company: companyId,
                      listing: listingId,
                      revision: active.current_revision,
                      model,
                    })
                  }
                />
              </PaperContext.Provider>
            )}
            {streams.some((s) => s !== active) && (
              <details
                onToggle={(event) => setArchivesOpen(event.currentTarget.open)}
              >
                <summary className="cursor-pointer">
                  Other model revisions & listings
                </summary>
                {archivesOpen &&
                  streams
                    .filter((s) => s !== active)
                    .map((s) => (
                      <ThesisStream
                        archive
                        key={s.stream_key}
                        stream={s}
                        name={companyName}
                        listing={listingId}
                        edit={() => {}}
                      />
                    ))}
              </details>
            )}
            {state.modelStreams.length > 0 && (
              <details>
                <summary className="cursor-pointer">
                  Linked model conditions
                </summary>
                <CompanyModelConditions
                  companyId={companyId}
                  listingId={listingId}
                  fromPortfolio={fromPortfolio}
                  backToModels={backToModels}
                  streams={state.modelStreams}
                />
              </details>
            )}
          </>
        )}
        <ResearchFollowUp companyId={companyId} companyName={companyName} />
      </div>
    </PageSection>
  );
}
