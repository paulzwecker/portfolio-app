"use client";
import { AgentProgress } from "@/components/editor/agent-progress";
import {
  ConfirmAssessment,
  FiscalYearDialog,
  FiscalYearSummary,
} from "./assessment-dialog";
import {
  AgentDetails,
  AgentSelector,
  type Profile,
} from "@/components/editor/agent-controls";
import {
  ResearchEditor,
  type Section,
} from "@/components/editor/research-editor";
import { MarkdownDocument } from "@/components/editor/markdown-document";
import { DiscussionDivider } from "@/components/editor/discussion-divider";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowUp,
  BookOpen,
  History,
  Pencil,
  Redo2,
  Sparkles,
  Undo2,
} from "lucide-react";
import { ChartAxes, chartBounds } from "@/components/app/chart-axes";
import { useChartWidth } from "@/hooks/use-chart-width";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "../portfolio/portfolio-table";
import type { components } from "@portfolio/contracts";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import {
  formatCurrency,
  formatPercent,
  marketDate,
  quantity,
} from "@/lib/display";
import {
  type EarningsInbox,
  type Workspace,
  isReviewWorkspace,
} from "@/lib/earnings-inbox";
import { ModelRevisionProposalReview } from "../modeling/model-revision-proposal-review";
import { InvestmentCase } from "../company/investment-case";
import { sourceLink, sourceRelationships } from "@/lib/model-narrative";
import { ValuationComparison } from "./valuation-comparison";

type Props = {
  portfolio: string;
  row: EarningsInbox["rows"][number];
  close: () => void;
};
type Command = components["schemas"]["ReviewCommand"];

function reviewPrompt(row: Props["row"], context: Workspace["context"]) {
  const metrics = new Set(
    context.period_evidence?.observations.map((item) => item.metric),
  );
  if (metrics.has("processed_volume") && metrics.has("net_revenue")) {
    return [
      "Test the revenue bridge",
      "Compare processed volume with net revenue. Separate reported growth from constant-currency guidance. Which expectations were verifiable before the release?",
    ];
  }
  if (metrics.has("asml.installed_base_sales")) {
    return [
      "Check the sales mix",
      "Separate installed-base sales from system sales and total sales. Does quarterly demand support the annual outlook? Check the fiscal period and the timing of guidance.",
    ];
  }
  if (row.listing === "NASDAQ:BKNG") {
    return [
      "Challenge seasonality",
      "Could holiday timing explain the surprise? Test it against adjacent quarters. What evidence is missing?",
    ];
  }
  return [
    "Test the assumption",
    `Which figures from ${row.period ?? "this report"} support our year-one ${drivers[context.driver]} assumption? What would change your conclusion?`,
  ];
}

function PeriodSources({
  row,
  evidence,
}: {
  row: Props["row"];
  evidence: NonNullable<Workspace["context"]["period_evidence"]>;
}) {
  const { observations, period_end, omitted_metrics } = evidence;
  const labels = {
    REPORTED_ACTUAL: "Reported",
    MANAGEMENT_GUIDANCE: "Guidance",
    ANALYST_CONSENSUS: "Consensus",
    ANALYST_ESTIMATE: "Estimate",
  };
  const sources = Map.groupBy(observations, (item) => item.metric);
  return (
    <div className="space-y-2 rounded-lg border p-3 text-xs leading-relaxed">
      <p className="text-muted-foreground">
        {row.listing} · Period ended {marketDate(period_end)} ·{" "}
        {row.published_at
          ? `Published ${marketDate(row.published_at)}`
          : "Release date unavailable"}
      </p>
      {row.comparison && <p>{row.comparison}</p>}
      {sources.size > 0 ? (
        <details>
          <summary className="cursor-pointer py-1 font-medium text-primary">
            Period evidence · {sources.size}{" "}
            {sources.size === 1 ? "metric" : "metrics"}
          </summary>
          <p className="my-2 text-muted-foreground">
            For context only. These records do not establish a pre-release
            forecast. Check each definition, unit and date before changing
            annual assumptions.
          </p>
          {Array.from(sources, ([metric, items]) => (
            <section key={metric} className="space-y-2 border-t py-2">
              <h4 className="font-semibold first-letter:uppercase">
                {metric.replaceAll("_", " ").split(".").at(-1)}
              </h4>
              {items.map((item) => (
                <div key={item.id}>
                  <p className="tabular-nums">
                    {labels[item.kind]} ·{" "}
                    <strong>
                      {quantity(item.value)} {item.unit}
                    </strong>
                  </p>
                  <p className="text-muted-foreground">{item.basis}</p>
                  <a
                    className="text-primary underline"
                    href={item.source_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.publisher} · {item.fiscal_period} ↗
                  </a>
                  <p className="text-muted-foreground">
                    As of {marketDate(item.as_of)} · Retrieved{" "}
                    {marketDate(item.retrieved_at)}
                  </p>
                </div>
              ))}
            </section>
          ))}
        </details>
      ) : (
        <p className="text-muted-foreground">
          No paired evidence shown for this period.
        </p>
      )}
      {omitted_metrics > 0 && (
        <p>
          {omitted_metrics} additional metric groups omitted. See Financials for
          more.
        </p>
      )}
    </div>
  );
}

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

function matchesCase(data: Workspace, row: Props["row"]) {
  const brief = data.context.brief;
  return (
    !brief ||
    (brief.company_id === row.company_id &&
      brief.stream_key === `model-brief:${row.model_id}:${data.revision_id}`)
  );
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
  if (data && !matchesCase(data, row))
    return <p role="alert">Investment case mismatch. Reopen this proposal.</p>;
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
  type View = NonNullable<Command["view"]>;
  const [scenario, setScenario] = useState<View["scenario"]>("BASE");
  const [driver, setDriver] = useState(initial.context.driver);
  const [split, setSplit] = useState(35);
  const [reasoning, setReasoning] = useState(false);
  const question = useRef<HTMLTextAreaElement>(null);
  function discussCase(topic: string) {
    setTab("Discussion");
    setFilter("");
    setHistory(false);
    setMessage(
      (previous) =>
        previous ||
        `How does the report affect “${topic}” and our ${scenario} ${drivers[driver]} assumption? What evidence would invalidate the thesis?`,
    );
    requestAnimationFrame(() => {
      question.current?.focus();
      question.current?.scrollIntoView({ block: "center" });
    });
  }
  const transcript = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<string[]>([]);
  const [editor, setEditor] = useState<{ key: string; value: string }>();
  const [message, setMessage] = useState("");
  const [profile, setProfile] = useState<Profile>("auto");

  const [note, setNote] = useState<Note>();
  const [dialog, setDialog] = useState<"keep" | "year">();
  const [error, setError] = useState("");
  const [pendingAction, setPendingAction] = useState<Command["action"]>();
  const [sentAt, setSentAt] = useState(0);
  const asking = pendingAction === "ask" || pendingAction === "suggest";
  const busy = asking
    ? "Checking evidence…"
    : pendingAction
      ? "Saving and recalculating…"
      : "";
  const [filter, setFilter] = useState("");
  const [history, setHistory] = useState(false);
  const { accepted, draft, impact, revision_id } = data;
  const [promptLabel, promptText] = reviewPrompt(row, data.context);
  const latest = data.history.at(-1);
  const count = Object.keys(draft).length;
  const entries = data.history.filter(
    (t) => !filter || filter in t.changes || t.focus.includes(filter),
  );
  const current = data.history.filter((t) => t.revision_id === revision_id);
  const decision = current.findLast(
    (t) => t.action !== "ask" && t.action !== "link_year",
  );
  const retained = decision?.action === "retain" && !data.blocked;
  const match = data.context.year_one?.matched;
  const year = data.context.year_one?.confirmed ?? match;
  const fy = year?.fiscal_year ? "FY" + year.fiscal_year : undefined;
  const latestDiscussion = current.findLast((t) => t.action !== "link_year");
  const keepNote =
    latestDiscussion?.action === "ask" &&
    !Object.keys(latestDiscussion.draft).length &&
    (latestDiscussion.mandate_version ?? null) ===
      (data.mandate?.version ?? null)
      ? (latestDiscussion.note ?? undefined)
      : undefined;
  const locked = !!busy || data.blocked;
  const lastAnswer = current.findLast(
    (t) =>
      t.note && (t.mandate_version ?? null) === (data.mandate?.version ?? null),
  )?.note;
  const editing = !!editor || !!note;
  const canSend =
    !locked && !editing && !!message.trim() && data.agent_available;
  const active =
    focus.findLast((k) => k.startsWith(scenario + "." + driver + ".")) ??
    scenario + "." + driver + ".1";
  useEffect(() => {
    const el = transcript.current;
    if (el)
      el.scrollTop = history || (!latest && !asking) ? 0 : el.scrollHeight;
  }, [history, latest, tab, filter, asking]);
  const values = { ...accepted, ...draft };
  const columns: TableColumn<string>[] = [
    {
      id: "driver",
      label: "Metric",
      kind: "text",
      read: (d) => drivers[d],
      align: "left",
    },
    ...years.map((n) => ({
      id: "Y" + n,
      label: n === 1 && fy ? "Y1 · " + fy : "Y" + n,
      kind: "number" as const,
      unit: "%",
      read: (d: string) => values[scenario + "." + d + "." + n],
    })),
  ];
  const controls = usePortfolioTable(
    "research.metrics",
    columns.map((c) => c.id),
    "",
  );
  const link =
    "/portfolio/company/" +
    row.company_id +
    "?view=valuation&listing=" +
    row.listing_id +
    "&model=" +
    row.model_id +
    "&desk=reviews&proposal=";
  function prepare(summary?: Note) {
    content.current?.scrollTo(0, 0);
    setDialog(undefined);
    setNote(
      summary ??
        note ??
        lastAnswer ?? {
          reasoning: "",
          counterargument: "",
          falsifier: "",
          next_check: row.reopen_trigger ?? "",
        },
    );
    setReasoning(false);
    setTab("Impact");
  }
  function askAgent(action: "ask" | "suggest", timestamp: number) {
    if (!canSend) return;
    setSentAt(timestamp);
    return save(action, { focus, message });
  }
  async function save(action: Command["action"], args: Partial<Command> = {}) {
    if (locked) return;
    setPendingAction(action);
    setError("");
    try {
      const response = await fetch("/api/research/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revision_id,
          ...("mandate" in data && {
            mandate_version: data.mandate?.version ?? null,
          }),
          ...("brief" in data.context && {
            brief_id: data.context.brief?.id ?? null,
          }),
          ...(data.context.year_one && {
            year_one_recorded_at:
              data.context.year_one.confirmed?.recorded_at ?? null,
            ...(match &&
              (action === "retain" || action === "propose") && {
                year_one: match,
              }),
          }),
          version: latest?.version ?? 0,
          action,
          message: "",
          ...((action === "ask" || action === "suggest") && {
            ...(profile === "auto" ? {} : { profile }),
            view: { driver: driver as View["driver"], scenario },
          }),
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
        !matchesCase(next, row) ||
        next.assessment_id !== data.assessment_id ||
        next.portfolio_id !== data.portfolio_id
      )
        throw Error();

      setData(next);
      setDialog(undefined);
      const view = next.history.at(-1)?.view;
      if (view && Object.hasOwn(drivers, view.driver)) {
        setScenario(view.scenario);
        setDriver(view.driver);
        setReasoning(false);
        content.current?.scrollTo(0, 0);
      }
      setEditor(undefined);
      setNote(undefined);
      setFilter("");
      setHistory(false);
      if (action === "ask" || action === "suggest") setMessage("");
      if (action === "propose" || action === "retain") setTab("Discussion");
      return true;
    } catch {
      setError("Could not verify the saved version. Reload before retrying.");
    } finally {
      setPendingAction(undefined);
    }
  }
  if (note && row.company_id) {
    const sections: Section[] = fields.map((k) => ({
      key: k,
      label: labels[k],
      value: note[k],
      min: k === "reasoning" ? 5 : 3,
      limit: k === "reasoning" ? 1200 : 600,
    }));
    if (data.mandate)
      sections.push({
        key: "strategy",
        label: "Which rule matters, and why?",
        min: count ? 1 : 0,
        value: "",
        limit: 500,
      });
    return (
      <section
        id="earnings-inbox"
        aria-label="Model workspace"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-lg font-semibold">
            {row.company} · Assessment review
          </h2>
          <span className="text-sm text-muted-foreground">
            Accepted model r{data.revision_number} · Draft v
            {latest?.version ?? 0}
          </span>
        </div>
        {(busy || error) && (
          <p role={error ? "alert" : "status"} className="text-sm">
            {error || busy}
          </p>
        )}
        {match && (
          <p className="text-sm text-muted-foreground">
            Saving also links Y1 to FY{match.fiscal_year}, ending{" "}
            {marketDate(match.period_end)}.{" "}
            <a
              className="underline"
              href={match.source_url}
              target="_blank"
              rel="noreferrer"
            >
              Check the matching annual report ↗
            </a>
          </p>
        )}
        <ResearchEditor
          company={row.company_id}
          document="Assessment review"
          available={data.agent_available}
          base={latest?.version ?? 0}
          scope={JSON.stringify([
            path,
            revision_id,
            data.context.brief?.id,
            data.mandate?.version,
            impact.price_id,
          ])}
          sections={sections}
          onClose={() => {
            setNote(undefined);
            setError("");
          }}
          context={JSON.stringify({
            company: row.company,
            period: row.period,
            passage: row.passage,
            rationale: row.rationale,
            draft,
            impact,
            thesis: data.context.brief?.thesis_statement,
            breaker: data.context.brief?.uncertainty,
            conditions: data.context.conditions,
            investment_strategy: data.mandate?.rules,
            year_one: data.context.year_one?.confirmed,
            matched_year: match,
          })}
          submit={count ? "Create proposal" : "Record unchanged"}
          onSave={async (values) =>
            !!(await save(count ? "propose" : "retain", {
              note: {
                reasoning: values.reasoning,
                counterargument: values.counterargument,
                falsifier: values.falsifier,
                next_check: values.next_check,
              },
              ...(data.mandate &&
                values.strategy.trim() && { strategy_reason: values.strategy }),
              price_id: impact.price_id,
            }))
          }
        >
          <p>Accepted model stays unchanged.</p>
          {Object.entries(draft).map(([k, v]) => (
            <p key={k}>
              {label(k)} · {pct(accepted[k])} → {pct(v)}
            </p>
          ))}
        </ResearchEditor>
      </section>
    );
  }
  return (
    <section
      id="earnings-inbox"
      aria-label="Model workspace"
      className="space-y-3 text-sm"
    >
      <header className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" disabled={!!busy} onClick={close}>
          ← Back
        </Button>
        <div className="flex items-baseline gap-2 min-w-0 flex-1 basis-64">
          <h2 className="font-semibold text-base sm:text-lg truncate">
            {row.company}
          </h2>
          <a
            href={row.url!}
            target="_blank"
            rel="noreferrer"
            className="text-xs underline shrink-0 max-w-[55%] truncate"
          >
            {row.period ?? row.title}
            {row.published_at && (
              <span className="max-sm:sr-only"> · {row.published_at}</span>
            )}{" "}
            ↗
          </a>
        </div>
        <span className="text-xs text-muted-foreground">
          Accepted r{data.revision_number} · Draft v{latest?.version ?? 0}
        </span>
        <Button
          size="sm"
          className="hidden lg:inline-flex"
          variant={reasoning ? "secondary" : "ghost"}
          aria-expanded={reasoning}
          onClick={() => {
            setReasoning(!reasoning);
            content.current?.scrollTo(0, 0);
          }}
        >
          <BookOpen /> Reasoning
        </Button>
        {retained ? (
          <span className="font-medium text-primary">Review saved</span>
        ) : (
          <Button
            disabled={locked || !!editor}
            size="sm"
            onClick={() => {
              setError("");
              if (count) prepare();
              else setDialog("keep");
            }}
          >
            {count
              ? "Review " + count + (count === 1 ? " change" : " changes")
              : "Confirm review"}
          </Button>
        )}
      </header>
      {dialog === "keep" && (
        <ConfirmAssessment
          data={data}
          row={row}
          answer={keepNote}
          busy={!!busy}
          error={error}
          close={() => {
            setDialog(undefined);
            setError("");
          }}
          edit={prepare}
          save={(summary) =>
            void save("retain", { note: summary, price_id: impact.price_id })
          }
        />
      )}
      {dialog === "year" && data.context.year_one && (
        <FiscalYearDialog
          data={data}
          row={row}
          busy={!!busy}
          error={error}
          close={() => {
            setDialog(undefined);
            setError("");
          }}
          save={(link) => void save("link_year", { year_one: link })}
        />
      )}
      <div
        className={
          "grid grid-cols-2 gap-3 rounded-xl bg-primary/10 px-3 py-2 tabular-nums" +
          (data.context.year_one ? " sm:grid-cols-3" : "")
        }
      >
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
        {data.context.year_one && (
          <FiscalYearSummary
            context={data.context}
            disabled={locked || !!editor}
            open={() => {
              setError("");
              setDialog("year");
            }}
          />
        )}
      </div>
      {row.historical_booking_review && (
        <p className="text-xs text-muted-foreground">
          Historical evidence · Current model scenario
        </p>
      )}
      {retained && decision && (
        <p role="status">
          Unchanged assumptions recorded · v{decision.version}
        </p>
      )}
      {data.blocked && (
        <p role="alert">
          {row.reviewed_revision_id && row.reviewed_revision_id !== revision_id
            ? "This assessment belongs to an earlier model revision."
            : "Evidence needs review."}{" "}
          History is read-only.
        </p>
      )}
      {asking && (history || tab !== "Discussion") && (
        <AgentProgress started={sentAt} review deep={profile === "deep"} />
      )}
      {busy && !asking && (
        <p role="status" className="text-primary">
          {busy}
        </p>
      )}
      {error && !dialog && (
        <p role="alert">
          {error}{" "}
          <button className="underline" onClick={reload}>
            Reload
          </button>
        </p>
      )}
      {decision?.proposal_id && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
          <span>
            Proposal v{decision.version} ·{" "}
            {decision.revision_id === revision_id
              ? "Review and decision"
              : "Previous model revision"}
          </span>
          <Button
            size="sm"
            disabled={!!busy || editing}
            onClick={() =>
              openDecision({
                proposalId: decision.proposal_id!,
                version: decision.version,
                revisionId: decision.revision_id,
              })
            }
          >
            Open decision
          </Button>
        </div>
      )}
      <nav
        aria-label="Workspace views"
        className="grid grid-cols-[1fr_auto_1fr_auto] gap-1 lg:hidden"
      >
        {["Discussion", "Thesis", "Assumptions", "Impact"].map((t) => (
          <Button
            size="sm"
            key={t}
            className="min-w-0 px-1.5 text-xs max-[360px]:text-[11px]"
            variant={tab === t ? "default" : "outline"}
            onClick={() => setTab(t)}
          >
            {t}
          </Button>
        ))}
      </nav>
      <div
        style={{ "--chat-width": split + "%" } as CSSProperties}
        className="grid min-w-0 lg:grid-cols-[var(--chat-width)_1rem_minmax(0,1fr)] lg:h-[max(540px,calc(100dvh-250px))]"
      >
        <div
          className={
            "min-w-0 min-h-0 flex-col gap-3 rounded-xl border bg-card p-3 lg:h-full " +
            (tab === "Discussion" ? "flex" : "hidden lg:flex")
          }
        >
          <div className="flex items-center gap-2">
            {["Discussion", "History"].map((t) => (
              <Button
                key={t}
                size="sm"
                variant={history === (t === "History") ? "default" : "ghost"}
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
            <button
              className="text-primary text-xs text-left"
              onClick={() => setFilter("")}
            >
              {label(filter)} ×
            </button>
          )}
          <div
            className="min-w-0 space-y-3 wrap-anywhere lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1"
            ref={transcript}
          >
            {!history && (
              <div className="space-y-2 whitespace-pre-wrap">
                <strong className="flex gap-2 text-primary items-center">
                  <Sparkles size={16} />
                  {drivers[data.context.driver]} · {row.period}
                </strong>
                <blockquote className="border-l-2 border-primary/40 pl-3 text-muted-foreground">
                  {row.passage}
                </blockquote>
                {data.context.period_evidence && (
                  <PeriodSources
                    row={row}
                    evidence={data.context.period_evidence}
                  />
                )}
                {row.rationale && <p>{row.rationale}</p>}
              </div>
            )}
            <TurnList
              entries={history ? entries.toReversed() : entries}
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
            {asking && !history && (
              <div className="space-y-2">
                <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-xl bg-primary/10 px-3 py-2">
                  {message}
                </p>
                {tab === "Discussion" && (
                  <AgentProgress
                    started={sentAt}
                    review
                    deep={profile === "deep"}
                  />
                )}
              </div>
            )}
          </div>
          {!history && (
            <>
              {latest?.action === "ask" &&
                !editing &&
                /^(das )?(passt|ready|looks good|agree|einverstanden)\b/i.test(
                  latest.message,
                ) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => (count ? prepare() : setDialog("keep"))}
                  >
                    Review outcome
                  </Button>
                )}
              {!data.agent_available ? (
                <p className="text-xs">
                  Agent unavailable · Manual edits still available
                </p>
              ) : (
                !message &&
                !entries.length && (
                  <button
                    className="self-start rounded-full border px-3 py-1 text-xs text-primary"
                    onClick={() => setMessage(promptText)}
                  >
                    {promptLabel}
                  </button>
                )
              )}
              <div className="rounded-xl border bg-background p-2 focus-within:border-primary">
                {focus.length > 0 && (
                  <div className="flex flex-wrap gap-1 overflow-y-auto max-h-20">
                    {focus.map((k) => (
                      <button
                        key={k}
                        className="rounded bg-muted p-1 text-xs"
                        disabled={!!editor || !!busy}
                        onClick={() => setFocus(focus.filter((a) => a !== k))}
                      >
                        {label(k)} ×
                      </button>
                    ))}
                    {focus.length > 1 && (
                      <button
                        className="text-xs text-primary"
                        disabled={!!editor || !!busy}
                        onClick={() => setFocus([])}
                      >
                        Clear selection
                      </button>
                    )}
                  </div>
                )}
                {data.agent_available && (
                  <AgentSelector
                    value={profile}
                    onChange={setProfile}
                    disabled={locked || editing}
                  />
                )}
                <textarea
                  ref={question}
                  aria-label="Question"
                  maxLength={2000}
                  className="w-full resize-none bg-transparent px-1 py-2 outline-none"
                  value={asking ? "" : message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Ask about this model…"
                  disabled={locked || !data.agent_available}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      void askAgent("ask", e.timeStamp);
                    }
                  }}
                />
                <div className="flex flex-wrap items-center gap-1">
                  {focus.length ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canSend}
                      onClick={(event) => askAgent("suggest", event.timeStamp)}
                    >
                      Adjust selected ({focus.length})
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {scenario} · {drivers[driver]}
                    </span>
                  )}
                  <Button
                    aria-label="Ask agent"
                    title="Ask agent"
                    className="ml-auto rounded-full size-8"
                    size="sm"
                    disabled={!canSend}
                    onClick={(event) => askAgent("ask", event.timeStamp)}
                  >
                    <ArrowUp size={16} />
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
        <DiscussionDivider split={split} setSplit={setSplit} />
        <div
          ref={content}
          className="min-w-0 min-h-0 space-y-3 lg:overflow-y-auto"
        >
          <div
            className={`space-y-3 ${tab === "Thesis" ? "" : "hidden"} ${reasoning ? "lg:block" : "lg:hidden"}`}
          >
            {lastAnswer && (
              <section
                aria-label="Proposed paper update"
                className={panel + " space-y-3"}
              >
                <h3 className="font-semibold">Proposed paper update</h3>
                {fields
                  .filter((k) => lastAnswer[k])
                  .map((k) => (
                    <div key={k}>
                      <strong>{labels[k]}</strong>
                      <MarkdownDocument value={lastAnswer[k]} />
                    </div>
                  ))}
              </section>
            )}
            <section
              aria-label="Model reasoning"
              className={panel + " wrap-anywhere"}
            >
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">
                  Accepted model · r{data.revision_number}
                </h3>
                <Button
                  size="sm"
                  variant="outline"
                  className="hidden lg:inline-flex"
                  onClick={() => setReasoning(false)}
                >
                  Back to metrics
                </Button>
              </header>
              {(reasoning || tab === "Thesis") &&
                row.company_id &&
                row.model_id && (
                  <InvestmentCase
                    key={data.revision_id}
                    company={row.company_id}
                    name={row.company}
                    listing={row.listing_id}
                    modelId={row.model_id}
                    revisionId={data.revision_id}
                    brief={data.context.brief}
                    saved={reload}
                    disabled={locked || editing || !!message}
                    compact
                    reviewContext={JSON.stringify({
                      period: row.period,
                      passage: row.passage,
                      rationale: row.rationale,
                      unacceptedDraft: draft,
                      proposedUpdate: lastAnswer,
                    })}
                    discuss={
                      data.agent_available && !message && !locked && !editing
                        ? discussCase
                        : undefined
                    }
                  />
                )}
              <h4 className="font-semibold">Revision rationale</h4>
              <p className="whitespace-pre-wrap">{data.context.rationale}</p>
              {data.context.evidence?.map((e) => {
                const url = sourceLink(e.source_reference);
                return (
                  <article
                    key={e.reference_id}
                    className="space-y-1 border-l-2 border-primary pl-3"
                  >
                    <strong className="text-xs">
                      {sourceRelationships[e.relationship]} ·{" "}
                      {e.resolution_status}
                    </strong>
                    {e.summary && <p>{e.summary}</p>}
                    {e.note && <p>{e.note}</p>}
                    {e.resolution_issue && (
                      <p className="text-warning">{e.resolution_issue}</p>
                    )}
                    {url && (
                      <a
                        className="text-primary underline"
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Revision source ↗
                      </a>
                    )}
                  </article>
                );
              })}
              <h4 className="font-semibold">Scenario assumptions</h4>
              {["BEAR", "BASE", "BULL"].map((name) => {
                const inputs = data.context.case_inputs?.[name];
                return (
                  <article
                    key={name}
                    className={`space-y-1 rounded-lg border p-3 ${scenario === name ? "border-primary/50 bg-primary/5" : ""}`}
                  >
                    <div className="flex flex-wrap gap-2 font-semibold">
                      {name}{" "}
                      {inputs && (
                        <span className="text-primary">
                          {pct(inputs.probability)} weight
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap">
                      {data.context.scenarios[name] ||
                        "No scenario rationale recorded."}
                    </p>
                    {inputs && (
                      <p className="text-xs text-muted-foreground">
                        Y10 UFCF growth {pct(inputs.year10_ufcf_growth)} ·
                        Terminal growth {pct(inputs.terminal_growth)}
                      </p>
                    )}
                  </article>
                );
              })}
              {!!data.context.conditions.length && (
                <h4 className="font-semibold">What has to hold true</h4>
              )}
              {data.context.conditions.map((c, i) => (
                <p
                  key={i}
                  className="whitespace-pre-wrap border-l-2 border-primary pl-3"
                >
                  {c}
                </p>
              ))}
            </section>
          </div>
          <div
            className={
              panel +
              " max-sm:px-1.5" +
              (tab === "Assumptions" ? "" : " hidden lg:block")
            }
          >
            <div className="flex flex-wrap items-center gap-1">
              {(["BEAR", "BASE", "BULL"] as const).map((s) => (
                <Button
                  key={s}
                  size="sm"
                  className="px-2"
                  variant={s === scenario ? "default" : "ghost"}
                  disabled={!!editor}
                  onClick={() => setScenario(s)}
                >
                  {s}
                </Button>
              ))}
              <div className="ml-auto flex items-center justify-end flex-wrap gap-1">
                {focus.length > 0 && (
                  <button
                    className="text-xs text-primary"
                    onClick={() => {
                      setTab("Discussion");
                      setHistory(false);
                      setFilter("");
                    }}
                  >
                    Discuss selection ({focus.length})
                  </button>
                )}
                <Button
                  size="sm"
                  className="size-8"
                  variant="ghost"
                  title="Cell history"
                  aria-label="Cell history"
                  onClick={() => {
                    setTab("Discussion");
                    setFilter(active);
                    setHistory(true);
                  }}
                >
                  <History />
                </Button>
                <Button
                  size="sm"
                  className="size-8"
                  variant="ghost"
                  title="Undo"
                  aria-label="Undo"
                  disabled={!data.can_undo || locked || editing}
                  onClick={() => save("undo")}
                >
                  <Undo2 />
                </Button>
                <Button
                  size="sm"
                  className="size-8"
                  variant="ghost"
                  title="Redo"
                  aria-label="Redo"
                  disabled={!data.can_redo || locked || editing}
                  onClick={() => save("redo")}
                >
                  <Redo2 />
                </Button>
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
                  <Pencil />
                  Edit
                </Button>
              </div>
            </div>
            {editor && (
              <form
                className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-2 text-xs"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = ratio(editor.value);
                  if (value)
                    void save("edit", { changes: { [editor.key]: value } });
                }}
              >
                <strong>
                  {label(editor.key)} · {pct(accepted[editor.key])} →
                </strong>
                <input
                  aria-label="Draft percent"
                  className="w-24 rounded border bg-background p-2"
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
                {active in draft && (
                  <Button
                    size="sm"
                    type="button"
                    variant="ghost"
                    disabled={locked}
                    onClick={() =>
                      save("edit", { changes: { [active]: accepted[active] } })
                    }
                  >
                    Reset cell
                  </Button>
                )}
                {count > 0 && (
                  <Button
                    size="sm"
                    type="button"
                    variant="ghost"
                    disabled={locked}
                    onClick={() => save("reset")}
                  >
                    Reset draft
                  </Button>
                )}
              </form>
            )}
            <PortfolioTable
              dense
              controls={controls}
              columns={columns}
              rows={Object.keys(drivers)}
              pinned="driver"
              groups={[["Metrics", undefined]]}
              searchLabel="Filter metrics"
              searchValues={(d) => [drivers[d]]}
              tableLabel="Model assumptions"
              paginationLabel="Metrics"
              empty="No assumptions"
              noMatches="No matching metrics"
              renderRow={(d, displayed) => (
                <tr
                  key={d}
                  className={
                    (driver === d ? "bg-primary/10 " : "") +
                    (editor ? "" : "cursor-pointer hover:bg-primary/5")
                  }
                  onClick={() => {
                    if (!editor) setDriver(d);
                  }}
                >
                  {displayed.map((c) => {
                    if (c.id === "driver")
                      return (
                        <th
                          key={d}
                          scope="row"
                          className={
                            "sticky left-0 z-10 text-left font-medium " +
                            (driver === d
                              ? "bg-accent text-primary"
                              : "bg-card")
                          }
                        >
                          <button
                            className="whitespace-nowrap px-1 py-2.5 text-xs @min-[32rem]/portfolio-table:px-2 @min-[32rem]/portfolio-table:text-sm"
                            aria-pressed={driver === d}
                            disabled={!!editor}
                          >
                            {drivers[d]}
                          </button>
                        </th>
                      );
                    const k = scenario + "." + d + "." + c.id.slice(1);
                    const selected = focus.includes(k);
                    return (
                      <td key={k} className="p-0.5">
                        <button
                          className={
                            "w-full rounded py-2 px-0.5 text-xs text-center tabular-nums @min-[32rem]/portfolio-table:px-2 @min-[32rem]/portfolio-table:text-sm @min-[32rem]/portfolio-table:text-right " +
                            (selected
                              ? "ring-2 ring-inset ring-primary "
                              : "") +
                            (k in draft
                              ? "font-bold text-primary"
                              : "hover:bg-muted")
                          }
                          aria-pressed={selected}
                          aria-label={label(k)}
                          disabled={
                            !!editor ||
                            !!busy ||
                            (!selected && focus.length >= 15)
                          }
                          onClick={() =>
                            setFocus(
                              selected
                                ? focus.filter((a) => a !== k)
                                : [...focus, k],
                            )
                          }
                        >
                          {pct(values[k])}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              )}
            />
            <DriverChart
              key={scenario + driver}
              active={active}
              accepted={accepted}
              values={values}
              annual={
                year
                  ? data.context.annual.filter(
                      (p) => p.period_end < year.period_end,
                    )
                  : data.context.annual
              }
              fiscalYear={fy}
            />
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
  annual,
  fiscalYear,
}: {
  fiscalYear?: string;
  active: string;
  accepted: Workspace["accepted"];
  values: Workspace["accepted"];
  annual: Workspace["context"]["annual"];
}) {
  const { width, containerRef } = useChartWidth();
  const [selected, select] = useState<number>();
  const [scenario, driver] = active.split(".");
  const first = annual.findIndex((p) => driver in p.ratios);
  const history = first < 0 ? [] : annual.slice(first);
  const forecast = years.map((n) => scenario + "." + driver + "." + n);
  const ticks = [
    ...history.map((p) => p.period_end.slice(0, 4)),
    ...years.map((n) => (n === 1 && fiscalYear ? fiscalYear : "Y" + n)),
  ];
  const height = 185,
    left = 58,
    right = 18,
    top = 15,
    bottom = 28;
  const step = (width - left - right) / (ticks.length - 1);
  const x = (i: number) => left + i * step;
  const series = [
    {
      name: "Reported",
      color: "var(--muted-foreground)",
      points: history.map((p) => p.ratios[driver]),
      offset: 0,
    },
    {
      name: "Accepted",
      color: "var(--chart-2)",
      points: forecast.map((k) => accepted[k]),
      offset: history.length,
    },
    {
      name: "Draft",
      color: "var(--primary)",
      points: forecast.map((k) => values[k]),
      offset: history.length,
    },
  ].filter((s) => s.points.length);
  const { low, high } = chartBounds(
    series.flatMap((s) =>
      s.points.filter((v) => v != null).map((v) => Number(v) * 100),
    ),
  );
  const y = (v: string) =>
    top + ((high - Number(v) * 100) * (height - top - bottom)) / (high - low);
  const detail = (i: number) =>
    [
      ticks[i],
      ...series.flatMap((s) => {
        const v = s.points[i - s.offset];
        return v == null ? [] : [s.name + " " + pct(v)];
      }),
    ].join(" · ");
  return (
    <div ref={containerRef} className="space-y-1 px-1 text-xs">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <strong>
          {label(active)}
          {active.endsWith(".1") && fiscalYear ? " · " + fiscalYear : ""} ·{" "}
          {pct(accepted[active])} → {pct(values[active])}
        </strong>
        <div className="flex gap-3">
          {series.map((s) => (
            <span className="flex gap-1 items-center" key={s.name}>
              <span
                className={
                  "w-4 border-t-2 " +
                  (s.name === "Accepted" ? "border-dashed" : "")
                }
                style={{ borderColor: s.color }}
              />
              {s.name}
            </span>
          ))}
        </div>
      </div>
      <div className="relative">
        <svg
          role="group"
          aria-label="Accepted and draft by forecast year"
          className="w-full"
          viewBox={`0 0 ${width} ${height}`}
          onMouseLeave={() => select(undefined)}
        >
          {history.length > 0 && (
            <rect
              x={left}
              y={top}
              width={step * (history.length - 0.5)}
              height={height - top - bottom}
              className="fill-muted/60"
            />
          )}
          <ChartAxes
            {...{ width, height, left, right, top, bottom, low, high }}
            percent
            start={0}
            end={ticks.length - 1}
            unit=""
            periodTicks={ticks.map((t, i) => ({
              time: i,
              label: width < 360 && i < history.length ? "’" + t.slice(2) : t,
              alignedAt: x(i),
            }))}
          />
          {series.map(({ name, color, points, offset }) => (
            <g key={name} stroke={color} fill="none" strokeWidth={2}>
              {points.map(
                (v, i) =>
                  v != null &&
                  i > 0 &&
                  points[i - 1] != null && (
                    <line
                      key={i}
                      x1={x(i + offset - 1)}
                      x2={x(i + offset)}
                      y1={y(points[i - 1])}
                      y2={y(v)}
                      strokeDasharray={name === "Accepted" ? "4 4" : undefined}
                    />
                  ),
              )}
              {points.map(
                (v, i) =>
                  v != null && (
                    <circle
                      key={i}
                      cx={x(i + offset)}
                      cy={y(v)}
                      r={name === "Accepted" ? 4.5 : 2.5}
                      fill={name === "Draft" ? color : "var(--card)"}
                    />
                  ),
              )}
            </g>
          ))}
          {ticks.map((t, i) => (
            <rect
              key={i}
              tabIndex={0}
              aria-label={detail(i)}
              onFocus={() => select(i)}
              onBlur={() => select(undefined)}
              onMouseEnter={() => select(i)}
              onClick={() => select(i)}
              x={x(i) - step / 2}
              width={step}
              height={height}
              fill="var(--primary)"
              fillOpacity={selected === i ? 0.07 : 0}
            />
          ))}
        </svg>
        {selected !== undefined && (
          <div className="absolute top-0 right-0 pointer-events-none rounded-lg border bg-card p-2 shadow-sm">
            {detail(selected)}
          </div>
        )}
      </div>
    </div>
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
    <div className="space-y-3 break-words">
      {entries.map((t) => (
        <article key={t.version} className="space-y-2 border-t pt-2">
          <div className="text-xs text-muted-foreground">
            v{t.version} · r{t.revision_number} · {t.action.replace("_", " ")} ·{" "}
            {new Date(t.created_at).toLocaleString()}
          </div>
          {t.year_one && (
            <p className="text-xs text-muted-foreground">
              Y1 {t.year_one.fiscal_year && "· FY" + t.year_one.fiscal_year} ·
              Ends {marketDate(t.year_one.period_end)}
            </p>
          )}
          {t.mandate_version && (
            <div className="text-xs text-muted-foreground">
              Strategy v{t.mandate_version}
              {t.strategy_reason && (
                <MarkdownDocument value={t.strategy_reason} />
              )}
            </div>
          )}
          {t.message && (
            <p className="ml-auto w-fit max-w-[95%] rounded-xl bg-muted p-3">
              {t.message}
            </p>
          )}
          {t.focus.length > 0 && (
            <p className="text-xs">{t.focus.map(label).join(", ")}</p>
          )}
          {t.note && (
            <>
              <div>
                <strong>
                  {t.action === "ask" || t.action === "suggest"
                    ? "Agent"
                    : "Investor"}{" "}
                  ·{" "}
                </strong>
                <AgentDetails agent={t.agent} />
                <MarkdownDocument value={t.note.reasoning} />
              </div>
              {fields
                .slice(1)
                .filter((k) => t.note![k])
                .map((k) => (
                  <div className="text-xs" key={k}>
                    <strong>{labels[k]}</strong>
                    <MarkdownDocument value={t.note![k]} />
                  </div>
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
      {history && !entries.length && (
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
    </div>
  );
}
