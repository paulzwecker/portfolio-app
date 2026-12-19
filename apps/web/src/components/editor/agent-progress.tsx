"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { AgentStage } from "@/lib/agent-progress";

export function AgentProgress({
  started,
  review = false,
  compare = false,
  deep = false,
  stage,
  finished = 0,
}: {
  started?: number;
  review?: boolean;
  compare?: boolean;
  deep?: boolean;
  stage?: AgentStage;
  finished?: number;
}) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = started ?? performance.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((performance.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [started]);
  const title =
    stage === "checking"
      ? "Checking the latest version…"
      : compare
        ? "Comparing three models…"
        : review
          ? "Checking evidence…"
          : stage === "generating"
            ? "Waiting for the agent’s reply…"
            : "Reviewing your draft…";
  const hint =
    stage === "checking"
      ? "Confirming the source is still current."
      : seconds >= 180
        ? "Still waiting. Keep this window open for the result."
        : seconds >= 45
          ? "Longer analyses can take a few minutes. No need to resend."
          : deep || compare
            ? "This can take up to four minutes."
            : review
              ? "Your question is being reviewed."
              : "Your draft stays unchanged until you apply edits.";

  return (
    <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
      <LoaderCircle
        aria-hidden
        size={16}
        className="mt-0.5 shrink-0 text-primary motion-safe:animate-spin"
      />
      <div role="status" aria-atomic="true" className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {compare && (
          <p className="text-xs text-primary">{finished} of 3 calls finished</p>
        )}
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      </div>
      <span aria-hidden className="text-xs tabular-nums text-muted-foreground">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>
    </div>
  );
}
