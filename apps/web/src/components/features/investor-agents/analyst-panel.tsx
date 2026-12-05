"use client";

import { useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import { dateTime } from "@/lib/display";
import type {
  AnalysisHistory,
  AnalysisRun,
  RunSummary,
} from "@/lib/investor-agents";

function triggerLabel(trigger: RunSummary["trigger"]) {
  return trigger === "MANUAL" ? "Requested in app" : "Inputs changed";
}

type Props<R> = {
  title: string;
  action: string;
  question: string;
  path: string;
  validate: (v: unknown) => v is AnalysisHistory<R>;
  matchesResult?: (result: R) => boolean;
  detailsLink?: { href: string; label: string };
  children: (run: AnalysisRun<R>, previous: AnalysisRun<R> | null) => ReactNode;
};

export function AnalystPanel<R>({
  title,
  action,
  question,
  path,
  validate,
  matchesResult,
  detailsLink,
  children,
}: Props<R>) {
  const state = useResearch(path, validate, 60_000);
  const [submitted, setSubmitted] = useState<AnalysisHistory<R> | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const sending = useRef(false);
  const subject = path.split("/")[1];
  const saved = submitted?.subject_id === subject ? submitted : null;
  const read = state.data?.subject_id === subject ? state.data : null;
  const data =
    saved?.latest &&
    (!read?.latest ||
      Date.parse(saved.latest.completed_at) >
        Date.parse(read.latest.completed_at))
      ? saved
      : (read ?? saved);
  const latest = data?.latest;
  const compactResultMatches =
    latest && (!matchesResult || matchesResult(latest.result));

  async function run() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/research/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403)
          throw new Error("Sign in with reviewer access to run this analysis.");
        if (response.status === 409)
          throw new Error(
            "Another analysis is in progress. Refresh the run history in a moment.",
          );
        throw new Error(
          "The analysis could not be confirmed. Refresh the run history before trying again.",
        );
      }
      const result: unknown = await response.json();
      if (
        !validate(result) ||
        result.subject_id !== subject ||
        !result.latest ||
        (matchesResult && !matchesResult(result.latest.result))
      )
        throw new Error(
          "The completed run could not be verified. Refresh the run history.",
        );
      setSubmitted(result);
      setNotice(
        result.disposition === "UNCHANGED"
          ? "Already up to date. The last run used the same inputs."
          : "Analysis complete.",
      );
    } catch (e) {
      setError(
        e instanceof Error &&
          !(e instanceof TypeError || e instanceof SyntaxError)
          ? e.message
          : "The analysis could not be confirmed. Refresh the run history before trying again.",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={title}
      className={
        detailsLink
          ? "min-w-0 space-y-2 border-t pt-3"
          : "min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5"
      }
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            className={
              detailsLink
                ? "text-sm font-semibold"
                : "text-xl font-semibold tracking-tight"
            }
          >
            {title}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{question}</p>
        </div>
        <Button
          type="button"
          variant={detailsLink ? "outline" : "default"}
          disabled={busy || (!data && !state.error)}
          onClick={run}
        >
          <RefreshCw
            className={
              busy ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"
            }
            aria-hidden="true"
          />
          {busy ? "Analyzing…" : action}
        </Button>
      </header>
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <p>{error}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={state.retry}
          >
            Refresh history
          </Button>
        </div>
      )}
      {(!data || state.error) && (
        <PendingOrError error={state.error} retry={state.retry} />
      )}
      {!detailsLink && data && !latest && (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No analysis has been recorded yet. The first run enrolls this analysis
          for updates when inputs change.
        </p>
      )}
      {detailsLink && latest && (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {compactResultMatches ? (
            <>
              <span>Last run {dateTime(latest.completed_at)}</span>
              <a
                className="font-medium text-primary underline-offset-4 hover:underline"
                href={detailsLink.href}
              >
                {detailsLink.label}
              </a>
            </>
          ) : (
            "The saved analysis does not match the selected listing."
          )}
        </p>
      )}
      {!detailsLink && latest && (
        <>
          <p className="border-t pt-3 text-xs text-muted-foreground">
            Last run {dateTime(latest.completed_at)} ·{" "}
            {triggerLabel(latest.trigger)}
          </p>
          {children(latest, data?.previous ?? null)}
          {data && data.history.length > 0 && (
            <details className="border-t pt-3 text-sm">
              <summary className="cursor-pointer font-semibold">
                Run history
              </summary>
              <ol className="mt-2 max-h-56 divide-y overflow-y-auto">
                {data.history.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap justify-between gap-2 py-2"
                  >
                    <time dateTime={row.completed_at}>
                      {dateTime(row.completed_at)}
                    </time>
                    <span className="text-muted-foreground">
                      {triggerLabel(row.trigger)}
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}
    </section>
  );
}
