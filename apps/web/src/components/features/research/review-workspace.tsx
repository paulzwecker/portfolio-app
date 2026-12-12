"use client";
import { useState } from "react";
import type { components } from "@portfolio/contracts";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import { formatCurrency, formatPercent } from "@/lib/display";
import {
  type EarningsInbox,
  type Workspace,
  isReviewWorkspace,
} from "@/lib/earnings-inbox";
import { ModelRevisionProposalReview } from "../modeling/model-revision-proposal-review";
import { ValuationComparison } from "./valuation-comparison";

type Props = {
  portfolio: string;
  row: EarningsInbox["rows"][number];
  close: () => void;
};
type Command = components["schemas"]["ReviewCommand"];
type Note = components["schemas"]["ReviewNote"];
const drivers: Record<string, string> = {
  revenue_growth: "Sales growth",
  ebit_margin: "EBIT margin",
  tax_rate: "Tax rate",
  da_to_revenue: "D&A / sales",
  capex_to_revenue: "Capex / sales",
  nwc_to_revenue: "NWC / sales",
  discount_rate: "Discount rate",
};
const labels = {
  reasoning: "Reasoning",
  counterargument: "Counterargument",
  falsifier: "What would change your mind?",
  next_check: "Next check",
};
const fields = Object.keys(labels) as (keyof Note)[];
const years = [1, 2, 3, 4, 5];
const panel = "min-w-0 rounded-xl border bg-card p-3 sm:p-4 space-y-3";
const input = "w-full rounded-md border bg-background p-2 text-sm";
function label(key: string) {
  const [scenario, driver, year] = key.split(".");
  return [scenario, drivers[driver], "Y" + year].join(" · ");
}
const pct = (v: string) => formatPercent(v, 3, "—");
function ratio(value: string) {
  const match = /^(-?)(\d{1,4})(?:[.,](\d{1,16}))?$/.exec(value.trim());
  if (!match) return null;
  const whole = match[2].padStart(3, "0");
  return (
    match[1] + whole.slice(0, -2) + "." + whole.slice(-2) + (match[3] ?? "")
  );
}

type Decision = { proposalId: string; version: number; revisionId: string };

export function ReviewWorkspace(props: Props) {
  const [decision, openDecision] = useState<Decision>();
  const { row, portfolio } = props;
  if (decision && row.company_id && row.model_id && row.assessment_id)
    return (
      <div className="space-y-3">
        <h2 className="text-center font-semibold">
          {row.company} · {row.period ?? row.title}
        </h2>
        <ModelRevisionProposalReview
          companyId={row.company_id}
          modelId={row.model_id}
          listingId={row.listing_id}
          workspace={{
            ...decision,
            assessmentId: row.assessment_id,
            portfolioId: portfolio,
            back: () => openDecision(undefined),
          }}
        />
      </div>
    );
  return <WorkspaceLoader {...props} openDecision={openDecision} />;
}

function WorkspaceLoader({
  portfolio,
  row,
  close,
  openDecision,
}: Props & { openDecision: (d: Decision) => void }) {
  const path =
    "portfolios/" +
    portfolio +
    "/earnings-inbox/workspaces/" +
    row.assessment_id;
  const { data, error, retry } = useResearch(path, isReviewWorkspace);
  if (!data)
    return (
      <div className={panel}>
        <Button onClick={close} variant="outline">
          Back to reports
        </Button>
        <p role="status">{error ?? "Loading model…"}</p>
        {error && <Button onClick={retry}>Retry</Button>}
      </div>
    );
  return (
    <WorkspaceEditor
      key={data.revision_id + ":" + data.history.at(-1)?.version}
      openDecision={openDecision}
      initial={data}
      row={row}
      close={close}
      reload={retry}
      path={path}
    />
  );
}

function WorkspaceEditor({
  initial,
  openDecision,
  row,
  close,
  reload,
  path,
}: {
  initial: Workspace;
  openDecision: (d: Decision) => void;
  row: Props["row"];
  close: () => void;
  reload: () => void;
  path: string;
}) {
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState("Discussion");
  const [scenario, setScenario] = useState("BASE");
  const [focus, setFocus] = useState<string[]>([]);
  const [editor, setEditor] = useState<{ key: string; value: string }>();
  const [message, setMessage] = useState("");
  const [note, setNote] = useState<Note>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState("");
  const [history, setHistory] = useState(false);
  const { accepted, draft, impact, revision_id } = data;
  const latest = data.history.at(-1);
  const count = Object.keys(draft).length;
  const entries = data.history
    .filter((t) => !filter || filter in t.changes || t.focus.includes(filter))
    .toReversed();
  const current = data.history.filter((t) => t.revision_id === revision_id);
  const locked = !!busy || data.blocked;
  const lastAnswer = current.findLast((t) => t.note)?.note;
  const lastAgent = current.findLast(
    (t) =>
      ["reset", "restore", "undo_agent"].includes(t.action) ||
      (t.action === "suggest" && Object.keys(t.changes).length > 0),
  );
  const canUndo =
    lastAgent?.action === "suggest" &&
    Object.keys(lastAgent.changes).some(
      (k) =>
        !current.some((t) => t.version > lastAgent.version && k in t.changes),
    );
  const editing = !!editor || !!note;
  const active =
    focus.findLast((k) => k.startsWith(scenario + ".")) ??
    scenario + ".revenue_growth.1";
  const values = { ...accepted, ...draft };
  const link =
    "/company/" +
    row.company_id +
    "?view=valuation&listing=" +
    row.listing_id +
    "&model=" +
    row.model_id +
    "&desk=reviews&proposal=";
  function prepare() {
    setNote(
      note ??
        lastAnswer ?? {
          reasoning: "",
          counterargument: "",
          falsifier: "",
          next_check: row.reopen_trigger ?? "",
        },
    );
    setTab("Impact");
  }
  async function save(action: Command["action"], args: Partial<Command> = {}) {
    if (locked) return;
    setBusy(
      action === "ask" || action === "suggest"
        ? "Checking evidence…"
        : "Saving and recalculating…",
    );
    setError("");
    try {
      const response = await fetch("/api/research/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revision_id,
          version: latest?.version ?? 0,
          action,
          message: "",
          ...args,
        } satisfies Command),
      });
      const next: unknown = await response.json();
      if (!response.ok) {
        const detail = (next as { detail?: unknown }).detail;
        setError(
          typeof detail === "string" ? detail : "Could not save your update.",
        );
        return;
      }
      if (
        !isReviewWorkspace(next) ||
        next.assessment_id !== data.assessment_id ||
        next.portfolio_id !== data.portfolio_id
      )
        throw Error();
      setData(next);
      setEditor(undefined);
      setNote(undefined);
      setFilter("");
      setHistory(false);
      if (action === "ask" || action === "suggest") setMessage("");
      if (action === "propose" || action === "retain") setTab("Discussion");
    } catch {
      setError("Could not verify the saved version. Reload before retrying.");
    } finally {
      setBusy("");
    }
  }
  return (
    <section
      id="earnings-inbox"
      aria-label="Model workspace"
      className="space-y-3 text-sm"
    >
      <header className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" disabled={!!busy} onClick={close}>
          ← Reports
        </Button>
        <div className="flex-1">
          <h2 className="font-semibold text-lg">{row.company}</h2>
          <a
            href={row.url!}
            target="_blank"
            rel="noreferrer"
            className="text-xs underline"
          >
            {row.period ?? row.title} · {row.published_at} ↗
          </a>
        </div>
        <span className="text-xs text-muted-foreground">
          Accepted r{data.revision_number} · Draft v{latest?.version ?? 0}
        </span>
        <Button disabled={locked || !!editor} size="sm" onClick={prepare}>
          Review{" "}
          {count
            ? count + (count === 1 ? " change" : " changes")
            : "assumptions"}
        </Button>
      </header>
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-primary/10 px-3 py-2 tabular-nums">
        <div>
          <p className="text-xs">Weighted fair value · {impact.currency}</p>
          <strong>
            {formatCurrency(impact.before.weighted, impact.currency)} →{" "}
            {formatCurrency(impact.after.weighted, impact.currency)}
          </strong>
        </div>
        <div>
          <p className="text-xs">Expected IRR</p>
          <strong>
            {impact.after.irr === null
              ? "Unavailable · " + impact.price_status
              : formatPercent(impact.before.irr, 2) +
                " → " +
                formatPercent(impact.after.irr, 2)}
          </strong>
        </div>
      </div>
      {row.historical_booking_review && (
        <p className="text-xs text-muted-foreground">
          Historical evidence · Current model scenario
        </p>
      )}
      {latest?.action === "retain" &&
        latest.revision_id === revision_id &&
        !data.blocked && (
          <p role="status">
            Unchanged assumptions recorded · v{latest.version}
          </p>
        )}
      {data.blocked && (
        <p role="alert">Evidence needs review. History is read-only.</p>
      )}
      {busy && (
        <p role="status" className="text-primary">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="underline" onClick={reload}>
            Reload
          </button>
        </p>
      )}
      {latest?.proposal_id && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
          <span>
            Proposal v{latest.version} ·{" "}
            {latest.revision_id === revision_id
              ? "Review and decision"
              : "Previous model revision"}
          </span>
          <Button
            size="sm"
            disabled={!!busy || editing}
            onClick={() =>
              openDecision({
                proposalId: latest.proposal_id!,
                version: latest.version,
                revisionId: latest.revision_id,
              })
            }
          >
            Open decision
          </Button>
        </div>
      )}
      <nav
        aria-label="Workspace views"
        className="grid grid-cols-3 gap-1 lg:hidden"
      >
        {["Discussion", "Assumptions", "Impact"].map((t) => (
          <Button
            size="sm"
            key={t}
            variant={tab === t ? "default" : "outline"}
            onClick={() => setTab(t)}
          >
            {t}
          </Button>
        ))}
      </nav>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,35fr)_minmax(0,65fr)]">
        <div
          className={panel + (tab === "Discussion" ? "" : " hidden lg:block")}
        >
          <div className="flex flex-wrap gap-2">
            {["Discussion", "History"].map((t) => (
              <Button
                key={t}
                size="sm"
                variant={history === (t === "History") ? "default" : "outline"}
                onClick={() => {
                  setFilter("");
                  setHistory(t === "History");
                }}
              >
                {t}
              </Button>
            ))}
          </div>
          {filter && (
            <button className="text-primary" onClick={() => setFilter("")}>
              {label(filter)} ×
            </button>
          )}
          {!history && (
            <>
              <div className="flex flex-wrap gap-1">
                {focus.map((k) => (
                  <button
                    key={k}
                    className="rounded bg-muted p-1 text-xs"
                    disabled={!!editor}
                    onClick={() => setFocus(focus.filter((a) => a !== k))}
                  >
                    {label(k)} ×
                  </button>
                ))}
              </div>
              <textarea
                aria-label="Question"
                maxLength={2000}
                className={input}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Challenge an assumption…"
                disabled={locked}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={
                    locked ||
                    editing ||
                    !message.trim() ||
                    !data.agent_available
                  }
                  onClick={() => save("ask", { focus, message })}
                >
                  Ask agent
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    locked ||
                    editing ||
                    !message.trim() ||
                    !focus.length ||
                    !data.agent_available
                  }
                  onClick={() => save("suggest", { focus, message })}
                >
                  Adjust selected ({focus.length})
                </Button>
              </div>
              {!data.agent_available ? (
                <p className="text-xs">
                  Agent unavailable · Manual edits still available
                </p>
              ) : (
                <button
                  className="text-xs text-primary underline"
                  onClick={() =>
                    setMessage(
                      "Could holiday timing explain the surprise? Test it against adjacent quarters. What evidence is missing?",
                    )
                  }
                >
                  Challenge seasonality
                </button>
              )}
              {latest?.action === "ask" &&
                !editing &&
                /^(das )?(passt|ready|looks good|agree|einverstanden)\b/i.test(
                  latest.message,
                ) && (
                  <Button size="sm" variant="outline" onClick={prepare}>
                    Review outcome
                  </Button>
                )}
            </>
          )}
          <TurnList
            key={(latest?.version ?? 0) + filter + history}
            entries={entries}
            latest={latest}
            history={history}
            row={row}
            link={link}
            revision_id={revision_id}
            locked={locked || editing}
            restore={(version) =>
              save("restore", {
                restore_version: version,
                message: "Restored v" + version,
              })
            }
          />
        </div>
        <div className="min-w-0 space-y-3">
          {note && (
            <form
              className={panel + (tab === "Impact" ? "" : " hidden lg:block")}
              onSubmit={(e) => {
                e.preventDefault();
                void save(count ? "propose" : "retain", {
                  note,
                  price_id: impact.price_id,
                });
              }}
            >
              <h3 className="font-semibold">
                Review draft v{latest?.version ?? 0} · Accepted model stays
                unchanged
              </h3>
              {Object.entries(draft).map(([k, v]) => (
                <p key={k}>
                  {label(k)} · {pct(accepted[k])} → {pct(v)}
                </p>
              ))}
              {fields.map((k) => (
                <label key={k} className="block text-xs">
                  {labels[k]}
                  <textarea
                    required
                    minLength={k === "reasoning" ? 5 : 3}
                    maxLength={k === "reasoning" ? 1200 : 600}
                    className={input}
                    value={note[k]}
                    onChange={(e) => setNote({ ...note, [k]: e.target.value })}
                  />
                </label>
              ))}
              <Button size="sm" type="submit" disabled={locked}>
                {count ? "Create proposal" : "Record unchanged"}
              </Button>{" "}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setNote(undefined)}
              >
                Back
              </Button>
            </form>
          )}
          <div
            className={
              panel + (tab === "Assumptions" ? "" : " hidden lg:block")
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              {["BEAR", "BASE", "BULL"].map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={s === scenario ? "default" : "outline"}
                  disabled={!!editor}
                  onClick={() => setScenario(s)}
                >
                  {s}
                </Button>
              ))}
              <button
                className="ml-auto text-xs underline"
                disabled={!focus.length}
                onClick={() => {
                  setTab("Discussion");
                  setHistory(false);
                }}
              >
                Discuss selection ({focus.length})
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Select cells to discuss · Edit one at a time · All values in %
            </p>
            <table className="w-full table-fixed text-xs tabular-nums">
              <thead>
                <tr>
                  <th className="w-[28%] text-left">Driver</th>
                  {years.map((n) => (
                    <th key={n}>Y{n}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {Object.entries(drivers).map(([d, title]) => (
                  <tr key={d}>
                    <th className="text-left font-medium">{title}</th>
                    {years.map((n) => {
                      const k = scenario + "." + d + "." + n;
                      const selected = focus.includes(k);
                      return (
                        <td key={k}>
                          <button
                            className={
                              "min-h-10 w-full rounded text-[11px] sm:text-xs " +
                              (selected
                                ? "ring-2 ring-inset ring-primary "
                                : " ") +
                              (k in draft
                                ? "bg-primary/10 font-bold text-primary"
                                : "hover:bg-muted")
                            }
                            aria-pressed={selected}
                            aria-label={label(k)}
                            disabled={
                              !!editor || (!selected && focus.length >= 15)
                            }
                            onClick={() =>
                              setFocus(
                                selected
                                  ? focus.filter((a) => a !== k)
                                  : [...focus, k],
                              )
                            }
                          >
                            {pct(values[k]).replace("%", "")}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center gap-2 border-t pt-2">
              <strong className="text-xs">
                {label(active)} · {pct(accepted[active])} →{" "}
                {pct(values[active])}
              </strong>
              {editor ? (
                <form
                  className="flex flex-wrap items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = ratio(editor.value);
                    if (value)
                      void save("edit", { changes: { [editor.key]: value } });
                  }}
                >
                  <input
                    aria-label="Draft percent"
                    className="w-24 rounded border bg-background p-1"
                    inputMode="decimal"
                    value={editor.value}
                    onChange={(e) =>
                      setEditor({ ...editor, value: e.target.value })
                    }
                  />
                  %
                  <Button size="sm" disabled={locked || !ratio(editor.value)}>
                    Save
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    variant="ghost"
                    onClick={() => setEditor(undefined)}
                  >
                    Cancel
                  </Button>
                </form>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={locked || editing}
                  onClick={() =>
                    setEditor({
                      key: active,
                      value: percentInput(values[active]),
                    })
                  }
                >
                  Edit
                </Button>
              )}
              <button
                className="text-xs underline"
                onClick={() => {
                  setTab("Discussion");
                  setFilter(active);
                  setHistory(true);
                }}
              >
                Cell history
              </button>
              {active in draft && (
                <button
                  className="text-xs underline"
                  disabled={locked || editing}
                  onClick={() =>
                    save("edit", { changes: { [active]: accepted[active] } })
                  }
                >
                  Reset cell
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <button
                className="underline disabled:opacity-40"
                disabled={locked || editing || !canUndo}
                onClick={() => save("undo_agent")}
              >
                Undo agent edit
              </button>
              <button
                className="underline disabled:opacity-40"
                disabled={!count || locked || editing}
                onClick={() => save("reset")}
              >
                Reset draft
              </button>
              <button
                className="underline"
                onClick={() => setFocus([])}
                disabled={!!editor}
              >
                Clear selection
              </button>
            </div>
            <DriverChart active={active} accepted={accepted} values={values} />
          </div>
          <div className={panel + (tab === "Impact" ? "" : " hidden lg:block")}>
            <ValuationComparison impact={impact} />
          </div>
        </div>
      </div>
    </section>
  );
}

function percentInput(raw: string) {
  const [whole, fraction = ""] = raw.split(".");
  const digits = fraction.padEnd(2, "0");
  const decimal = digits.slice(2).replace(/0+$/, "");
  return (
    (whole + digits.slice(0, 2)).replace(/^(-?)0+(?=\d)/, "$1") +
    (decimal ? "." + decimal : "")
  );
}

function DriverChart({
  active,
  accepted,
  values,
}: {
  active: string;
  accepted: Workspace["accepted"];
  values: Workspace["accepted"];
}) {
  const [series, driver] = active.split(".");
  const trend = years.map((y) => series + "." + driver + "." + y);
  const points = trend.flatMap((k) => [Number(accepted[k]), Number(values[k])]);
  const low = Math.min(...points),
    high = Math.max(...points);
  const y = (v: string) =>
    high === low ? 40 : 70 - (60 * (Number(v) - low)) / (high - low);
  return (
    <>
      {" "}
      <div className="flex flex-wrap justify-between text-xs">
        <span>
          {series} · {drivers[driver]}
        </span>
        <span>
          ┄ Accepted　<span className="text-primary">━ Draft</span>
        </span>
      </div>
      <svg
        role="img"
        aria-label="Accepted and draft by forecast year"
        viewBox="0 0 360 94"
        className="w-full"
      >
        {[accepted, values].map((set, i) => (
          <polyline
            key={i}
            points={trend
              .map((k, j) => 30 + 75 * j + "," + y(set[k]))
              .join(" ")}
            fill="none"
            stroke={i ? "var(--primary)" : "currentColor"}
            strokeDasharray={i ? undefined : "4 3"}
            strokeWidth={i ? 2 : 1.5}
          />
        ))}
        {trend.map((k, j) => (
          <g key={k}>
            <circle
              cx={30 + 75 * j}
              cy={y(values[k])}
              r="3"
              fill="var(--primary)"
            />
            <text
              x={30 + 75 * j}
              y="89"
              fontSize="10"
              textAnchor="middle"
              fill="currentColor"
            >
              Y{j + 1} {pct(values[k])}
            </text>
          </g>
        ))}
      </svg>
    </>
  );
}
function TurnList({
  entries,
  latest,
  history,
  row,
  link,
  revision_id,
  locked,
  restore,
}: {
  entries: Workspace["history"];
  latest?: Workspace["history"][number];
  history: boolean;
  row: Props["row"];
  link: string;
  revision_id: string;
  locked: boolean;
  restore: (version: number) => void;
}) {
  return (
    <div className="max-h-[55vh] space-y-3 overflow-y-auto break-words">
      {entries.map((t) => (
        <article key={t.version} className="space-y-2 border-t pt-2">
          <div className="text-xs text-muted-foreground">
            v{t.version} · r{t.revision_number} · {t.action.replace("_", " ")} ·{" "}
            {new Date(t.created_at).toLocaleString()}
          </div>
          {t.message && <p className="rounded-lg bg-muted p-2">{t.message}</p>}
          {t.focus.length > 0 && (
            <p className="text-xs">{t.focus.map(label).join(", ")}</p>
          )}
          {t.note && (
            <>
              <p>
                <strong>
                  {t.action === "ask" || t.action === "suggest"
                    ? "Agent"
                    : "Investor"}{" "}
                  ·{" "}
                </strong>
                {t.note.reasoning}
              </p>
              {fields.slice(1).map((k) => (
                <p className="text-xs" key={k}>
                  <strong>{labels[k]} · </strong>
                  {t.note![k]}
                </p>
              ))}
            </>
          )}
          {t.quote && (
            <a
              href={row.url!}
              target="_blank"
              rel="noreferrer"
              className="block border-l-2 pl-2 text-xs underline"
            >
              “{t.quote}” ↗
            </a>
          )}
          {Object.entries(t.changes).map(([k, v]) => (
            <p className="text-xs font-medium text-primary" key={k}>
              {label(k)} · {pct(t.previous[k])} → {pct(v)}
            </p>
          ))}
          {t.proposal_id && (
            <a
              className="underline"
              href={link + t.proposal_id + "#model-proposals-title"}
            >
              Open proposal v{t.version}
            </a>
          )}
          {history && (
            <>
              <p className="text-xs">
                FV {formatCurrency(t.impact.after.weighted, t.impact.currency)}{" "}
                · IRR {formatPercent(t.impact.after.irr, 2, "—")}
              </p>
              {Object.entries(t.draft).map(([k, v]) => (
                <p className="text-xs" key={k}>
                  {label(k)} · {pct(v)}
                </p>
              ))}
              {t.revision_id === revision_id && t !== latest && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={locked}
                  onClick={() => restore(t.version)}
                >
                  Restore v{t.version}
                </Button>
              )}
            </>
          )}
        </article>
      ))}
      {!entries.length && (
        <p className="text-xs text-muted-foreground">No turns yet</p>
      )}
      {row.proposal_id && (
        <a
          href={link + row.proposal_id + "#model-proposals-title"}
          className="block text-xs underline"
        >
          Open linked proposal · {row.outcome}
        </a>
      )}
      <blockquote className="border-l-2 pl-3 text-xs">{row.passage}</blockquote>
    </div>
  );
}
