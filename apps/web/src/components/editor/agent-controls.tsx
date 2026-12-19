"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { components } from "@portfolio/contracts";
import { applyEdits } from "@/lib/strategy";
import { Button } from "@/components/ui/button";
import { MarkdownDocument } from "./markdown-document";
import { DocumentChanges } from "./document-changes";

type Receipt = components["schemas"]["AgentReceipt"];
export type Profile = Receipt["profile"];
export type Variant = components["schemas"]["PaperVariant"];
const profiles = {
  auto: "Auto",
  quick: "Quick",
  standard: "Standard",
  deep: "Deep",
};

export function AgentSelector({
  value,
  onChange,
  disabled,
}: {
  value: Profile;
  onChange: (v: Profile) => void;
  disabled: boolean;
}) {
  return (
    <select
      aria-label="Agent profile"
      className="min-w-0 max-w-full rounded-lg border bg-background px-2 py-1 text-xs font-medium text-foreground hover:border-primary focus-visible:ring-2 focus-visible:ring-primary"
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value as Profile)}
    >
      {Object.entries(profiles).map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function AgentDetails({ agent }: { agent?: Receipt | null }) {
  if (!agent) return null;
  return (
    <details className="text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
      <summary className="cursor-pointer hover:text-foreground">
        {agent.model} ·{" "}
        {agent.reasoning ? agent.reasoning + " reasoning" : "default reasoning"}{" "}
        · {(agent.duration_ms / 1000).toFixed(1)}s
      </summary>
      <div className="mt-1 border-l-2 pl-3">
        {agent.comparison ? "Comparison" : profiles[agent.profile]} ·{" "}
        {agent.task.replaceAll("_", " ")}
        {agent.input_tokens != null && (
          <p>
            {agent.input_tokens.toLocaleString("en-US")} input tokens
            {agent.cached_tokens != null &&
              " · " + agent.cached_tokens + " cached"}
          </p>
        )}
        {agent.output_tokens != null && (
          <p>
            {agent.output_tokens.toLocaleString("en-US")} output tokens
            {agent.reasoning_tokens != null &&
              " · " + agent.reasoning_tokens + " reasoning"}
          </p>
        )}
        {agent.estimated_usd != null && (
          <p>Estimated cost · ${agent.estimated_usd.toFixed(5)} USD</p>
        )}
        <p>
          Policy {agent.policy_version} · Prompt {agent.prompt_version}
        </p>
      </div>
    </details>
  );
}

export function ModelComparison({
  rows,
  source,
  close,
  choose,
}: {
  rows: Variant[];
  source: string;
  close: () => void;
  choose: (row: Variant) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [changes, showChanges] = useState(false);
  const [index, select] = useState(0);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-label="Compare models"
      onCancel={close}
      className="m-auto w-[96vw] max-w-[108rem] rounded-2xl border bg-background text-foreground shadow-xl backdrop:bg-black/60"
    >
      <div className="flex h-[90dvh] flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
          <div>
            <h2 className="text-lg font-semibold">Compare models</h2>
            <p className="text-xs text-muted-foreground">
              Same draft, evidence and reasoning effort. Selecting a result
              opens its changes for review.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={changes}
              onClick={() => showChanges(!changes)}
            >
              {changes ? "Read papers" : "Show changes"}
            </Button>
            <Button size="sm" type="button" onClick={close}>
              Close
            </Button>
          </div>
        </header>
        <nav aria-label="Model results" className="flex gap-1 p-2 lg:hidden">
          {rows.map((r, i) => (
            <Button
              size="sm"
              key={r.profile}
              variant={index === i ? "secondary" : "ghost"}
              type="button"
              aria-pressed={index === i}
              onClick={() => select(i)}
            >
              {profiles[r.profile]}
            </Button>
          ))}
        </nav>
        <div className="grid min-h-0 flex-1 lg:grid-cols-3 lg:divide-x">
          {rows.map((r, i) => (
            <section
              key={r.profile}
              className={
                (i === index ? "flex" : "hidden") +
                " min-h-0 min-w-0 flex-col lg:flex"
              }
            >
              <header className="border-b bg-muted/30 p-4">
                <h3 className="font-semibold">{profiles[r.profile]}</h3>
                <AgentDetails agent={r.agent} />
              </header>
              <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 text-sm leading-6 [overflow-wrap:anywhere]">
                <p className="text-muted-foreground">{r.reply}</p>
                {!!r.edits.length &&
                  (changes ? (
                    r.edits.map((e, j) => <DocumentChanges {...e} key={j} />)
                  ) : (
                    <MarkdownDocument
                      value={applyEdits(source, r.edits) ?? ""}
                    />
                  ))}
              </div>
              <div className="border-t p-3">
                <Button
                  size="sm"
                  type="button"
                  disabled={r.failed || !r.edits.length}
                  onClick={() => choose(r)}
                >
                  Review this version
                </Button>
              </div>
            </section>
          ))}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
