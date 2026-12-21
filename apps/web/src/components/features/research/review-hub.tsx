"use client";
import { MarkdownDocument } from "@/components/editor/markdown-document";
import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  ArrowUpRight,
  FileText,
  MessagesSquare,
  Sparkles,
} from "lucide-react";
import { useResearch } from "@/hooks/use-research";
import { isPortfolios } from "@/lib/domain-contracts";
import { marketDate, dateTime, formatPercent } from "@/lib/display";
import {
  isQueue,
  isHistory,
  driverLabel,
  type Queue,
  type History,
} from "@/lib/research-hub";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "../portfolio/portfolio-table";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { ReviewWorkspace } from "./review-workspace";

type Item = Queue["items"][number];
type Thread = History["threads"][number];
const href = (portfolio: string, assessment?: string | null, history = false) =>
  `/portfolio/research?view=${history ? "changes" : "queue"}&portfolio=${portfolio}${assessment ? "&assessment=" + assessment : ""}`;
const openClass =
  "inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90";
function status(item: Item) {
  return item.report.proposal_id
    ? "Decision ready"
    : item.version
      ? "In discussion"
      : "New";
}

type WidgetProps = {
  portfolio: string;
  company?: string;
  listing?: string | null;
  model?: string | null;
  valuation?: boolean;
};

export function useReviewQueue(portfolio: string) {
  return useResearch(
    "portfolios/" + portfolio + "/assumption-reviews",
    isQueue,
  );
}

export function ReviewWidget(props: WidgetProps) {
  const queue = useReviewQueue(props.portfolio);
  return <ReviewLinks {...props} queue={queue} />;
}

export function ReviewCountLink({
  portfolio,
  count,
}: {
  portfolio: string;
  count: number;
}) {
  if (!count) return null;
  return (
    <Link
      href={href(portfolio)}
      className="mx-auto flex min-h-10 w-fit items-center justify-center gap-2 rounded-full bg-primary/10 px-4 text-sm font-medium text-primary md:hidden"
    >
      <Sparkles size={16} /> Agent Proposals · {count}{" "}
      <ArrowUpRight size={14} />
    </Link>
  );
}

export function ReviewLinks({
  portfolio,
  company,
  listing,
  model,
  valuation = false,
  queue: { data, error, retry },
}: WidgetProps & { queue: ReturnType<typeof useReviewQueue> }) {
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
      className={`${company ? "flex" : "hidden md:flex"} flex-wrap items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3 sm:px-5`}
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
  const queue = useReviewQueue(portfolio);
  const controls = usePortfolioTable(
    "research.proposals",
    columns.map((c) => c.id),
    "date",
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
  return (
    <section aria-label="Assumption reviews" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          Open assumptions{" "}
          <span className="ml-1 rounded-full bg-primary/10 px-2 py-1 text-sm text-primary">
            {items.length}
          </span>
        </h2>
        <span className="text-xs text-muted-foreground">
          {items.filter((i) => i.version).length} started ·{" "}
          {items.filter((i) => !i.version).length} new
        </span>
      </div>
      <PortfolioTable
        controls={controls}
        rows={items}
        columns={columns}
        pinned="company"
        trailing="Workspace"
        groups={[["Review", undefined]]}
        searchLabel="Filter proposals"
        searchValues={(i) => [
          i.report.listing,
          ...columns.map((c) => c.read(i)),
        ]}
        tableLabel="Open assumptions"
        paginationLabel="proposals"
        mobileSummary
        empty="No open reviews"
        noMatches="No proposals match your filters."
        renderRow={(i, displayed, compact) => {
          const r = i.report,
            id = r.assessment_id!,
            expanded = selected === id;
          const toggle = () => select(expanded ? undefined : id);
          const open = (
            <Link
              onClick={(e) => e.stopPropagation()}
              aria-label={"Review " + r.company}
              href={href(portfolio, id)}
              className={
                expanded
                  ? openClass
                  : "inline-flex items-center gap-1 rounded-lg border px-3 py-2 font-medium hover:bg-muted"
              }
            >
              {i.version ? "Resume" : "Review"}
              <ArrowUpRight size={14} />
            </Link>
          );
          return (
            <Fragment key={id}>
              <tr
                className={
                  "cursor-pointer text-sm " +
                  (expanded ? "bg-primary/5" : "hover:bg-muted/50")
                }
                onClick={toggle}
              >
                {displayed.map((c) => (
                  <td
                    key={c.id}
                    className={
                      "border-b px-3 py-3 tabular-nums " +
                      (c.id === "company"
                        ? "sticky left-0 bg-card"
                        : c.align === "left"
                          ? "text-left"
                          : "text-right")
                    }
                  >
                    {c.id === "company" ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            aria-expanded={expanded}
                            aria-label={"Preview " + r.company}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle();
                            }}
                            className="flex items-center gap-2 text-left"
                          >
                            <ChevronRight
                              className={
                                "size-4 shrink-0 text-primary transition-transform " +
                                (expanded ? "rotate-90" : "")
                              }
                            />
                            <span className="font-semibold">
                              {r.company}
                              <span className="block text-xs font-normal text-muted-foreground">
                                {r.listing}
                              </span>
                            </span>
                          </button>
                          {compact && open}
                        </div>
                        {compact && (
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <strong>
                              {driverLabel(i.driver)} ·{" "}
                              {formatPercent(i.value, 2)}
                            </strong>
                            <span>{r.period}</span>
                            <span className="text-muted-foreground">
                              {marketDate(i.recorded_at)}
                            </span>
                            <Status item={i} />
                          </div>
                        )}
                      </>
                    ) : c.id === "value" ? (
                      <strong>{formatPercent(i.value, 2)}</strong>
                    ) : c.id === "date" ? (
                      <time
                        dateTime={i.recorded_at}
                        title={dateTime(i.recorded_at)}
                        className="whitespace-nowrap"
                      >
                        {marketDate(i.recorded_at)}
                      </time>
                    ) : c.id === "status" ? (
                      <Status item={i} />
                    ) : (
                      c.read(i)
                    )}
                  </td>
                ))}
                {!compact && (
                  <td className="border-b px-3 py-3 text-right">{open}</td>
                )}
              </tr>
              {expanded && (
                <tr>
                  <td
                    className="border-b bg-primary/5 p-4"
                    colSpan={displayed.length + Number(!compact)}
                  >
                    <Preview item={i} portfolio={portfolio} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        }}
      />
    </section>
  );
}

const columns: TableColumn<Item>[] = [
  {
    id: "company",
    label: "Company",
    kind: "text",
    read: (i) => i.report.company,
  },
  {
    id: "date",
    label: "Added",
    kind: "date",
    read: (i) => i.recorded_at.slice(0, 10),
    sortValue: (i) => i.recorded_at,
    title: "When the assessment was recorded (UTC)",
    align: "left",
  },
  {
    id: "metric",
    label: "Assumption",
    kind: "category",
    read: (i) => driverLabel(i.driver),
    align: "left",
  },
  {
    id: "value",
    label: "Base · Y1",
    kind: "number",
    unit: "%",
    read: (i) => i.value,
  },
  {
    id: "source",
    label: "Report",
    kind: "category",
    read: (i) => i.report.period ?? i.report.title,
    align: "left",
  },
  {
    id: "status",
    label: "Status",
    kind: "category",
    read: status,
    align: "left",
  },
];
function Status({ item }: { item: Item }) {
  return (
    <span
      className={
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium " +
        (item.version
          ? "bg-primary/10 text-primary"
          : "bg-muted text-muted-foreground")
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {status(item)}
    </span>
  );
}

function Preview({ item: i, portfolio }: { item: Item; portfolio: string }) {
  const r = i.report;
  const changes = Object.entries(i.draft);
  const title = "mb-2 text-xs font-semibold text-muted-foreground";
  return (
    <div className="space-y-3 text-sm leading-relaxed wrap-anywhere">
      <div className="grid gap-4 md:grid-cols-[1fr_1.7fr_1.2fr]">
        <div>
          <h3 className={title}>Current model · r{r.revision_number}</h3>
          <strong>{driverLabel(i.driver)}</strong>
          <p className="text-xl font-semibold tabular-nums">
            {formatPercent(i.value, 3)}
          </p>
          <span className="text-xs text-muted-foreground">Base · Year 1</span>
        </div>
        <div>
          <h3 className={title}>Issuer evidence · {r.period}</h3>
          <blockquote>“{r.passage}”</blockquote>
          <a
            href={r.url ?? undefined}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <FileText size={13} />
            {r.title} · {r.published_at ?? "Release date unavailable"} ↗
          </a>
          {r.comparison && (
            <p className="mt-2 text-xs text-muted-foreground">{r.comparison}</p>
          )}
        </div>
        <div>
          <h3 className={title}>Agent proposal</h3>
          <strong className="text-primary">
            {i.replacement !== null
              ? formatPercent(i.value, 3) +
                " → " +
                formatPercent(i.replacement, 3)
              : r.outcome === "RETAIN"
                ? "Keep current assumption"
                : r.outcome === "INSUFFICIENT_EVIDENCE"
                  ? "More evidence needed"
                  : "No numeric adjustment recorded"}
          </strong>
          {changes.length > 0 && (
            <div className="mt-2">
              <span className="text-xs font-medium text-muted-foreground">
                Working draft
              </span>
              {changes.map(([key, v]) => {
                const [s, d, y] = key.split(".");
                return (
                  <p key={key}>
                    {s} · {driverLabel(d)} · Y{y}{" "}
                    <strong>{formatPercent(v, 3)}</strong>
                  </p>
                );
              })}
            </div>
          )}
          {r.reopen_trigger && (
            <p className="mt-1 text-xs">{r.reopen_trigger}</p>
          )}
        </div>
      </div>
      {r.rationale && (
        <p className="whitespace-pre-line border-t pt-3">
          <strong>Assessment · </strong>
          {r.rationale}
        </p>
      )}
      {i.version > 0 && (
        <Link
          href={href(portfolio, r.assessment_id, true)}
          className="inline-flex items-center gap-1 text-xs text-primary"
        >
          <MessagesSquare size={14} />
          Discussion history
        </Link>
      )}
    </div>
  );
}
function outcome(t: Thread) {
  const step = t.steps.findLast(
    (s) => s.action !== "ask" && s.action !== "link_year",
  );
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
                {s.year_one && (
                  <p className="text-xs text-muted-foreground">
                    Y1{" "}
                    {s.year_one.fiscal_year && "· FY" + s.year_one.fiscal_year}{" "}
                    · Ends {s.year_one.period_end}
                  </p>
                )}
                {s.mandate_version && (
                  <div className="text-sm">
                    <Link
                      className="text-primary underline"
                      href={`/portfolio/overview?portfolio=${portfolio}&strategyVersion=${s.mandate_version}#portfolio-strategy`}
                    >
                      Strategy v{s.mandate_version}
                    </Link>
                    {s.strategy_reason && (
                      <MarkdownDocument value={s.strategy_reason} />
                    )}
                  </div>
                )}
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
                  Object.entries(s.note)
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k}>
                        <strong>{driverLabel(k)}</strong>
                        <MarkdownDocument value={v} />
                      </div>
                    ))}
                {s.proposal_id && (
                  <Link
                    className="inline-block text-primary underline"
                    href={`/portfolio/company/${selected.company_id}?view=valuation&listing=${selected.listing_id}&model=${selected.model_id}&desk=reviews&proposal=${s.proposal_id}#model-proposals-title`}
                  >
                    {s.decision ?? "Proposal"} ↗
                  </Link>
                )}
                {s.decided_at && (
                  <div>
                    {dateTime(s.decided_at)}
                    {s.decision_note && (
                      <MarkdownDocument value={s.decision_note} />
                    )}
                  </div>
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
