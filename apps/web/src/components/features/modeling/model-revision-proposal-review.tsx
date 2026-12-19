"use client";

import { MarkdownDocument } from "@/components/editor/markdown-document";
import { DecisionEditor } from "@/components/editor/writing-dialog";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import Link from "next/link";
import {
  executionHref,
  executionReviewPaceLabel,
  gapLabel,
  isProposalAllocation,
} from "@/lib/execution-review";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { SourceReference } from "@/components/app/source-reference";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { StatusIndicator } from "@/components/app/status-indicator";
import { useResearch } from "@/hooks/use-research";
import {
  isModelRevisionProposalDecisionRead,
  isModelRevisionProposalDetailRead,
  isModelRevisionProposalList,
  isModelRevisionProposalPreviewRead,
  type ModelRevisionProposalPreviewRead,
  type ModelRevisionProposalRead,
} from "@/lib/domain-contracts";
import { dateTime, formatCurrency, formatPercent } from "@/lib/display";

function ProposalAllocation({
  proposal,
}: {
  proposal: ModelRevisionProposalRead;
}) {
  const { data, error, retry } = useResearch(
    `model-revision-proposals/${proposal.id}/allocation`,
    isProposalAllocation,
  );
  const source = proposal.proposal;
  const verified =
    data &&
    data.proposal_id === proposal.id &&
    data.accepted_revision_id === proposal.accepted_revision_id &&
    data.portfolio_id === source.external_revision_id.split("/")[0] &&
    data.company_id === source.company_id &&
    data.valuation_listing_id === source.valuation_listing_id;

  return (
    <section
      aria-label="Allocation check"
      className="space-y-3 rounded-lg border bg-muted/20 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Allocation check</h4>
        {(data || error) && (
          <Button size="sm" variant="outline" type="button" onClick={retry}>
            {verified ? "Check again" : "Retry allocation"}
          </Button>
        )}
      </div>
      {verified ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={data.pace ? "default" : "secondary"}>
              {data.pace
                ? executionReviewPaceLabel(data.pace)
                : "Review needed"}
            </Badge>
            <span className="text-xs text-muted-foreground">
              Calculator · Session {data.market_session}
            </span>
          </div>
          <p className="text-sm">{data.reason}</p>
          <dl className="grid grid-cols-3 gap-2 text-xs">
            {[
              ["Current", formatPercent(data.current_weight, 2, "—")],
              ["Target", formatPercent(data.target_weight, 2, "—")],
              ["Gap", data.gap === null ? "—" : gapLabel(data.gap)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-sm font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              Checked {dateTime(data.checked_at)}
            </span>
            <Link
              className="font-medium text-primary underline-offset-4 hover:underline"
              href={executionHref(data.portfolio_id)}
            >
              Open execution →
            </Link>
          </div>
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {data || error
            ? "Could not verify the allocation. Your model decision is saved."
            : "Checking current portfolio data…"}
        </p>
      )}
    </section>
  );
}

type Decision = "ACCEPT" | "REJECT";

function proposalStatus(
  proposal: ModelRevisionProposalRead,
  preview: ModelRevisionProposalPreviewRead | null,
) {
  if (proposal.status === "ACCEPTED" || proposal.status === "REJECTED")
    return proposal.status;
  return preview?.status ?? proposal.status;
}

function outputValue(
  outputs: ModelRevisionProposalPreviewRead["current_outputs"],
  key: string,
) {
  const value = outputs?.[key];
  return typeof value === "string" ? value : null;
}

function WorkspaceComparison({
  preview,
  proposal,
}: {
  preview: ModelRevisionProposalPreviewRead;
  proposal: ModelRevisionProposalRead["proposal"];
}) {
  const method = proposal.method;
  if (method.methodology !== "UFCF_DCF_10Y_FADE" || preview.status !== "READY")
    return null;
  const rows = (preview.input_changes ?? []).map((change) => {
    const match = /^scenarios\[(\d+)\]\.years\[(\d+)\]\.(\w+)$/.exec(
      change.field,
    );
    const scenario = match && method.inputs.scenarios[Number(match[1])];
    const year = match && scenario && scenario.years[Number(match[2])];
    if (!match || !scenario || !year)
      return {
        ...change,
        before: change.before ?? "—",
        after: change.after ?? "—",
      };
    return {
      field:
        scenario.scenario +
        " · Y" +
        year.forecast_year +
        " · " +
        match[3].replaceAll("_", " "),
      before: formatPercent(change.before ?? null, 10, "—"),
      after: formatPercent(change.after ?? null, 10, "—"),
    };
  });
  const metrics = [
    ["bear_fv", "Bear"],
    ["base_fv", "Base"],
    ["bull_fv", "Bull"],
    ["weighted_fv", "Weighted fair value"],
    ["expected_cash_flow_irr", "Enterprise IRR"],
  ];
  for (const [key, field] of metrics) {
    const show = (v: string | null) =>
      key === "expected_cash_flow_irr"
        ? formatPercent(v, 2, "Unavailable")
        : formatCurrency(v, proposal.model_currency);
    rows.push({
      field,
      before: show(outputValue(preview.current_outputs, key)),
      after: show(outputValue(preview.proposed_outputs, key)),
    });
  }
  const price = outputValue(preview.current_outputs, "current_price");
  const effective = outputValue(preview.current_outputs, "price_effective_at");
  return (
    <section className="space-y-2" aria-label="Decision comparison">
      <h3 className="font-semibold text-sm">Assumptions and value per share</h3>
      <ResponsiveDataTable
        caption="Decision comparison"
        rows={rows}
        getRowKey={(row) => row.field}
        className="[&_td]:py-2 [&_th]:py-2"
        columns={[
          { id: "field", header: "Metric", render: (r) => r.field },
          { id: "before", header: "Before", render: (r) => r.before },
          {
            id: "after",
            header: "Proposed",
            render: (r) => <strong>{r.after}</strong>,
          },
        ]}
      />
      <p className="text-xs text-muted-foreground">
        Comparison price · {formatCurrency(price, proposal.model_currency, 6)}
        {effective && " · " + dateTime(effective)}
      </p>
    </section>
  );
}

function ModelProposalDiffs({
  title,
  changes,
}: {
  title: string;
  changes: NonNullable<ModelRevisionProposalPreviewRead["input_changes"]>;
}) {
  const page = useListPage(changes, title, 5);
  return (
    <section aria-label={title} className="space-y-2">
      <h4 className="text-sm font-semibold">{title}</h4>
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No differences returned.
        </p>
      ) : (
        <div className="overflow-hidden rounded-md border">
          <div className="hidden grid-cols-[minmax(10rem,1fr)_minmax(5rem,0.8fr)_minmax(5rem,0.8fr)] gap-3 bg-muted/50 px-3 py-2 text-xs font-medium sm:grid">
            <span>Field</span>
            <span>Accepted</span>
            <span>Proposed</span>
          </div>
          <ul className="divide-y">
            {page.items.map((change) => (
              <li
                key={`${change.field}:${change.before}:${change.after}`}
                className="grid gap-1 px-3 py-2 text-xs sm:grid-cols-[minmax(10rem,1fr)_minmax(5rem,0.8fr)_minmax(5rem,0.8fr)] sm:gap-3"
              >
                <span className="break-words font-medium">
                  {change.field === "weighted_fv"
                    ? "Weighted fair value"
                    : change.field.replaceAll("_", " ").replaceAll(".", " › ")}
                </span>
                <span className="break-all text-muted-foreground sm:break-words">
                  <span className="sm:hidden">Accepted: </span>
                  {change.before ?? "Unavailable"}
                </span>
                <span className="break-all sm:break-words">
                  <span className="sm:hidden">Proposed: </span>
                  {change.after ?? "Unavailable"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ListPagination list={page} label={title.toLowerCase()} />
    </section>
  );
}

export function ModelRevisionProposalReview({
  companyId,
  modelId,
  listingId,
  workspace,
}: {
  companyId: string;
  modelId?: string;
  listingId?: string;
  workspace?: {
    proposalId: string;
    version: number;
    revisionId: string;
    assessmentId: string;
    portfolioId: string;
    back: () => void;
  };
}) {
  const state = useResearch(
    `model-revision-proposals?company_id=${encodeURIComponent(companyId)}&limit=100`,
    isModelRevisionProposalList,
    0,
    !workspace,
  );
  const [selectedId, setSelectedId] = useState(() =>
    workspace
      ? workspace.proposalId
      : typeof window === "undefined"
        ? ""
        : (new URLSearchParams(window.location.search).get("proposal") ?? ""),
  );
  const [previewById, setPreviewById] = useState<
    Record<string, ModelRevisionProposalPreviewRead>
  >({});
  const [decisionNote, setDecisionNote] = useState("");
  const [confirmDecision, setConfirmDecision] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const matchesModel = (item: ModelRevisionProposalRead) =>
    item.proposal.company_id === companyId &&
    (!modelId || item.proposal.model_id === modelId) &&
    (!listingId || item.proposal.valuation_listing_id === listingId);
  const listed = (state.data ?? []).filter(matchesModel);
  const missingLinked = Boolean(
    selectedId &&
    state.data &&
    !state.data.some((item) => item.id === selectedId),
  );
  const linked = useResearch(
    `model-revision-proposals/${encodeURIComponent(selectedId)}`,
    isModelRevisionProposalDetailRead,
    0,
    !!workspace || missingLinked,
  );
  const scoped =
    workspace &&
    linked.data?.id === workspace.proposalId &&
    matchesModel(linked.data) &&
    linked.data.producer_id === "investor-workspace" &&
    linked.data.proposal.base_revision_id === workspace.revisionId &&
    linked.data.proposal.external_revision_id ===
      [workspace.portfolioId, workspace.assessmentId, workspace.version].join(
        "/",
      )
      ? linked.data
      : null;
  const proposals =
    missingLinked && linked.data?.id === selectedId && matchesModel(linked.data)
      ? [linked.data, ...listed]
      : listed;
  // Keep a linked proposal selectable even when the inbox contains many revisions.
  const selected = workspace
    ? scoped
    : selectedId
      ? (proposals.find((item) => item.id === selectedId) ?? null)
      : (proposals[0] ?? null);
  const terminal =
    selected?.status === "ACCEPTED" || selected?.status === "REJECTED";
  const receipt = useResearch(
    `model-revision-proposals/${selected?.id}`,
    isModelRevisionProposalDetailRead,
    0,
    !workspace && (terminal || selected?.producer_id === "investor-workspace"),
  );
  const preview = terminal
    ? ((workspace ? scoped : receipt.data)?.reviewed_preview ?? null)
    : selected
      ? (previewById[selected.id] ?? null)
      : null;
  const status = selected ? proposalStatus(selected, preview) : null;
  const retry = workspace || missingLinked ? linked.retry : state.retry;
  const canAccept =
    status === "READY" &&
    Boolean(preview?.preview_fingerprint) &&
    !terminal &&
    preview?.current_revision_id === selected?.proposal.base_revision_id &&
    preview?.current_revision_number ===
      selected?.proposal.base_revision_number;

  function selectProposal(id: string) {
    setSelectedId(id);
    setDecisionNote("");
    setConfirmDecision(null);
    setError("");
    setMessage("");
  }

  async function review(action: "preview" | "accept" | "reject") {
    if (!selected || busy) return;
    if (action === "accept" && (!canAccept || !decisionNote.trim())) return;
    if (action === "reject" && !decisionNote.trim()) return;
    setBusy(true);
    setConfirmDecision(null);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/research/model-revision-proposals/${encodeURIComponent(selected.id)}/${action}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          ...(action === "accept"
            ? {
                body: JSON.stringify({
                  preview_fingerprint: preview?.preview_fingerprint,
                  decision_note: decisionNote.trim(),
                }),
              }
            : action === "reject"
              ? { body: JSON.stringify({ decision_note: decisionNote.trim() }) }
              : {}),
        },
      );
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const detail =
          typeof data === "object" && data !== null && "detail" in data
            ? String(data.detail)
            : "The model proposal review could not be completed.";
        throw new Error(detail);
      }
      if (action === "preview") {
        if (
          !isModelRevisionProposalPreviewRead(data) ||
          data.proposal_id !== selected.id
        )
          throw new Error("The preview did not match the model contract.");
        setPreviewById((current) => ({ ...current, [selected.id]: data }));
        setMessage(
          data.status === "READY" && !workspace
            ? "Native calculation preview is ready. No accepted model was changed."
            : "",
        );
      } else {
        if (
          !isModelRevisionProposalDecisionRead(data) ||
          data.proposal.id !== selected.id ||
          (data.preview && data.preview.proposal_id !== selected.id) ||
          (data.status === "ACCEPTED" &&
            (!data.accepted_revision_id ||
              data.accepted_revision_id !== data.proposal.accepted_revision_id))
        )
          throw new Error(
            "The review response did not match the model contract.",
          );
        // The confirmation applies to one preview only, even when the response is a conflict.
        if (data.preview) {
          setPreviewById((current) => ({
            ...current,
            [selected.id]: data.preview!,
          }));
        } else
          setPreviewById((current) => {
            const next = { ...current };
            delete next[selected.id];
            return next;
          });
        if (data.status === "ACCEPTED" || data.status === "REJECTED")
          setDecisionNote("");
        setMessage(
          data.status === "PREVIEW_CHANGED"
            ? "The calculation changed. Review the updated comparison and confirm again if you agree."
            : "",
        );
        if (data.status === "ACCEPTED" || data.status === "REJECTED")
          window.dispatchEvent(new Event("portfolio:data-refreshed"));
        else retry();
      }
    } catch (failure) {
      setConfirmDecision(null);
      setPreviewById((current) => {
        const next = { ...current };
        delete next[selected.id];
        return next;
      });
      retry();
      setError(
        failure instanceof Error
          ? failure.message +
              (action === "preview"
                ? " Retry the preview."
                : " Check the saved status before retrying.")
          : "Check the saved status before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  const card = selected && (
    <Card className="min-w-0 shadow-none">
      <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusIndicator status={status ?? selected.status} />
            <Badge variant="outline">
              {selected.proposal.methodology_version}
            </Badge>
            <Badge variant="secondary">
              {selected.proposal.model_currency}
            </Badge>
          </div>
          <CardTitle className="mt-2 break-words text-base">
            {workspace
              ? "Draft v" +
                workspace.version +
                " · Based on r" +
                selected.proposal.base_revision_number
              : selected.proposal.external_revision_id}
          </CardTitle>
        </div>
        {!terminal && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void review("preview")}
          >
            {busy
              ? "Working…"
              : preview
                ? "Refresh preview"
                : "Preview changes"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {terminal && (
          <p role="status" className="rounded-md border p-3 text-sm">
            {selected.status === "ACCEPTED"
              ? "Acceptance recorded"
              : "Rejection recorded"}
            {selected.reviewed_at && (
              <span className="block text-xs text-muted-foreground">
                {dateTime(selected.reviewed_at)}
              </span>
            )}
            {workspace && (
              <span className="block font-medium">
                {selected.accepted_revision_id
                  ? "Created revision r" +
                    (selected.proposal.base_revision_number + 1)
                  : "Model unchanged"}
              </span>
            )}
          </p>
        )}
        {selected.status === "ACCEPTED" &&
          selected.accepted_revision_id &&
          selected.producer_id === "investor-workspace" && (
            <ProposalAllocation proposal={selected} />
          )}
        {terminal && receipt.error && (
          <Button type="button" variant="outline" onClick={receipt.retry}>
            Retry loading reviewed comparison
          </Button>
        )}
        {!workspace && (
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-xs font-medium">
              Submission and revision details
            </summary>
            <dl className="grid gap-3 rounded-md border bg-muted/20 p-3 text-xs sm:grid-cols-2 xl:grid-cols-3">
              <Meta
                label="Canonical base revision"
                value={`${selected.proposal.base_revision_number} · ${selected.proposal.base_revision_id}`}
              />
              <Meta label="Model identity" value={selected.proposal.model_id} />
              <Meta
                label="Exact listing"
                value={selected.proposal.valuation_listing_id}
              />
              <Meta label="Producer / author" value={selected.producer_id} />
              <Meta
                label="Authored"
                value={dateTime(selected.proposal.authored_at)}
              />
              <Meta
                label="Received by app"
                value={dateTime(selected.submitted_at)}
              />
              {selected.reviewer_id && (
                <Meta label="Reviewed by" value={selected.reviewer_id} />
              )}
              {selected.accepted_revision_id && (
                <Meta
                  label="Accepted revision"
                  value={selected.accepted_revision_id}
                />
              )}
            </dl>
          </details>
        )}

        <div className="space-y-1">
          <h3 className="text-sm font-semibold">
            Rationale · Proposed paper update
          </h3>
          <MarkdownDocument value={selected.proposal.rationale} />
          <p className="text-xs text-muted-foreground">
            Accepting the model leaves the published paper unchanged. Review
            this passage in Thesis &amp; risks.
          </p>
        </div>
        <SourceReference
          href={selected.proposal.source_reference}
          label="Open source evidence"
        />
        {!workspace && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Supporting evidence</h3>
            <ul className="space-y-2">
              {selected.proposal.supporting_evidence.map((evidence) => (
                <li
                  key={`${evidence.evidence_type}:${evidence.reference_id}`}
                  className="rounded-md border p-3 text-xs"
                >
                  <p className="font-medium">
                    {evidence.evidence_type.replaceAll("_", " ")} ·{" "}
                    {evidence.relationship}
                  </p>
                  <details className="mt-1 text-muted-foreground">
                    <summary className="cursor-pointer">
                      Evidence reference
                    </summary>
                    <p className="mt-1 break-all">{evidence.reference_id}</p>
                  </details>
                  {evidence.note && (
                    <p className="mt-1 text-foreground">{evidence.note}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {(selected.issue || preview?.reason) && (
          <p
            role="alert"
            className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm"
          >
            {preview?.reason ?? selected.issue}
          </p>
        )}
        {terminal && (scoped || receipt.data) && !preview && (
          <p className="text-sm">No preview was recorded for this decision.</p>
        )}
        {workspace && status === "CONFLICT" && !terminal && (
          <p className="text-sm">
            Return to the workspace to review the current model and prepare a
            new proposal.
          </p>
        )}
        {workspace && preview && (
          <WorkspaceComparison preview={preview} proposal={selected.proposal} />
        )}
        {!workspace && preview && (
          <div className="space-y-4 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              Valuation preview · {dateTime(preview.previewed_at)}
              {preview.current_revision_number
                ? ` · based on revision ${preview.current_revision_number}`
                : ""}
            </p>
            {selected.proposal.method.methodology === "UFCF_DCF_10Y_FADE" &&
              preview.status === "READY" && (
                <p className="text-sm">
                  Comparison price ·{" "}
                  {typeof preview.current_outputs?.current_price === "string"
                    ? `${selected.proposal.model_currency} ${Number(preview.current_outputs.current_price).toLocaleString(undefined, { maximumFractionDigits: 6 })}`
                    : "Unavailable"}
                  {typeof preview.current_outputs?.price_effective_at ===
                    "string" &&
                    ` · ${dateTime(preview.current_outputs.price_effective_at)}`}
                </p>
              )}
            <ModelProposalDiffs
              title="Assumption changes"
              changes={preview.input_changes ?? []}
            />
            {selected.proposal.method.methodology === "UFCF_DCF_10Y_FADE" &&
              preview.status === "READY" && (
                <ModelProposalDiffs
                  title="Valuation impact at the comparison price"
                  changes={[
                    {
                      field: "Weighted fair value per share",
                      before: formatCurrency(
                        outputValue(preview.current_outputs, "weighted_fv"),
                        selected.proposal.model_currency,
                      ),
                      after: formatCurrency(
                        outputValue(preview.proposed_outputs, "weighted_fv"),
                        selected.proposal.model_currency,
                      ),
                    },
                    {
                      field: "Expected enterprise cash-flow IRR",
                      before: formatPercent(
                        outputValue(
                          preview.current_outputs,
                          "expected_cash_flow_irr",
                        ),
                        2,
                        "Unavailable",
                      ),
                      after: formatPercent(
                        outputValue(
                          preview.proposed_outputs,
                          "expected_cash_flow_irr",
                        ),
                        2,
                        "Unavailable",
                      ),
                    },
                  ]}
                />
              )}
            <ModelProposalDiffs
              title="Recalculated output changes"
              changes={preview.output_changes ?? []}
            />
            <p className="text-xs text-muted-foreground">
              Full method-specific assumptions and projections remain available
              in the accepted model editor. Imported output snapshots are not
              accepted model inputs.
            </p>
          </div>
        )}
        {!preview && !terminal && (
          <p className="rounded-md border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
            Preview changes to verify the current revision before accepting.
          </p>
        )}
        {terminal && selected.decision_note && (
          <p className="rounded-md border p-3 text-sm">
            Reviewer note: {selected.decision_note}
          </p>
        )}

        {!terminal && (
          <div className="space-y-3 border-t pt-4">
            <label className="block space-y-1.5 text-xs font-medium">
              Review decision note
              <textarea
                disabled={busy}
                value={decisionNote}
                onChange={(event) => {
                  setConfirmDecision(null);
                  setDecisionNote(event.target.value);
                }}
                rows={3}
                maxLength={2000}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                placeholder="Record why you accept or reject this change."
              />
            </label>
            <DecisionEditor
              company={companyId}
              scope={"model:" + selected.id}
              note={decisionNote}
              disabled={busy}
              apply={(value) => {
                setConfirmDecision(null);
                setDecisionNote(value);
              }}
            />
            <div className="flex flex-wrap gap-2">
              {confirmDecision ? (
                <>
                  <Button
                    type="button"
                    variant={
                      confirmDecision === "REJECT" ? "destructive" : "default"
                    }
                    disabled={
                      busy ||
                      !decisionNote.trim() ||
                      (confirmDecision === "ACCEPT" && !canAccept)
                    }
                    onClick={() =>
                      void review(
                        confirmDecision === "ACCEPT" ? "accept" : "reject",
                      )
                    }
                  >
                    {confirmDecision === "ACCEPT"
                      ? "Confirm acceptance"
                      : "Confirm rejection"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setConfirmDecision(null)}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    disabled={!canAccept || !decisionNote.trim() || busy}
                    onClick={() => setConfirmDecision("ACCEPT")}
                  >
                    Accept revision
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || !decisionNote.trim()}
                    onClick={() => setConfirmDecision("REJECT")}
                  >
                    Reject proposal
                  </Button>
                </>
              )}
            </div>
            {confirmDecision && (
              <p role="status" className="text-xs text-muted-foreground">
                {confirmDecision === "ACCEPT"
                  ? "This creates one new model revision. Holdings and targets stay unchanged."
                  : "This closes the proposal and leaves the model unchanged."}
              </p>
            )}
          </div>
        )}
        {error && !terminal && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 p-3 text-sm"
          >
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-md border p-3 text-sm">
            {message}
          </p>
        )}
      </CardContent>
    </Card>
  );
  if (workspace)
    return (
      <section
        className="mx-auto max-w-3xl space-y-3"
        aria-label="Model decision"
      >
        <div className="flex items-center justify-between gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={workspace.back}
          >
            ← Back to workspace
          </Button>
          <h2 className="font-semibold">Model decision</h2>
        </div>
        {linked.data ? (
          (card ?? (
            <p role="alert">This proposal does not match the workspace.</p>
          ))
        ) : (
          <PendingOrError error={linked.error} retry={linked.retry} />
        )}
      </section>
    );
  return (
    <section aria-labelledby="model-proposals-title" className="space-y-3">
      <div>
        <h2 id="model-proposals-title" className="text-lg font-semibold">
          Agent model proposals
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Compare proposed assumptions with the accepted valuation and review
          their effect before deciding.
        </p>
      </div>

      {!state.data ? (
        state.error ? (
          <EmptyState
            title="Model proposal review is unavailable"
            description="The proposal inbox could not be opened. Retry to check for submitted changes."
            actions={
              <Button type="button" variant="outline" onClick={state.retry}>
                Retry proposal review
              </Button>
            }
          />
        ) : (
          <PendingOrError error={undefined} retry={state.retry} />
        )
      ) : missingLinked && !linked.data && !linked.error ? (
        <PendingOrError retry={linked.retry} />
      ) : selectedId && !selected && !proposals.length ? (
        <EmptyState
          title="Linked proposal unavailable"
          description="This proposal could not be verified for the selected company, model and listing."
        />
      ) : proposals.length === 0 ? (
        <EmptyState
          title={
            modelId
              ? "No proposals for this model"
              : "No model proposals for this company"
          }
          description="Agent-authored changes appear here after submission. Imported Sheets packages and accepted revisions remain in their existing model history."
        />
      ) : (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(14rem,0.7fr)_minmax(0,1.7fr)]">
          <Card className="min-w-0 shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">
                Review queue · {proposals.length}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {proposals.length > 5 ? (
                <label className="grid gap-1 text-xs font-medium">
                  Choose a proposal
                  <select
                    disabled={busy}
                    value={selected?.id ?? ""}
                    onChange={(event) => selectProposal(event.target.value)}
                    className="min-h-10 w-full rounded-md border bg-background px-2 text-sm"
                  >
                    {proposals.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.proposal.external_revision_id} ·{" "}
                        {proposalStatus(item, previewById[item.id] ?? null)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                proposals.map((item) => {
                  const itemStatus = proposalStatus(
                    item,
                    previewById[item.id] ?? null,
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={busy}
                      aria-pressed={selected?.id === item.id}
                      onClick={() => selectProposal(item.id)}
                      className={`w-full rounded-md border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected?.id === item.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium">
                          {item.proposal.external_revision_id}
                        </span>
                        <StatusIndicator status={itemStatus} />
                      </span>
                      <span className="mt-2 block text-xs text-muted-foreground">
                        {item.proposal.method.methodology.replaceAll("_", " ")}{" "}
                        · {dateTime(item.submitted_at)}
                      </span>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          {card}
        </div>
      )}
    </section>
  );
}

function Meta({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-all font-medium">{value ?? "Unavailable"}</dd>
    </div>
  );
}
