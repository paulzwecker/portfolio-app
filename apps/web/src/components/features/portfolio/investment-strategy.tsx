"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Compass, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { isPortfolios } from "@/lib/domain-contracts";
import { dateTime } from "@/lib/display";
import {
  isStrategyHistory,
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
  return (
    <dl className="divide-y text-sm [overflow-wrap:anywhere]">
      {focus.map((k) => (
        <div
          key={k}
          className="grid gap-1 py-3 last:pb-0 sm:grid-cols-[minmax(7rem,24%)_1fr] sm:gap-4"
        >
          <dt className="font-medium">{ruleLabels[k]}</dt>
          <dd className="whitespace-pre-wrap leading-6 text-muted-foreground">
            {r.rules[k]}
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
  const [template, setTemplate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const current = history.revisions[0];
  const viewed = version
    ? history.revisions.find((r) => r.version === version)
    : current;
  const base = current?.version ?? 0;
  const defaults = current?.rules ?? (template ? example : undefined);
  function start(sample = false) {
    setTemplate(sample);
    setEditing(true);
    setSaved(false);
    setError("");
    setVersion(0);
  }
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = Object.fromEntries(data);
    const { reason, horizon_years, ...rules } = fields;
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
            reason,
            rules: { ...rules, horizon_years: Number(horizon_years) },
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
          "Change at least one rule and fill in all fields, including the reason.",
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
      className="mx-auto max-w-4xl space-y-4"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Investment strategy</h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Guide research and model reviews. Holdings, rankings and target
            weights stay unchanged.
          </p>
        </div>
        {!editing && current && (
          <Button variant="outline" onClick={() => start()}>
            <Pencil />
            Edit current strategy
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
      {!editing && !current && (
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
      {editing ? (
        <form onSubmit={publish} className={card}>
          <fieldset
            disabled={busy}
            className="min-w-0 space-y-4 text-sm font-medium"
          >
            <legend className="mb-3 text-primary">
              {template
                ? "Growth example · editable draft"
                : "Draft · v" + (base + 1)}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Horizon (years)
                <input
                  className={input}
                  name="horizon_years"
                  type="number"
                  min={1}
                  max={100}
                  required
                  defaultValue={defaults?.horizon_years}
                />
              </label>
              <label>
                Return target (% p.a.)
                <input
                  className={input}
                  name="annual_return_pct"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  required
                  defaultValue={defaults?.annual_return_pct}
                />
              </label>
            </div>
            {ruleNames.map((k) => (
              <label key={k} className="block">
                {ruleLabels[k]}
                <textarea
                  className={input}
                  required
                  maxLength={1200}
                  name={k}
                  rows={3}
                  defaultValue={defaults?.[k]}
                />
              </label>
            ))}
            <label className="block">
              Reason for this version
              <textarea
                className={input}
                required
                maxLength={400}
                name="reason"
                rows={2}
              />
            </label>
            <p className="text-xs font-normal leading-5 text-muted-foreground">
              The rules are shared with research agents and the review chat.
              Each published version stays in history.
            </p>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">
                {busy ? "Publishing…" : "Publish strategy v" + (base + 1)}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
            </div>
          </fieldset>
        </form>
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
              <div className="flex gap-6">
                <div>
                  <p className="text-xs text-muted-foreground">Horizon</p>
                  <strong className="text-lg tabular-nums">
                    {viewed.rules.horizon_years} years
                  </strong>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Return target</p>
                  <strong className="text-lg tabular-nums">
                    {viewed.rules.annual_return_pct}% p.a.
                  </strong>
                </div>
              </div>
            </div>
            <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere]">
              {viewed.reason}
            </p>
            <Rules revision={viewed} />
          </div>
        )
      )}
    </section>
  );
}
