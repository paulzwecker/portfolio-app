"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, FileText, MessagesSquare, Sparkles } from "lucide-react";
import { useResearch } from "@/hooks/use-research";
import { isPortfolios } from "@/lib/domain-contracts";
import { dateTime, formatPercent } from "@/lib/display";
import {
  isQueue,
  isHistory,
  driverLabel,
  type Queue,
  type History,
} from "@/lib/research-hub";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { ReviewWorkspace } from "./review-workspace";

type Item = Queue["items"][number];
type Thread = History["threads"][number];
const href = (portfolio: string, assessment?: string | null, history = false) =>
  `/research?view=${history ? "changes" : "queue"}&portfolio=${portfolio}${assessment ? "&assessment=" + assessment : ""}`;
const openClass =
  "inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90";
function status(item: Item) {
  return item.report.proposal_id
    ? "Decision ready"
    : item.version
      ? "In discussion"
      : "New";
}

export function ReviewWidget({
  portfolio,
  company,
  listing,
  model,
  valuation = false,
}: {
  portfolio: string;
  company?: string;
  listing?: string | null;
  model?: string | null;
  valuation?: boolean;
}) {
  const { data, error, retry } = useResearch(
    "portfolios/" + portfolio + "/assumption-reviews",
    isQueue,
  );
  if (error)
    return (
      <button className="text-sm text-muted-foreground" onClick={retry}>
        Agent proposals unavailable · Retry
      </button>
    );
  const items = data?.items.filter(
    ({ report: r }) =>
      (!company || r.company_id === company) &&
      (!listing || listing === r.listing_id) &&
      (!model || model === r.model_id),
  );
  if (!items?.length) return null;
  return (
    <section
      aria-label="Agent proposals"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3 sm:px-5"
    >
      <Link
        href={href(portfolio)}
        className="inline-flex items-center gap-2 text-sm font-semibold text-primary"
      >
        <Sparkles size={16} />
        {valuation ? "Review model inputs" : "Agent Proposals"} · {items.length}
      </Link>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        {items.slice(0, company ? items.length : 3).map((i) => (
          <Link
            className="inline-flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm hover:border-primary"
            key={i.report.assessment_id}
            href={href(portfolio, i.report.assessment_id)}
          >
            <strong>
              {company ? i.report.period : i.report.listing.split(":").at(-1)}
            </strong>
            {driverLabel(i.driver)} {valuation && "· Base Y1 "}
            {formatPercent(i.value, 2)}
            <ArrowUpRight size={14} />
          </Link>
        ))}
      </div>
      {!company && (
        <Link
          href={href(portfolio)}
          className="text-sm font-medium text-primary"
        >
          View all →
        </Link>
      )}
    </section>
  );
}

export function ReviewHub({
  portfolioId,
  assessmentId,
  history,
}: {
  portfolioId?: string;
  assessmentId?: string;
  history: boolean;
}) {
  const portfolios = useResearch("portfolios", isPortfolios);
  const router = useRouter();
  if (!portfolios.data) return <PendingOrError {...portfolios} />;
  const id = portfolioId
    ? portfolios.data.find((p) => p.id === portfolioId)?.id
    : portfolios.data[0]?.id;
  if (!portfolios.data.length)
    return <EmptyState title="No portfolio available" />;
  return (
    <>
      {(portfolios.data.length > 1 || !id) && (
        <select
          aria-label="Portfolio"
          value={id ?? ""}
          onChange={(e) => router.push(href(e.target.value, null, history))}
          className="rounded-lg border bg-card p-2 text-sm"
        >
          <option disabled value="">
            Select a portfolio
          </option>
          {portfolios.data.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {id &&
        (history ? (
          <ChangeFeed portfolio={id} assessment={assessmentId} />
        ) : (
          <ProposalList
            key={id + assessmentId}
            portfolio={id}
            assessment={assessmentId}
          />
        ))}
    </>
  );
}

function ProposalList({
  portfolio,
  assessment,
}: {
  portfolio: string;
  assessment?: string;
}) {
  const router = useRouter();
  const queue = useResearch(
    "portfolios/" + portfolio + "/assumption-reviews",
    isQueue,
  );
  const [selected, select] = useState<string>();
  if (!queue.data) return <PendingOrError {...queue} />;
  const items = queue.data.items;
  if (assessment) {
    const match = items.find((i) => i.report.assessment_id === assessment);
    return match ? (
      <ReviewWorkspace
        portfolio={portfolio}
        row={match.report}
        close={() => router.push(href(portfolio))}
      />
    ) : (
      <EmptyState
        title="This review is no longer active"
        actions={
          <Link className={openClass} href={href(portfolio, assessment, true)}>
            View history
          </Link>
        }
      />
    );
  }
  if (!items.length)
    return (
      <EmptyState
        title="No open assumption reviews"
        actions={
          <Link href={href(portfolio, null, true)}>View change feed →</Link>
        }
      />
    );
  const current =
    items.find((i) => i.report.assessment_id === selected) ?? items[0];
  const r = current.report;
  return (
    <section aria-label="Assumption reviews" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          Open assumptions{" "}
          <span className="ml-1 rounded-full bg-primary/10 px-2 py-1 text-sm text-primary">
            {items.length}
          </span>
        </h2>
        <span className="text-sm text-muted-foreground">
          {items.filter((i) => i.version).length} started ·{" "}
          {items.filter((i) => !i.version).length} new
        </span>
      </div>
      <ResponsiveDataTable
        caption="Open assumptions"
        rows={items}
        getRowKey={(i) => i.report.assessment_id!}
        columns={[
          {
            id: "company",
            header: "Company",
            className: "w-[23%]",
            render: (i) => (
              <button
                aria-pressed={i === current}
                className="flex items-center gap-3 text-left hover:text-primary"
                onClick={() => select(i.report.assessment_id!)}
              >
                <span
                  className={
                    "grid size-9 shrink-0 place-items-center rounded-lg text-xs font-semibold " +
                    (i === current
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground")
                  }
                >
                  {i.report.listing.split(":").at(-1)?.slice(0, 2)}
                </span>
                <span className="font-semibold">
                  {i.report.company}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {i.report.listing}
                  </span>
                </span>
              </button>
            ),
          },
          {
            id: "metric",
            header: "Assumption",
            render: (i) => driverLabel(i.driver),
          },
          {
            id: "value",
            header: "Base · Year 1",
            render: (i) => (
              <strong className="tabular-nums">
                {formatPercent(i.value, 2)}
              </strong>
            ),
          },
          {
            id: "source",
            header: "Report",
            render: (i) => i.report.period ?? i.report.title,
          },
          {
            id: "status",
            header: "Status",
            render: (i) => (
              <span
                className={
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium " +
                  (i.report.proposal_id
                    ? "bg-positive/10 text-positive"
                    : i.version
                      ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                      : "bg-muted text-muted-foreground")
                }
              >
                <span className="size-1.5 rounded-full bg-current" />
                {status(i)}
              </span>
            ),
          },
          {
            id: "open",
            header: "Workspace",
            render: (i) => (
              <Link
                aria-label={"Review " + i.report.company}
                href={href(portfolio, i.report.assessment_id)}
                className={
                  i === current
                    ? openClass
                    : "inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 font-medium hover:bg-muted"
                }
              >
                {i.version ? "Resume" : "Review"}
                <ArrowUpRight size={14} />
              </Link>
            ),
          },
        ]}
      />
      <div className="grid gap-5 rounded-xl border bg-card p-5 text-sm md:grid-cols-2">
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 font-semibold text-primary">
            <Sparkles size={16} />
            {r.company} · {driverLabel(current.driver)}
          </h3>
          <p className="line-clamp-3 leading-relaxed">
            {r.rationale ?? r.comparison}
          </p>
          {current.version > 0 && (
            <Link
              href={href(portfolio, r.assessment_id, true)}
              className="inline-flex items-center gap-1 text-xs text-primary"
            >
              <MessagesSquare size={14} /> Discussion history
            </Link>
          )}
        </div>
        <div className="space-y-2 md:border-l md:pl-5">
          <a
            href={r.url ?? undefined}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 font-medium hover:underline"
          >
            <FileText size={16} />
            {r.title}
            <ArrowUpRight size={14} />
          </a>
          <blockquote className="line-clamp-3 leading-relaxed text-muted-foreground">
            “{r.passage}”
          </blockquote>
        </div>
      </div>
    </section>
  );
}

function outcome(t: Thread) {
  const step = t.steps.findLast((s) => s.action !== "ask");
  return (
    step?.decision?.replaceAll("_", " ") ??
    (step?.action === "retain" ? "Retained" : "In discussion")
  );
}
function ChangeFeed({
  portfolio,
  assessment,
}: {
  portfolio: string;
  assessment?: string;
}) {
  const state = useResearch(
    "portfolios/" + portfolio + "/assumption-history",
    isHistory,
  );
  if (!state.data) return <PendingOrError {...state} />;
  const threads = state.data.threads;
  if (!threads.length) return <EmptyState title="No review history yet" />;
  const selected = assessment
    ? threads.find((t) => t.assessment_id === assessment)
    : threads[0];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(230px,1fr)_2.4fr]">
      <nav
        aria-label="Review history"
        className="max-h-60 divide-y overflow-auto rounded-xl border bg-card lg:max-h-[70vh]"
      >
        {threads.map((t) => (
          <Link
            key={t.assessment_id}
            aria-current={selected === t ? "page" : undefined}
            className="block space-y-1 p-4 text-sm hover:bg-muted aria-[current=page]:bg-primary/10"
            href={href(portfolio, t.assessment_id, true)}
          >
            <strong>{t.company}</strong>
            <p>
              {driverLabel(t.driver)} · {t.period}
            </p>
            <p className="text-xs font-medium text-primary">
              {outcome(t)} · {t.steps.length} steps
            </p>
          </Link>
        ))}
      </nav>
      {selected ? (
        <article className="min-w-0 rounded-xl border bg-card p-5 text-sm">
          <h2 className="text-lg font-semibold">
            {selected.company} · {driverLabel(selected.driver)}
          </h2>
          <p className="mb-5 text-muted-foreground">
            {selected.period} · {outcome(selected)}{" "}
            {selected.source.startsWith("https://") && (
              <a
                href={selected.source}
                className="ml-2 text-primary hover:underline"
                target="_blank"
                rel="noreferrer"
              >
                Source ↗
              </a>
            )}
          </p>
          <ol>
            {selected.steps.map((s) => (
              <li
                key={s.version}
                className="relative ml-1 space-y-2 border-l pb-6 pl-5 wrap-anywhere"
              >
                <span className="absolute top-1 -left-1.5 size-3 rounded-full bg-primary" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    {driverLabel(s.action)}
                    {s.version > 0 && " · v" + s.version}
                  </strong>
                  <span className="text-xs text-muted-foreground">
                    {dateTime(s.recorded_at)} · Model r{s.revision}
                  </span>
                </div>
                {s.message && (
                  <p className="whitespace-pre-line">{s.message}</p>
                )}
                {(s.action === "ask" || s.action === "suggest") && s.note && (
                  <h4 className="font-semibold text-primary">Agent response</h4>
                )}
                {s.quote && (
                  <blockquote className="border-l-2 pl-3 text-muted-foreground">
                    {s.quote}
                  </blockquote>
                )}
                {Object.entries(s.changes).map(([k, v]) => {
                  const [scenario, key, year] = k.split(".");
                  return (
                    <p
                      key={k}
                      className="rounded-lg bg-muted px-3 py-2 tabular-nums"
                    >
                      {scenario} · {driverLabel(key)} · Y{year}　
                      {s.previous[k] != null
                        ? formatPercent(s.previous[k], 2)
                        : "—"}{" "}
                      → {formatPercent(v, 2)}
                    </p>
                  );
                })}
                {s.note &&
                  Object.entries(s.note).map(([k, v]) => (
                    <p key={k}>
                      <strong>{driverLabel(k)}</strong> · {v}
                    </p>
                  ))}
                {s.proposal_id && (
                  <Link
                    className="inline-block text-primary underline"
                    href={`/company/${selected.company_id}?view=valuation&listing=${selected.listing_id}&model=${selected.model_id}&desk=reviews&proposal=${s.proposal_id}#model-proposals-title`}
                  >
                    {s.decision ?? "Proposal"} ↗
                  </Link>
                )}
                {s.decided_at && (
                  <p>
                    {dateTime(s.decided_at)} · {s.decision_note}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </article>
      ) : (
        <EmptyState title="This discussion is unavailable" />
      )}
    </div>
  );
}
