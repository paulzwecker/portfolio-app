"use client";

import { StrategyCollaboration, AgentEdits } from "./strategy-collaboration";
import { checkpoint, type StrategyDraft } from "./strategy-draft";
import { DocumentChanges } from "@/components/editor/document-changes";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Compass, Pencil } from "lucide-react";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { MarkdownDocument } from "@/components/editor/markdown-document";
import { usePortfolioSession } from "./portfolio-session";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { isPortfolios } from "@/lib/domain-contracts";
import { dateTime } from "@/lib/display";
import {
  isStrategyHistory,
  strategyMarkdown,
  maxStrategyLength,
  ruleLabels,
  ruleNames,
  type Mandate,
  type Rule,
  type StrategyHistory,
} from "@/lib/strategy";

const example: Mandate["rules"] = {
  horizon_years: 10,
  annual_return_pct: "15",
  screening:
    "Look for businesses that can grow owner value per share by 15% annually, including sustainable dividends. Exclude multiple expansion and avoid counting buybacks twice.",
  quality:
    "Assess incremental returns and reinvestment opportunities (30% each), cash generation and capital allocation (20% each).",
  durability:
    "Evaluate the moat, relevance, disruption, reinvestment runway and adaptability over ten years. Normally require at least 3.5 out of 5 for a strategic position.",
  valuation:
    "Start from consensus and explain differences with evidence in bear, base and bull cases. Compare expected returns on the same basis after quality checks. Use valuation to guide timing.",
  pipeline:
    "Prioritize candidates that pass the business and growth tests. Record a reason and a measurable trigger for deferred ideas. Require a thesis, counterargument and model before promotion to the watchlist.",
  risk: "Check leverage and shared exposures. Document any exception, the evidence behind it, a smaller size and what would invalidate the thesis.",
  sizing:
    "Reserve 8–10% core weights for exceptional quality and durability. Limit high-risk positions. Reassess the thesis and after-tax alternatives before trimming an overweight holding.",
};
const input =
  "mt-1 block w-full min-w-0 rounded-lg border bg-background p-2.5 text-base font-normal leading-6 focus-visible:outline-2 focus-visible:outline-ring sm:text-sm";
const card = "rounded-xl border bg-card p-4 sm:p-5 space-y-4";
const strategyLink = (id: string) =>
  "/portfolio/overview?portfolio=" + id + "#portfolio-strategy";

function Rules({
  revision: r,
  focus = ruleNames,
}: {
  revision: Mandate;
  focus?: Rule[];
}) {
  const rules = r.rules;
  if ("markdown" in rules)
    return (
      <div className="pt-3">
        <MarkdownDocument value={rules.markdown} />
      </div>
    );
  return (
    <dl className="divide-y text-sm [overflow-wrap:anywhere]">
      {focus.map((k) => (
        <div
          key={k}
          className="grid gap-1 py-3 last:pb-0 sm:grid-cols-[minmax(7rem,24%)_1fr] sm:gap-4"
        >
          <dt className="font-medium">{ruleLabels[k]}</dt>
          <dd className="whitespace-pre-wrap leading-6 text-muted-foreground">
            {rules[k]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function StrategySummary({
  revision: r,
  focus,
  caption = "Investment strategy",
}: {
  revision: Mandate;
  focus?: Rule[];
  caption?: string;
}) {
  return (
    <details className="rounded-lg border bg-card px-3 py-2 text-sm">
      <summary className="cursor-pointer py-1 font-medium">
        {caption} · v{r.version}{" "}
        <span className="ml-1 inline-block text-xs font-normal text-muted-foreground">
          {r.rules.horizon_years} years · {r.rules.annual_return_pct}% p.a.
          {"markdown" in r.rules &&
            r.rules.max_position_pct &&
            " · Max position " + r.rules.max_position_pct + "%"}
        </span>
      </summary>
      <Rules revision={r} focus={focus} />
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{dateTime(r.recorded_at)}</span>
        <Link
          className="text-primary underline"
          href={strategyLink(r.portfolio_id)}
        >
          Strategy & history
        </Link>
      </div>
    </details>
  );
}

const focusRules: Record<string, Rule[]> = {
  selection: ["screening", "quality", "durability", "pipeline"],
  analysis: ["quality", "durability", "valuation", "risk"],
  allocation: ["sizing", "risk", "valuation"],
};
export function StrategyContext({
  portfolio,
  focus,
}: {
  portfolio: string;
  focus: "selection" | "analysis" | "allocation";
}) {
  const state = useResearch(
    "portfolios/" + portfolio + "/strategy",
    isStrategyHistory,
  );
  if (!state.data)
    return state.error ? (
      <p className="text-xs text-muted-foreground">
        Strategy unavailable.{" "}
        <button className="underline" onClick={state.retry}>
          Retry
        </button>
      </p>
    ) : null;
  const r = state.data.revisions[0];
  if (state.data.portfolio_id !== portfolio) return null;
  return r ? (
    <StrategySummary revision={r} focus={focusRules[focus]} />
  ) : (
    <Link
      className="inline-flex min-h-9 items-center gap-2 text-sm text-primary hover:underline"
      href={strategyLink(portfolio)}
    >
      <Compass size={16} />
      Define investment strategy
    </Link>
  );
}

export function ScreeningStrategy({ portfolio }: { portfolio?: string }) {
  const { data } = useResearch("portfolios", isPortfolios);
  const [selected, setSelected] = useState(portfolio ?? "");
  if (!data?.length) return null;
  const id = selected
    ? data.find((p) => p.id === selected)?.id
    : data.length === 1
      ? data[0].id
      : undefined;
  return (
    <div className="mb-3 space-y-2">
      {(data.length > 1 || !id) && (
        <select
          aria-label="Strategy portfolio"
          className="max-w-full rounded-lg border bg-card p-2 text-sm"
          value={id ?? ""}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Choose portfolio strategy</option>
          {data.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {id && <StrategyContext key={id} portfolio={id} focus="selection" />}
    </div>
  );
}

export function InvestmentStrategy({ portfolio }: { portfolio: string }) {
  const state = useResearch(
    "portfolios/" + portfolio + "/strategy",
    isStrategyHistory,
  );
  if (!state.data)
    return <PendingOrError error={state.error} retry={state.retry} />;
  if (state.data.portfolio_id !== portfolio)
    return <p role="alert">Portfolio mismatch. Reload this page.</p>;
  return <StrategyEditor initial={state.data} />;
}

function StrategyEditor({ initial }: { initial: StrategyHistory }) {
  const [history, setHistory] = useState(initial);
  const requested = Number(useSearchParams().get("strategyVersion"));
  const [version, setVersion] = useState(requested);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = usePortfolioSession<StrategyDraft | null>(
    "portfolio:strategy:draft:" + initial.portfolio_id,
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const current = history.revisions[0];
  const viewed = version
    ? history.revisions.find((r) => r.version === version)
    : current;
  const base = current?.version ?? 0;
  const previous =
    viewed && history.revisions.find((r) => r.version === viewed.version - 1);
  const stale = draft !== null && draft.base !== base;
  function start(sample = false) {
    const defaults = current?.rules ?? (sample ? example : undefined);
    if (!draft)
      setDraft(
        checkpoint({
          base,
          horizon: defaults ? String(defaults.horizon_years) : "",
          requiredReturn: defaults?.annual_return_pct ?? "",
          cap:
            defaults && "max_position_pct" in defaults
              ? (defaults.max_position_pct ?? "")
              : "",
          markdown: defaults ? strategyMarkdown(defaults) : "",
          reason: "",
        }),
      );
    else if (!draft.versions?.length) setDraft(checkpoint(draft));
    setEditing(true);
    setSaved(false);
    setError("");
    setVersion(0);
  }
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy || stale) return;
    if (
      !draft.markdown.trim() ||
      draft.markdown.length > maxStrategyLength ||
      !draft.reason.trim()
    ) {
      setError(
        "Enter a strategy of up to 24,000 characters and a reason for this version.",
      );
      return;
    }
    const rules = {
      horizon_years: Number(draft.horizon),
      annual_return_pct: draft.requiredReturn,
      max_position_pct: draft.cap || null,
      markdown: draft.markdown,
    };
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/research/portfolios/" + initial.portfolio_id + "/strategy",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base_version: base,
            reason: draft.reason,
            ...(draft.accepted?.length ? { agent_edits: draft.accepted } : {}),
            rules,
          }),
        },
      );
      if (response.status === 409) {
        setError(
          "A newer strategy was saved. Your text is still here. Copy your changes before reloading.",
        );
        return;
      }
      if (response.status === 422) {
        setError(
          "Check the parameters and document. A new version needs at least one change.",
        );
        return;
      }
      const value: unknown = await response.json();
      if (
        !response.ok ||
        !isStrategyHistory(value) ||
        value.portfolio_id !== initial.portfolio_id ||
        value.revisions[0]?.version !== base + 1
      )
        throw Error();
      setHistory(value);
      setDraft(null);
      setVersion(0);
      setEditing(false);
      setSaved(true);
    } catch {
      setError(
        "Could not verify publication. Check strategy history before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Investment strategy"
      className={editing ? "min-w-0 space-y-4" : "mx-auto max-w-4xl space-y-4"}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Investment strategy</h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Guide research and model reviews. Holdings, rankings and target
            weights stay unchanged.
          </p>
        </div>
        {!editing && (current || draft) && (
          <Button variant="outline" onClick={() => start()}>
            <Pencil />
            {draft ? "Resume draft" : "Edit current strategy"}
          </Button>
        )}
      </header>
      {saved && (
        <p role="status" className="text-sm text-positive">
          Strategy v{base} is active for new reviews.
        </p>
      )}
      {!editing && current && !viewed && (
        <p role="alert">
          This version is unavailable.{" "}
          <button className="underline" onClick={() => setVersion(0)}>
            Show current strategy
          </button>
        </p>
      )}
      {!editing && !current && !draft && (
        <div className={card}>
          <Compass className="text-primary" />
          <h3 className="font-semibold">Set your investment criteria</h3>
          <p className="max-w-prose text-sm text-muted-foreground">
            Start with a blank mandate or review a concentrated growth example.
            It only takes effect when you publish it.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => start(true)}>Review growth example</Button>
            <Button variant="outline" onClick={() => start()}>
              Start blank
            </Button>
          </div>
        </div>
      )}
      {editing && draft ? (
        <StrategyCollaboration
          draft={draft}
          setDraft={setDraft}
          portfolio={initial.portfolio_id}
          available={history.agent_available === true}
          busy={busy}
          stale={stale}
        >
          <form onSubmit={publish} className={card}>
            <fieldset
              disabled={busy}
              className="min-w-0 space-y-4 text-sm font-medium"
            >
              <legend className="mb-3 text-primary">
                Draft · v{draft.base + 1}
              </legend>
              <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-3">
                <label>
                  Horizon (years)
                  <input
                    className={input}
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={draft.horizon}
                    onChange={(e) =>
                      setDraft({ ...draft, horizon: e.target.value })
                    }
                  />
                </label>
                <label>
                  Required return
                  <span className="relative block">
                    <input
                      className={input + " pr-16"}
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      required
                      aria-label="Required return (% p.a.)"
                      value={draft.requiredReturn}
                      onChange={(e) =>
                        setDraft({ ...draft, requiredReturn: e.target.value })
                      }
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-normal text-muted-foreground"
                    >
                      % p.a.
                    </span>
                  </span>
                </label>
                <label className="col-span-2 md:col-span-1">
                  Max position (%){" "}
                  <span className="font-normal text-muted-foreground">
                    Optional
                  </span>
                  <input
                    className={input}
                    type="number"
                    min="0.01"
                    max={100}
                    step="0.01"
                    placeholder="No limit specified"
                    value={draft.cap}
                    onChange={(e) =>
                      setDraft({ ...draft, cap: e.target.value })
                    }
                  />
                </label>
              </div>
              <MarkdownEditor
                label="Strategy document"
                value={draft.markdown}
                onChange={(markdown) =>
                  setDraft((prev) => (prev ? { ...prev, markdown } : prev))
                }
                disabled={busy}
                maxLength={maxStrategyLength}
              />
              <label className="block">
                Reason for this version
                <input
                  className={input}
                  required
                  maxLength={400}
                  value={draft.reason}
                  onChange={(e) =>
                    setDraft({ ...draft, reason: e.target.value })
                  }
                />
              </label>
              <p className="text-xs font-normal leading-5 text-muted-foreground">
                Draft saved in this tab. Research and reviews use only published
                versions.
              </p>
              {!!draft.accepted?.length && (
                <div className="space-y-2 font-normal">
                  <AgentEdits edits={draft.accepted} />
                  <p className="text-xs leading-5 text-muted-foreground">
                    Publishing includes the original and revised excerpts of
                    every accepted edit, even if later undone. The conversation
                    stays out of the published version.
                  </p>
                </div>
              )}
              {(error || stale) && (
                <p role="alert" className="text-destructive">
                  {stale
                    ? "A newer strategy was published. Copy your changes before discarding this draft and editing the current version."
                    : error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  disabled={stale || draft.markdown.length > maxStrategyLength}
                >
                  {busy ? "Publishing…" : "Publish strategy v" + (base + 1)}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(false)}
                >
                  Close draft
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    if (window.confirm("Discard your unpublished draft?")) {
                      setDraft(null);
                      setEditing(false);
                    }
                  }}
                >
                  Discard draft
                </Button>
              </div>
            </fieldset>
          </form>
        </StrategyCollaboration>
      ) : (
        viewed && (
          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="min-w-0 max-w-full text-sm font-medium">
                Version history
                <select
                  aria-label="Version history"
                  className={input}
                  value={viewed.version}
                  onChange={(e) => {
                    setVersion(Number(e.target.value));
                    setSaved(false);
                  }}
                >
                  {history.revisions.map((r) => (
                    <option key={r.version} value={r.version}>
                      v{r.version} ·{" "}
                      {r.version === base ? "Current" : "Historical"} ·{" "}
                      {dateTime(r.recorded_at)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-6">
                <div>
                  <p className="text-xs text-muted-foreground">Horizon</p>
                  <strong className="text-lg tabular-nums">
                    {viewed.rules.horizon_years} years
                  </strong>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Required return
                  </p>
                  <strong className="text-lg tabular-nums">
                    {viewed.rules.annual_return_pct}% p.a.
                  </strong>
                </div>
                {"markdown" in viewed.rules &&
                  viewed.rules.max_position_pct && (
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Max position
                      </p>
                      <strong className="text-lg tabular-nums">
                        {viewed.rules.max_position_pct}%
                      </strong>
                    </div>
                  )}
              </div>
            </div>
            <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere]">
              {viewed.reason}
            </p>
            <AgentEdits edits={history.agent_edits?.[viewed.version] ?? []} />
            {previous &&
              strategyMarkdown(previous.rules) !==
                strategyMarkdown(viewed.rules) && (
                <details className="rounded-lg border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">
                    Document changes since v{previous.version}
                  </summary>
                  <DocumentChanges
                    before={strategyMarkdown(previous.rules)}
                    after={strategyMarkdown(viewed.rules)}
                  />
                </details>
              )}
            <Rules revision={viewed} />
          </div>
        )
      )}
    </section>
  );
}
