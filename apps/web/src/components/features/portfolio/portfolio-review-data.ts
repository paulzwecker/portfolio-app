import type { components } from "@portfolio/contracts";
import {
  isGoogleSheetsResearchCandidate,
  isGoogleSheetsRiskCandidate,
  isGoogleSheetsSyncCandidate,
  type GoogleSheetsResearchCandidate,
  type GoogleSheetsRiskCandidate,
  type GoogleSheetsSyncCandidate,
  type ModelRevisionProposalRead,
  type ObservationProposalRead,
  type ResearchQueue,
  type ResearchQueueTask,
  type ResearchTriggerRead,
} from "@/lib/domain-contracts";
import type { EarningsInbox } from "@/lib/earnings-inbox";
import { companyResearchHref } from "../company/company-navigation";
import type { PortfolioHoldingRow } from "./portfolio-data";

type ReleaseDraft = components["schemas"]["Draft"];

export const reviewKinds = [
  "Earnings",
  "Estimate",
  "KPI",
  "Model update",
  "Research",
  "Risk",
] as const;
export type ReviewKind = (typeof reviewKinds)[number];

export type ReviewItem = {
  id: string;
  kind: ReviewKind;
  companyId: string | null;
  subject: string;
  title: string;
  status: string;
  date: string | null;
  summary: string | null;
  fact?: string | null;
  href: string;
  reviewed?: boolean;
};

function listOf<T>(check: (value: unknown) => value is T) {
  return (value: unknown): value is T[] =>
    Array.isArray(value) && value.every(check);
}

export const isSheetModelReviews = listOf(isGoogleSheetsSyncCandidate);
export const isSheetResearchReviews = listOf(isGoogleSheetsResearchCandidate);
export const isSheetRiskReviews = listOf(isGoogleSheetsRiskCandidate);

function researchLink(
  view: string,
  values: Record<string, string>,
  hash?: string,
) {
  return (
    "/research?" +
    new URLSearchParams({ view, ...values }) +
    (hash ? "#" + hash : "")
  );
}

export function earningsReviewHref(
  portfolioId: string,
  listingId?: string,
  draftId?: string,
) {
  return researchLink(
    "earnings",
    {
      portfolio: portfolioId,
      ...(listingId ? { listing: listingId } : {}),
      ...(draftId ? { draft: draftId } : {}),
    },
    draftId ? "issuer-release-drafts" : "earnings-inbox",
  );
}

function modelHref(
  companyId: string,
  listingId: string,
  modelId: string,
  proposalId: string,
) {
  return (
    companyResearchHref(companyId, {
      view: "valuation",
      listingId,
      modelId,
      fromPortfolio: true,
    }) +
    "&" +
    new URLSearchParams({ desk: "reviews", proposal: proposalId }) +
    "#model-proposals-title"
  );
}

const sheetLink = (domain: string, id: string) =>
  researchLink(
    "reviews",
    { proposal: domain + ":" + id },
    "proposal-review-heading",
  );

const openProposal = (status: string) =>
  ["PENDING", "READY", "CONFLICT", "INVALID", "STALE_BASELINE"].includes(
    status,
  );
const decided = (status: string) =>
  status === "ACCEPTED" || status === "REJECTED";

const triggerTypes: Record<ResearchTriggerRead["trigger_type"], ReviewKind> = {
  NEW_FILING: "Research",
  MODEL_REVISION: "Model update",
  EXPECTED_IRR_CHANGE: "Model update",
  CONSENSUS_REVISION: "Estimate",
  REPORTED_FACT_CORRECTION: "KPI",
  THESIS_EVIDENCE_LINKED: "Research",
  RISK_ASSESSMENT: "Risk",
};

function workKind(task: ResearchQueueTask): ReviewKind {
  switch (task.task_type) {
    case "MODEL_INTEGRITY":
    case "MODEL_REUNDERWRITE":
      return "Model update";
    case "STRUCTURAL_RISK":
    case "WATCHLIST_READINESS":
      return "Risk";
    default:
      return "Research";
  }
}

function textValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function firstRecord(value: unknown): Record<string, unknown> | undefined {
  const first: unknown = Array.isArray(value) ? value[0] : undefined;
  return first && typeof first === "object"
    ? (first as Record<string, unknown>)
    : undefined;
}

function changeFact(trigger: ResearchTriggerRead) {
  const snapshot = trigger.source_snapshot;
  const before = textValue(snapshot.prior_value);
  const after = textValue(snapshot.current_value) ?? textValue(snapshot.value);
  const unit = textValue(snapshot.unit);
  if (!after) return null;
  return [before ? before + " → " + after : after, unit]
    .filter(Boolean)
    .join(" ");
}

export function reviewHoldings(rows: PortfolioHoldingRow[]) {
  return rows.filter(
    (row) => row.quantity !== null && Number(row.quantity) > 0,
  );
}

export function portfolioReviewItems({
  portfolioId,
  holdings,
  earnings,
  drafts,
  queue,
  triggers,
  models,
  observations,
  sheetModels,
  sheetResearch,
  sheetRisk,
}: {
  portfolioId: string;
  holdings: PortfolioHoldingRow[];
  earnings?: EarningsInbox;
  drafts?: ReleaseDraft[];
  queue?: ResearchQueue;
  triggers?: ResearchTriggerRead[];
  models?: ModelRevisionProposalRead[];
  observations?: ObservationProposalRead[];
  sheetModels?: GoogleSheetsSyncCandidate[];
  sheetResearch?: GoogleSheetsResearchCandidate[];
  sheetRisk?: GoogleSheetsRiskCandidate[];
}) {
  const listingById = new Map(holdings.map((row) => [row.listingId, row]));
  const companies = new Map(
    holdings.flatMap((row) =>
      row.companyId ? [[row.companyId, row.companyName] as const] : [],
    ),
  );
  const heldEarnings =
    earnings?.portfolio_id === portfolioId
      ? earnings.rows.filter(
          (row) =>
            listingById.get(row.listing_id)?.companyId === row.company_id,
        )
      : [];
  const items = new Map<string, ReviewItem>();
  const add = (item: ReviewItem) => {
    if (!items.has(item.id)) items.set(item.id, item);
  };
  const draftSources = new Set<string>();
  const coveredProposals = new Set<string>();

  for (const draft of drafts ?? []) {
    const row = heldEarnings.find((entry) => entry.listing === draft.listing);
    const matches = holdings.filter(
      (holding) => `${holding.venue}:${holding.ticker}` === draft.listing,
    );
    const holding = row
      ? listingById.get(row.listing_id)
      : matches.length === 1
        ? matches[0]
        : undefined;
    if (!holding) continue;
    draftSources.add(holding.listingId + ":" + draft.source_url);
    const evidence = firstRecord(draft.assessment.evidence);
    const assessment = firstRecord(draft.assessment.assessments);
    add({
      id: "draft:" + draft.id,
      kind: "Earnings",
      companyId: holding.companyId,
      subject: holding.companyName + " · " + draft.listing,
      title: "Earnings assessment draft",
      status: "Draft ready",
      date: textValue(evidence?.published_at),
      summary: textValue(assessment?.narrative),
      fact: "Accepted model revision " + draft.revision,
      href: earningsReviewHref(portfolioId, holding.listingId, draft.id),
    });
  }

  for (const row of heldEarnings) {
    if (
      !row.url ||
      (row.outcome === "Awaiting assessment" &&
        draftSources.has(row.listing_id + ":" + row.url))
    )
      continue;
    const proposalLink =
      row.company_id && row.model_id && row.proposal_id
        ? modelHref(
            row.company_id,
            row.listing_id,
            row.model_id,
            row.proposal_id,
          )
        : null;
    if (proposalLink && row.proposal_id) coveredProposals.add(row.proposal_id);
    add({
      id: [
        "earnings",
        row.listing_id,
        row.url,
        row.model_id,
        row.proposal_id,
      ].join(":"),
      kind: "Earnings",
      companyId: row.company_id ?? null,
      subject: row.company + " · " + row.listing,
      title: row.title,
      status: row.outcome,
      date: row.reviewed_at ?? row.published_at ?? null,
      summary:
        row.comparison ??
        row.rationale ??
        row.decision_note ??
        row.passage ??
        null,
      fact: row.period,
      reviewed:
        Boolean(row.reviewed_at) ||
        ["KEEP", "RETAIN", "ACCEPTED", "REJECTED"].includes(row.outcome),
      href: proposalLink ?? earningsReviewHref(portfolioId, row.listing_id),
    });
  }

  const triggersById = new Map(
    (triggers ?? [])
      .filter((row) => row.processing_state === "OPEN")
      .map((row) => [row.id, row]),
  );
  const coveredTriggers = new Set<string>();
  const earningsSources = new Set(
    heldEarnings.flatMap((row) =>
      row.url ? [row.company_id + ":" + row.url] : [],
    ),
  );
  for (const task of queue?.tasks ?? []) {
    if (!companies.has(task.company.id)) continue;
    const reviewed = task.status === "COMPLETE";
    const triggerSource = task.sources.find(
      (source) => source.source_type === "RESEARCH_TRIGGER",
    );
    const trigger = triggerSource
      ? triggersById.get(triggerSource.source_record_id)
      : undefined;
    if (triggerSource) coveredTriggers.add(triggerSource.source_record_id);
    if (
      task.sources.some(
        (source) =>
          source.source_url &&
          earningsSources.has(task.company.id + ":" + source.source_url),
      ) &&
      (task.task_type === "MATERIAL_EVIDENCE" ||
        trigger?.trigger_type === "NEW_FILING")
    )
      continue;
    add({
      id: "task:" + task.task_id,
      kind: trigger ? triggerTypes[trigger.trigger_type] : workKind(task),
      companyId: task.company.id,
      subject: task.company.name,
      title: task.title,
      status: reviewed ? "Completed" : "Open review",
      reviewed,
      date:
        task.completed_at ??
        task.source_effective_at ??
        task.source_published_at ??
        task.source_recorded_at ??
        null,
      summary: task.completion_note ?? task.reason,
      fact: trigger ? changeFact(trigger) : null,
      href: researchLink(
        "queue",
        { task: task.task_id },
        "research-queue-heading",
      ),
    });
  }
  for (const trigger of triggersById.values()) {
    if (
      !companies.has(trigger.company.id) ||
      coveredTriggers.has(trigger.id) ||
      (trigger.trigger_type === "NEW_FILING" &&
        earningsSources.has(
          trigger.company.id + ":" + trigger.source_reference,
        ))
    )
      continue;
    const kind = triggerTypes[trigger.trigger_type];
    add({
      id: "signal:" + trigger.id,
      kind,
      companyId: trigger.company.id,
      subject: trigger.company.name,
      title: trigger.title,
      status: "New evidence",
      date: trigger.effective_at ?? trigger.source_recorded_at,
      summary: trigger.reason,
      fact: changeFact(trigger),
      href: trigger.queue_task_id
        ? researchLink(
            "queue",
            { task: trigger.queue_task_id },
            "research-queue-heading",
          )
        : researchLink(
            "queue",
            { trigger: trigger.id },
            "research-source-triggers",
          ),
    });
  }

  for (const row of models ?? []) {
    const {
      company_id: companyId,
      model_id: modelId,
      valuation_listing_id: listingId,
      rationale,
      base_revision_number: revision,
    } = row.proposal;
    const holding = listingById.get(listingId);
    if (
      (!openProposal(row.status) && !decided(row.status)) ||
      coveredProposals.has(row.id) ||
      holding?.companyId !== companyId
    )
      continue;
    add({
      id: "model:" + row.id,
      kind: "Model update",
      companyId,
      subject: holding.companyName + " · " + holding.ticker,
      title: "Model revision proposal",
      status: row.status,
      date: row.reviewed_at ?? row.submitted_at,
      summary: row.decision_note ?? row.issue ?? rationale,
      reviewed: decided(row.status),
      fact: "Based on revision " + revision,
      href: modelHref(companyId, listingId, modelId, row.id),
    });
  }
  for (const row of observations ?? []) {
    const proposal = row.proposal;
    const subject = companies.get(proposal.company_id);
    if (!subject || (!openProposal(row.status) && !decided(row.status)))
      continue;
    const guidance = proposal.contract_type === "GuidanceObservationBatchV1";
    add({
      id: "observation:" + row.id,
      kind: guidance ? "Estimate" : "KPI",
      companyId: proposal.company_id,
      subject,
      title: guidance ? "Guidance proposal" : "KPI observation proposal",
      status: row.status,
      date: row.reviewed_at ?? row.submitted_at,
      summary: row.decision_note ?? row.issue ?? proposal.rationale,
      reviewed: decided(row.status),
      fact:
        proposal.items.length +
        (proposal.items.length === 1 ? " item" : " items"),
      href:
        companyResearchHref(proposal.company_id, {
          view: "operating",
          fromPortfolio: true,
        }) +
        "&" +
        new URLSearchParams({ observation: row.id }) +
        "#observation-proposals",
    });
  }

  for (const row of sheetModels ?? []) {
    const company = row.company_id ? companies.get(row.company_id) : undefined;
    if (
      !company ||
      (!openProposal(row.status) && !decided(row.status)) ||
      (row.valuation_listing_id &&
        listingById.get(row.valuation_listing_id)?.companyId !== row.company_id)
    )
      continue;
    add({
      id: "sheet-model:" + row.id,
      kind: "Model update",
      companyId: row.company_id,
      subject: company,
      title: row.model_name ?? "Model update proposal",
      status: row.status,
      date: row.accepted_at ?? row.rejected_at ?? row.last_observed_at,
      summary: row.issue ?? row.rationale,
      reviewed: decided(row.status),
      href: sheetLink("MODEL", row.id),
    });
  }
  for (const row of sheetResearch ?? []) {
    const company = row.company_id ? companies.get(row.company_id) : undefined;
    if (!company || (!openProposal(row.status) && !decided(row.status)))
      continue;
    add({
      id: "sheet-research:" + row.id,
      kind: "Research",
      companyId: row.company_id,
      subject: company,
      title:
        row.domain === "THESIS"
          ? "Investment thesis proposal"
          : "Research forecast proposal",
      status: row.status,
      date: row.accepted_at ?? row.rejected_at ?? row.last_observed_at,
      summary: row.reviewer_note ?? row.issue ?? row.rationale,
      reviewed: decided(row.status),
      href: sheetLink("RESEARCH", row.id),
    });
  }
  for (const row of sheetRisk ?? []) {
    if (
      row.portfolio_id !== portfolioId ||
      (!openProposal(row.status) && !decided(row.status))
    )
      continue;
    add({
      id: "sheet-risk:" + row.id,
      kind: "Risk",
      companyId: null,
      subject: "Portfolio",
      title: "Portfolio risk proposal",
      status: row.status,
      date: row.accepted_at ?? row.rejected_at ?? row.last_observed_at,
      summary: row.reviewer_note ?? row.issue ?? row.summary,
      reviewed: decided(row.status),
      href: sheetLink("RISK", row.id),
    });
  }
  return [...items.values()].sort(
    (a, b) =>
      Number(Boolean(a.reviewed)) - Number(Boolean(b.reviewed)) ||
      (b.date ?? "").localeCompare(a.date ?? "") ||
      a.id.localeCompare(b.id),
  );
}
