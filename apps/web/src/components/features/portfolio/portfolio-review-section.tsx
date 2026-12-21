"use client";

import type { components } from "@portfolio/contracts";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ClipboardList,
  MessageSquareText,
  Radar,
  Newspaper,
  Shield,
  TrendingUp,
} from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { PageSection } from "@/components/app/page-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import { dateOnly, statusLabel } from "@/lib/display";
import {
  isModelRevisionProposalList,
  isObservationProposalList,
  isRecord,
  isResearchQueue,
  isResearchTriggerReadResult,
  isResearchTriggerRefreshResult,
} from "@/lib/domain-contracts";
import {
  isEarningsInbox,
  isReleaseDrafts,
  type EarningsInbox,
} from "@/lib/earnings-inbox";
import {
  executionChallengeListPath,
  executionChallengeRefreshInterval,
  isExecutionChallengeList,
} from "@/lib/execution-challenge";
import { cn } from "@/lib/utils";
import { SharedExposures } from "../investor-agents/shared-exposures";
import { CompanyRefreshAction } from "../operations/company-refresh-action";
import { HoldingPriceAnalysis } from "./portfolio-review-price-analysis";
import { usePortfolioSession } from "./portfolio-session";
import {
  earningsReviewHref,
  executionChallengeReviewItem,
  isSheetModelReviews,
  isSheetResearchReviews,
  isSheetRiskReviews,
  portfolioReviewItems,
  reviewHoldings,
  reviewKinds,
  type ReviewItem,
  type ReviewKind,
} from "./portfolio-review-data";
import type { PortfolioHoldingRow } from "./portfolio-data";

const cardStyles = {
  Challenge: { Icon: MessageSquareText, tone: "text-primary bg-primary/10" },
  Earnings: { Icon: Newspaper, tone: "text-primary bg-primary/10" },
  Estimate: { Icon: TrendingUp, tone: "text-info bg-info/10" },
  KPI: { Icon: Activity, tone: "text-warning bg-warning/10" },
  "Model update": { Icon: BarChart3, tone: "text-primary bg-primary/10" },
  Research: { Icon: ClipboardList, tone: "text-info bg-info/10" },
  Risk: { Icon: Shield, tone: "text-warning bg-warning/10" },
} satisfies Record<ReviewKind, { Icon: typeof Newspaper; tone: string }>;

const reviewStatus: Record<string, string> = {
  PENDING: "Awaiting review",
  READY: "Ready for review",
  CONFLICT: "Conflicting evidence",
  INVALID: "Needs correction",
  STALE_BASELINE: "Baseline changed",
  RETAIN: "Kept",
  KEEP: "Kept",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
};

function ReviewSurface({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  const style =
    "group flex h-full min-w-0 flex-col gap-3 rounded-xl border bg-card p-4";
  return href ? (
    <Link
      href={href}
      prefetch={false}
      className={cn(
        style,
        "hover:border-primary/45 hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
      )}
    >
      {children}
    </Link>
  ) : (
    <div className={style}>{children}</div>
  );
}

function ReviewCard({ item }: { item: ReviewItem }) {
  const { Icon, tone } = cardStyles[item.kind];
  const priority = item.impact?.priority;
  const consequence =
    priority === "hurdle"
      ? "Crosses return hurdle"
      : priority === "material"
        ? "Material evidence"
        : null;
  const action = item.reviewed
    ? item.kind === "Earnings"
      ? "View reviewed earnings"
      : "View decision"
    : item.id.startsWith("draft:")
      ? "Resume earnings draft"
      : item.kind === "KPI"
        ? "Review KPI proposal"
        : `Review ${item.kind.toLowerCase()}`;
  return (
    <li className="min-w-0">
      <ReviewSurface href={item.href}>
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-lg",
              tone,
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-xs font-medium text-muted-foreground">
                {item.kind}
              </span>
              <Badge variant={item.reviewed ? "outline" : "secondary"}>
                {reviewStatus[item.status] ?? statusLabel(item.status)}
              </Badge>
            </div>
            <h3
              className={cn(
                "mt-1 break-words text-base font-semibold leading-snug",
                item.kind === "Challenge" && "line-clamp-2",
              )}
            >
              {item.title}
            </h3>
          </div>
          {item.href && (
            <ArrowUpRight
              className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
              aria-hidden="true"
            />
          )}
        </div>
        {(consequence || item.impact?.detail) && (
          <div className="space-y-1">
            {consequence && (
              <p className="text-xs font-semibold text-warning">
                {consequence}
              </p>
            )}
            {item.impact?.detail && (
              <p
                className={cn(
                  "break-words text-sm tabular-nums",
                  priority ? "font-medium" : "text-muted-foreground",
                )}
              >
                {item.impact.detail}
              </p>
            )}
          </div>
        )}
        {item.fact && (
          <p className="break-words text-sm font-medium tabular-nums">
            {item.fact}
          </p>
        )}
        {item.summary && (
          <p className="line-clamp-3 break-words text-sm leading-5 text-muted-foreground">
            {item.summary}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-t pt-2.5 text-xs">
          <span className="break-words font-medium">{item.subject}</span>
          {item.date && (
            <time className="text-muted-foreground" dateTime={item.date}>
              {dateOnly(item.date)}
            </time>
          )}
        </div>
        {item.href && (
          <span className="text-xs font-medium text-primary group-hover:underline">
            {action}
          </span>
        )}
      </ReviewSurface>
    </li>
  );
}

function HoldingReviewActions({
  portfolioId,
  holdings,
  inbox,
  onScanned,
  onChecked,
}: {
  portfolioId: string;
  holdings: PortfolioHoldingRow[];
  inbox?: EarningsInbox;
  onScanned: () => void;
  onChecked: () => void;
}) {
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState<"signals" | "earnings" | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
    href?: string;
  }>();
  const sending = useRef(false);
  const companies = holdings.filter(
    ({ companyId, ticker }) => companyId && ticker,
  );
  const holding = companies.find(({ listingId }) => listingId === selected);
  const eligible =
    inbox?.portfolio_id === portfolioId
      ? inbox.rows.find(
          (row) =>
            row.listing_id === selected &&
            row.company_id === holding?.companyId &&
            row.release_check_available,
        )
      : undefined;

  async function run(kind: "signals" | "earnings") {
    if (
      !holding?.companyId ||
      sending.current ||
      (kind === "earnings" && !eligible)
    )
      return;
    sending.current = true;
    setBusy(kind);
    setMessage(undefined);
    try {
      if (kind === "signals") {
        const params = new URLSearchParams({
          company_id: holding.companyId,
          lookback_days: "30",
        });
        const response = await fetch(
          "/api/research/research-triggers/refresh?" + params,
          { method: "POST" },
        );
        const result: unknown = await response.json();
        if (
          !response.ok ||
          !isResearchTriggerRefreshResult(result) ||
          result.triggers.some(
            ({ company }) => company.id !== holding.companyId,
          )
        )
          throw new Error(
            "The evidence scan could not be verified. Reload the review feed before retrying.",
          );
        setMessage({
          text:
            holding.companyName +
            " · " +
            result.created +
            " new " +
            (result.created === 1 ? "signal" : "signals") +
            " · " +
            result.replayed +
            " already recorded.",
        });
        onScanned();
      } else {
        const response = await fetch(
          `/api/research/portfolios/${encodeURIComponent(portfolioId)}/earnings-inbox/check/${encodeURIComponent(holding.listingId)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          },
        );
        const result: unknown = await response.json();
        if (
          !response.ok ||
          !isRecord(result) ||
          result.listing !== eligible?.listing ||
          typeof result.message !== "string"
        )
          throw new Error(
            "The earnings check could not be verified. Check reviewer access and issuer coverage before retrying.",
          );
        setMessage({
          text: result.listing + " · " + result.message,
          href: earningsReviewHref(portfolioId, holding.listingId),
        });
        onChecked();
      }
    } catch (error) {
      setMessage({
        text:
          error instanceof Error
            ? error.message
            : "The review could not be confirmed.",
        error: true,
      });
    } finally {
      sending.current = false;
      setBusy(null);
    }
  }

  return (
    <details className="group/actions rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3.5 font-semibold hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Radar className="size-4 text-primary" aria-hidden="true" />
        Review a holding
        <ChevronDown
          className="ml-auto size-4 text-muted-foreground group-open/actions:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <section
        aria-label="Holding review actions"
        className="space-y-3 px-4 pb-4"
      >
        <div className="flex flex-wrap items-end gap-2 sm:gap-3">
          <label className="grid min-w-0 flex-1 basis-full gap-1 text-xs font-medium sm:basis-72">
            Holding
            <select
              className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm"
              value={holding?.listingId ?? ""}
              onChange={(event) => {
                setSelected(event.target.value);
                setMessage(undefined);
              }}
              disabled={Boolean(busy) || !companies.length}
            >
              <option value="">
                {companies.length
                  ? "Select a holding"
                  : "No company holdings available"}
              </option>
              {companies.map((row) => (
                <option key={row.listingId} value={row.listingId}>
                  {row.companyName} · {row.ticker}
                  {row.venue ? " · " + row.venue : ""}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            disabled={!holding || Boolean(busy)}
            onClick={() => void run("signals")}
          >
            {busy === "signals" ? "Scanning evidence…" : "Scan evidence"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!eligible || Boolean(busy)}
            onClick={() => void run("earnings")}
          >
            {busy === "earnings" ? "Checking earnings…" : "Check earnings"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {holding && !eligible
            ? "This listing has no available earnings check. Scan source changes for the company instead."
            : "Scan the company’s last 30 days of source changes or check the selected listing for a new earnings release."}
        </p>
        {message && (
          <div
            role={message.error ? "alert" : "status"}
            className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm"
          >
            <span>{message.text}</span>
            {message.href && (
              <Link
                href={message.href}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                View this listing’s earnings
              </Link>
            )}
          </div>
        )}
        {holding?.companyId && (
          <>
            <HoldingPriceAnalysis
              key={holding.listingId}
              portfolioId={portfolioId}
              companyId={holding.companyId}
              listingId={holding.listingId}
            />
            <CompanyRefreshAction
              key={holding.companyId}
              companyId={holding.companyId}
              secOnly
              workerOnly
            />
          </>
        )}
      </section>
    </details>
  );
}

function PortfolioReviewActions({ portfolioId }: { portfolioId: string }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="group/actions rounded-xl border bg-card"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3.5 font-semibold hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Shield className="size-4 text-primary" aria-hidden="true" />
        Review portfolio exposures
        <ChevronDown
          className="ml-auto size-4 text-muted-foreground group-open/actions:rotate-180"
          aria-hidden="true"
        />
      </summary>
      {opened && (
        <div className="px-4 pb-4">
          <SharedExposures
            portfolioId={portfolioId}
            detailsHref={`/portfolio/overview?portfolio=${encodeURIComponent(portfolioId)}#portfolio-risk`}
          />
        </div>
      )}
    </details>
  );
}

export function PortfolioReviewSection({
  shared,
  portfolioId,
  rows,
  followedChallengeId,
}: {
  portfolioId: string;
  rows: PortfolioHoldingRow[];
  shared?: components["schemas"]["VisitorReview"];
  followedChallengeId?: string;
}) {
  const session = `portfolio:review:${portfolioId}`;
  const [filter, setFilter] = usePortfolioSession<ReviewKind | "All">(
    session + ":type",
    "All",
  );
  const [phase, setPhase] = usePortfolioSession<"pending" | "recent">(
    session + ":phase",
    "pending",
  );
  const [selectedHolding, setHolding] = usePortfolioSession(
    session + ":holding",
    "",
  );
  const position = usePortfolioSession(session + ":page", {
    scope: "",
    page: 0,
  });
  const prefix = `portfolios/${encodeURIComponent(portfolioId)}/earnings-inbox`;
  const challenges = useResearch(
    executionChallengeListPath(portfolioId),
    isExecutionChallengeList,
    executionChallengeRefreshInterval,
  );
  const followedChallenge = useResearch(
    executionChallengeListPath(portfolioId, {
      challenge_id: followedChallengeId,
    }),
    isExecutionChallengeList,
    executionChallengeRefreshInterval,
    Boolean(followedChallengeId),
  );
  const followed = followedChallenge.data?.items.find(
    ({ id, portfolio_id }) =>
      id === followedChallengeId && portfolio_id === portfolioId,
  );
  const earnings = useResearch(prefix, isEarningsInbox);
  const drafts = useResearch(prefix + "/drafts", isReleaseDrafts);
  const queue = useResearch("research-queue", isResearchQueue);
  const signals = useResearch(
    "research-triggers?processing_state=OPEN&limit=500",
    isResearchTriggerReadResult,
  );
  const models = useResearch(
    "model-revision-proposals?limit=100",
    isModelRevisionProposalList,
  );
  const observations = useResearch(
    "company-observation-proposals?limit=100",
    isObservationProposalList,
  );
  const sheetModels = useResearch(
    "google-sheets-sync/candidates",
    isSheetModelReviews,
  );
  const sheetResearch = useResearch(
    "google-sheets-research-sync/candidates",
    isSheetResearchReviews,
  );
  const sheetRisk = useResearch(
    "google-sheets-risk-sync/candidates",
    isSheetRiskReviews,
  );
  const holdings = useMemo(() => reviewHoldings(rows), [rows]);
  const items: ReviewItem[] = shared
    ? shared.items
        .map<ReviewItem>((row, i) => ({
          id: "published-" + i,
          kind: "Earnings",
          companyId: row.name,
          subject: "Earnings review",
          title: row.name,
          status: row.status,
          date: row.published,
          summary: null,
          href: "",
          reviewed: ["Accepted", "Rejected", "Keep", "Reviewed"].includes(
            row.status,
          ),
        }))
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    : portfolioReviewItems({
        portfolioId,
        holdings,
        challenges: challenges.data?.items,
        earnings: earnings.data,
        drafts: drafts.data,
        queue: queue.data,
        triggers: signals.data?.triggers,
        models: models.data,
        observations: observations.data,
        sheetModels: sheetModels.data,
        sheetResearch: sheetResearch.data,
        sheetRisk: sheetRisk.data,
      });

  const sources = [
    ["execution challenges", challenges],
    ["earnings inbox", earnings],
    ["earnings drafts", drafts],
    ["review queue", queue],
    ["research signals", signals],
    ["model revisions", models],
    ["KPI proposals", observations],
    ["model inbox", sheetModels],
    ["research inbox", sheetResearch],
    ["risk inbox", sheetRisk],
  ] as const;
  const failures = sources.filter(([, state]) => state.error);
  const pending =
    !shared && sources.some(([, state]) => !state.data && !state.error);
  const kinds = reviewKinds.filter(
    (kind) =>
      kind !== "Challenge" ||
      filter === "Challenge" ||
      challenges.data?.enabled ||
      items.some((item) => item.kind === "Challenge"),
  );
  const choices = new Map(
    shared
      ? shared.items.map((r) => [r.name, r.name] as const)
      : holdings.flatMap(({ companyId, companyName }) =>
          companyId ? [[companyId, companyName] as const] : [],
        ),
  );
  const activeHolding = choices.has(selectedHolding) ? selectedHolding : "";
  const scoped = items.filter(
    ({ companyId }) => !activeHolding || activeHolding === companyId,
  );
  const openCount = scoped.filter(({ reviewed }) => !reviewed).length;
  const filtered = scoped.filter(
    (item) =>
      (phase === "recent") === Boolean(item.reviewed) &&
      (filter === "All" || item.kind === filter) &&
      item.id !== `challenge:${followed?.id}`,
  );
  const page = useListPage(
    filtered,
    JSON.stringify([phase, filter, activeHolding]),
    8,
    position,
  );

  return (
    <PageSection
      id="portfolio-decision-context"
      title="Review"
      contentClassName="space-y-5"
    >
      <section aria-label="Portfolio review feed" className="space-y-3">
        {followedChallengeId &&
          (followed ? (
            <ul
              aria-label="Followed challenge"
              className="grid gap-3 lg:grid-cols-2"
            >
              <ReviewCard item={executionChallengeReviewItem(followed)} />
            </ul>
          ) : (
            <PendingOrError
              error={
                followedChallenge.data
                  ? "This challenge could not be found."
                  : followedChallenge.error
              }
              retry={followedChallenge.retry}
            />
          ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex flex-wrap gap-1 rounded-lg bg-muted p-1"
            role="group"
            aria-label="Review status"
          >
            <button
              type="button"
              aria-pressed={phase === "pending"}
              onClick={() => setPhase("pending")}
              className="min-h-9 rounded-md px-2.5 text-sm font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground"
            >
              Needs review{!pending && ` · ${openCount}`}
            </button>
            <button
              type="button"
              aria-pressed={phase === "recent"}
              onClick={() => setPhase("recent")}
              className="min-h-9 rounded-md px-2.5 text-sm font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground"
            >
              Recent changes
            </button>
          </div>
          <select
            aria-label="Filter by holding"
            className="h-10 min-w-0 max-w-full rounded-lg border bg-background px-2.5 text-sm"
            value={activeHolding}
            onChange={(event) => setHolding(event.target.value)}
          >
            <option value="">All holdings</option>
            {[...choices]
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </div>
        {!shared && (
          <>
            <details className="rounded-lg border bg-card px-3 py-2">
              <summary className="cursor-pointer rounded-sm py-1 text-sm font-medium focus-visible:outline-ring">
                Run a check
              </summary>
              <div className="mt-2 space-y-2 border-t pt-2">
                <HoldingReviewActions
                  portfolioId={portfolioId}
                  holdings={holdings}
                  inbox={earnings.data}
                  onScanned={() => {
                    signals.retry();
                    queue.retry();
                  }}
                  onChecked={() => {
                    earnings.retry();
                    drafts.retry();
                  }}
                />
                <PortfolioReviewActions portfolioId={portfolioId} />
              </div>
            </details>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="flex flex-wrap gap-1 rounded-lg bg-muted p-1"
                role="group"
                aria-label="Review type"
              >
                {(["All", ...kinds] as const).map((kind) => (
                  <button
                    type="button"
                    key={kind}
                    aria-pressed={filter === kind}
                    onClick={() => setFilter(kind)}
                    className="min-h-8 rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
                  >
                    {kind}
                  </button>
                ))}
              </div>
              <Link
                className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                href={earningsReviewHref(portfolioId)}
              >
                Open earnings inbox
              </Link>
            </div>
          </>
        )}
        {failures.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 px-3 py-2 text-sm"
            role="status"
          >
            <span>
              Couldn’t load {failures.map(([name]) => name).join(", ")}.
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => failures.forEach(([, state]) => state.retry())}
            >
              Retry sources
            </Button>
          </div>
        )}
        {pending && (
          <p className="text-xs text-muted-foreground" role="status">
            Loading review sources…
          </p>
        )}
        {page.items.length ? (
          <ul className="grid gap-3 lg:grid-cols-2" aria-label="Review items">
            {page.items.map((item) => (
              <ReviewCard key={item.id} item={item} />
            ))}
          </ul>
        ) : !pending && failures.length < sources.length ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            {filter === "All" && !activeHolding
              ? failures.length
                ? "No items from the available sources."
                : phase === "recent"
                  ? "No completed reviews for current holdings."
                  : "No items need review for current holdings."
              : "No matching review items."}
          </p>
        ) : null}
        <ListPagination list={page} label="review items" />
      </section>
    </PageSection>
  );
}
