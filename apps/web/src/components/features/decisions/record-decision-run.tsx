"use client";

import { useRef, useState } from "react";
import { useResearch } from "@/hooks/use-research";
import {
  isExecutionPaceRun,
  isPortfolios,
  isRankingRun,
  type Overview,
} from "@/lib/domain-contracts";
import { ReviewAction } from "../portfolio/decision-components";

export function RecordDecisionRun({
  kind,
  overview,
  onRecorded,
}: {
  kind: "rank" | "execution";
  overview: Overview;
  onRecorded: () => void;
}) {
  const rank = kind === "rank";
  const label = rank ? "Portfolio Rank" : "Execution Pace";
  const portfolios = useResearch("portfolios", isPortfolios);
  const [reason, setReason] = useState(
    rank
      ? "Periodic incremental-capital review."
      : "Periodic portfolio execution review.",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [recorded, setRecorded] = useState(false);
  const sending = useRef(false);
  const disabledReason =
    portfolios.data?.length !== 1 ||
    portfolios.data[0]?.id !== overview.portfolio.id
      ? "Recording a run requires a single verified portfolio."
      : overview.holdings_freshness !== "FRESH"
        ? overview.holdings_authority?.source === "ACCEPTED_LEDGER"
          ? "Review settled activity and publish a reconciled ledger snapshot first."
          : "Confirm positions and cash to refresh the holdings baseline first."
        : overview.valuation_status !== "VALUED"
          ? "Complete current price and FX valuation inputs first."
          : undefined;

  async function record() {
    if (sending.current || disabledReason || !reason.trim()) return;
    sending.current = true;
    setPending(true);
    setError("");
    setRecorded(false);
    try {
      const response = await fetch(
        rank
          ? "/api/research/ranking-runs"
          : "/api/research/execution-pace-runs",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(rank ? { ranking_type: "PORTFOLIO" } : {}),
            actor: "LOCAL_USER",
            reason: reason.trim(),
            source: "web-portfolio",
          }),
        },
      );
      const result: unknown = await response.json();
      if (
        !response.ok ||
        !(rank
          ? isRankingRun(result)
          : isExecutionPaceRun(result) &&
            result.portfolio_id === overview.portfolio.id)
      ) {
        throw new Error("The result could not be verified.");
      }
      onRecorded();
      setRecorded(true);
    } catch {
      setError(
        `${label} could not be verified. Check the latest run before retrying.`,
      );
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return (
    <details className="space-y-3 rounded-xl border bg-card p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        Record a new analytical review
      </summary>
      <ReviewAction
        title={label}
        description={
          rank
            ? "Record incremental-capital priorities from current inputs."
            : "Record timing against the current holdings and accepted targets."
        }
        label={rank ? "Run reason" : "Review rationale"}
        reason={reason}
        onReason={setReason}
        pending={pending}
        error={error}
        onSubmit={() => void record()}
        buttonLabel={`Record ${label}`}
        disabled={disabledReason !== undefined}
        disabledReason={disabledReason}
      />
      {recorded && (
        <p role="status" className="text-sm text-positive">
          {label} recorded.
        </p>
      )}
    </details>
  );
}
