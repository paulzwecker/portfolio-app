"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshAction } from "@/components/app/refresh-action";
import { useResearch } from "@/hooks/use-research";
import {
  isPortfolioMarketRefresh,
  isPortfolioMarketRefreshReceipt,
  type OperationalJobRequest,
  type PortfolioMarketRefresh,
} from "@/lib/domain-contracts";
import { marketDate } from "@/lib/display";

function isActive(job: OperationalJobRequest | null | undefined) {
  return job?.status === "QUEUED" || job?.status === "RUNNING";
}

function pollInterval(data: PortfolioMarketRefresh | undefined) {
  return isActive(data?.latest) ? 3000 : 0;
}

function statusMessage(job: OperationalJobRequest) {
  switch (job.status) {
    case "QUEUED":
      return job.next_attempt_at
        ? "Waiting for another market refresh."
        : "Refresh queued.";
    case "RUNNING":
      return "Refreshing prices and FX…";
    case "SUCCEEDED": {
      const session = job.attempts.at(-1)?.result?.close_date;
      return typeof session === "string"
        ? `Refresh complete for ${marketDate(session)}.`
        : "Refresh complete.";
    }
    case "PARTIAL":
      return "Refresh incomplete. Some inputs are still missing.";
    default:
      return "Refresh could not complete.";
  }
}

export function PortfolioMarketRefreshAction({
  portfolioId,
}: {
  portfolioId: string;
}) {
  const path = `portfolios/${portfolioId}/market-refresh`;
  const validate = useCallback(
    (value: unknown): value is PortfolioMarketRefresh =>
      isPortfolioMarketRefresh(value) && value.portfolio_id === portfolioId,
    [portfolioId],
  );
  const { data, error, retry } = useResearch(path, validate, pollInterval);
  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitting = useRef(false);
  const watching = useRef<string | null>(null);
  const job = data?.latest;
  const active = isActive(job);
  const canResume = data?.can_resume === true;

  useEffect(() => {
    if (!job) return;
    if (isActive(job)) {
      watching.current = job.id;
    } else if (watching.current === job.id) {
      watching.current = null;
      window.dispatchEvent(new Event("portfolio:data-refreshed"));
    }
  }, [job]);

  async function refresh() {
    if (error) {
      retry();
      return;
    }
    if (!data?.available || submitting.current || (active && !canResume))
      return;
    submitting.current = true;
    setPending(true);
    setSubmitError(null);
    try {
      const response = await fetch(`/api/research/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(35_000),
      });
      const receipt: unknown = await response.json();
      if (
        !response.ok ||
        !isPortfolioMarketRefreshReceipt(receipt, portfolioId)
      )
        throw new Error("Missing verified refresh receipt");
      if (isActive(receipt)) watching.current = receipt.id;
      else window.dispatchEvent(new Event("portfolio:data-refreshed"));
    } catch {
      setSubmitError(
        "Could not confirm the refresh request. Check the latest status.",
      );
    } finally {
      submitting.current = false;
      setPending(false);
      retry();
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1 sm:items-end">
      <RefreshAction
        pending={pending}
        disabled={!error && (!data?.available || (active && !canResume))}
        onClick={() => void refresh()}
      >
        {error
          ? "Check refresh status"
          : canResume
            ? "Resume refresh"
            : "Refresh prices & FX"}
      </RefreshAction>
      <p className="text-xs text-muted-foreground" role="status">
        {error
          ? "Refresh status unavailable."
          : (submitError ??
            (job
              ? statusMessage(job)
              : data && !data.available
                ? "Manual refresh unavailable."
                : null))}
      </p>
    </div>
  );
}
