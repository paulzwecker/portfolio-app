"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { RefreshCw } from "lucide-react";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { MetricCard } from "@/components/app/metric-card";
import { PageHeader } from "@/components/app/page-header";
import { ServiceStatus } from "@/components/app/service-status";
import { PageSection } from "@/components/app/page-section";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AgentActivity } from "./agent-activity";
import { HoldingCoverage, useHoldingCoverage } from "./holding-coverage";
import { agentSupport, pipelineRows, severity } from "./pipeline-timeline";
import { ManualRefreshPanel } from "@/components/features/operations/manual-refresh-panel";
import { MarketRefreshPanel } from "@/components/features/operations/market-refresh-panel";
import { HistoricalBootstrapPanel } from "@/components/features/operations/historical-bootstrap-panel";
import { MarketScopePreview } from "@/components/features/operations/market-scope-preview";
import { CompanySecCoveragePanel } from "@/components/features/company/company-sec-coverage";
import { CompanyRefreshAction } from "@/components/features/operations/company-refresh-action";
import { useResearch } from "@/hooks/use-research";
import {
  isGoogleSheetsResearchCandidate,
  isGoogleSheetsResearchSyncStatus,
  isGoogleSheetsRiskCandidate,
  isGoogleSheetsRiskSyncStatus,
  isGoogleSheetsSyncCandidate,
  isGoogleSheetsSyncStatus,
  isRecurringOperationsStatus,
  isResearchAgentWorkEvent,
  type GoogleSheetsResearchCandidate,
  type GoogleSheetsRiskCandidate,
  type GoogleSheetsSyncCandidate,
  type ResearchAgentWorkEvent,
} from "@/lib/domain-contracts";
import { dateTime, statusLabel } from "@/lib/display";

const isGoogleSheetsSyncCandidates = (
  value: unknown,
): value is GoogleSheetsSyncCandidate[] =>
  Array.isArray(value) && value.every(isGoogleSheetsSyncCandidate);
const isGoogleSheetsResearchCandidates = (
  value: unknown,
): value is GoogleSheetsResearchCandidate[] =>
  Array.isArray(value) && value.every(isGoogleSheetsResearchCandidate);
const isGoogleSheetsRiskCandidates = (
  value: unknown,
): value is GoogleSheetsRiskCandidate[] =>
  Array.isArray(value) && value.every(isGoogleSheetsRiskCandidate);
const isRecentAgentEvents = (
  value: unknown,
): value is ResearchAgentWorkEvent[] =>
  Array.isArray(value) && value.every(isResearchAgentWorkEvent);

type CandidateState = { status: string; issue: string | null };
type SyncRunState = {
  status: string;
  started_at: string;
  completed_at: string | null;
  error_code: string | null;
  error_message: string | null;
  issue_count: number;
  candidate_count: number;
  new_count: number;
  unchanged_count: number;
};

type IntegrationSummary = {
  title: string;
  inbox: string;
  spreadsheetId?: string | null;
  spreadsheetUrl?: string | null;
  pollingSeconds?: number;
  configured?: boolean;
  credentialsAvailable?: boolean;
  lastRun?: SyncRunState | null;
  candidates?: CandidateState[];
  statusError?: string;
  candidatesError?: string;
};

export function OperationsOverview({ companyId }: { companyId?: string } = {}) {
  const coverage = useHoldingCoverage();
  const [view, setView] = useState("Pipelines");
  const [tool, setTool] = useState<"market" | "imports">();
  const [integration, setIntegration] = useState<string>();
  const [eventId, setEventId] = useState<string>();
  function navigate(name: string) {
    setView(name);
    setTool(undefined);
    setIntegration(undefined);
    setEventId(undefined);
    if (window.location.hash)
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
  }
  useEffect(() => {
    function followLink() {
      const hash = window.location.hash;
      if (hash === "#market-data-refresh" || hash === "#manual-refresh") {
        setView("Pipelines");
        setTool(hash === "#market-data-refresh" ? "market" : undefined);
      }
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, []);

  const recurring = useResearch(
    "recurring-operations/status",
    isRecurringOperationsStatus,
    (status) =>
      status?.jobs.some((job) => job.status === "RUNNING") ? 5000 : 60000,
  );
  const modelSync = useResearch(
    "google-sheets-sync/status",
    isGoogleSheetsSyncStatus,
    0,
    view === "Agents",
  );
  const modelCandidates = useResearch(
    "google-sheets-sync/candidates",
    isGoogleSheetsSyncCandidates,
    0,
    view === "Agents",
  );
  const researchSync = useResearch(
    "google-sheets-research-sync/status",
    isGoogleSheetsResearchSyncStatus,
    0,
    view === "Agents",
  );
  const researchCandidates = useResearch(
    "google-sheets-research-sync/candidates",
    isGoogleSheetsResearchCandidates,
    0,
    view === "Agents",
  );
  const riskSync = useResearch(
    "google-sheets-risk-sync/status",
    isGoogleSheetsRiskSyncStatus,
    0,
    view === "Agents",
  );
  const riskCandidates = useResearch(
    "google-sheets-risk-sync/candidates",
    isGoogleSheetsRiskCandidates,
    0,
    view === "Agents",
  );
  const agentEvents = useResearch(
    "research-agent-operations/events?limit=12",
    isRecentAgentEvents,
    0,
    view === "Agents",
  );
  const eventPage = useListPage(agentEvents.data ?? [], "", 4);

  const retryAll = () => {
    window.dispatchEvent(new Event("portfolio:data-refreshed"));
  };

  const header = (
    <>
      <PageHeader
        eyebrow="Operations"
        title="Data and integration status"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={retryAll}>
              <RefreshCw aria-hidden="true" />
              Refresh status
            </Button>
            <Button asChild>
              <Link href="/portfolio/research?view=reviews">
                Open research reviews
              </Link>
            </Button>
          </div>
        }
      />
      <nav
        aria-label="Operations views"
        className="grid grid-cols-4 gap-1 border-b pb-2 sm:flex sm:flex-wrap [&_button]:px-1 [&_button]:text-xs sm:[&_button]:px-3 sm:[&_button]:text-sm"
      >
        {["Pipelines", "Agents", "Holdings", "Service Connection"].map(
          (name) => (
            <Button
              key={name}
              size="sm"
              variant={view === name ? "secondary" : "ghost"}
              aria-label={name}
              aria-pressed={view === name}
              onClick={() => navigate(name)}
            >
              {name === "Service Connection" ? (
                <>
                  <span className="sm:hidden">Service</span>
                  <span className="hidden sm:inline">{name}</span>
                </>
              ) : (
                name
              )}
            </Button>
          ),
        )}
      </nav>
    </>
  );

  if (view === "Service Connection")
    return (
      <div className="space-y-4">
        {header}
        <section aria-label="Service connection" className="max-w-md">
          <ServiceStatus />
        </section>
        {recurring.data && (
          <Card className="shadow-none">
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
              <CardTitle className="text-base">Recurring worker</CardTitle>
              <StatusIndicator
                status={
                  recurring.data.enabled
                    ? recurring.data.worker_state
                    : "DISABLED"
                }
              />
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <StatusField
                  label="Started"
                  value={dateTime(recurring.data.worker_started_at)}
                />
                <StatusField
                  label="Last heartbeat"
                  value={dateTime(recurring.data.worker_last_seen_at)}
                />
                <StatusField
                  label="SEC user agent"
                  value={
                    recurring.data.sec_user_agent_configured
                      ? "Configured"
                      : "Not configured"
                  }
                />
                <StatusField
                  label="Sheets configuration"
                  value={
                    !recurring.data.google_sheets_configured
                      ? "Not configured"
                      : recurring.data.google_sheets_credentials_available
                        ? "Credentials available"
                        : "Credentials unavailable"
                  }
                />
                <StatusField
                  label="Sheets polling interval"
                  value={
                    recurring.data.google_sheets_configured
                      ? `${recurring.data.google_sheets_poll_seconds} seconds`
                      : "Not configured"
                  }
                />
                <StatusField
                  label="FMP consensus ingestion"
                  value={
                    recurring.data.fmp_consensus_ingestion_enabled
                      ? "Enabled"
                      : "Disabled"
                  }
                />
              </dl>
            </CardContent>
          </Card>
        )}
      </div>
    );
  if (view === "Holdings")
    return (
      <div className="min-w-0 space-y-4">
        {header}
        <HoldingCoverage
          key={coverage.id}
          coverage={coverage}
          jobs={recurring.data?.jobs ?? []}
        />
      </div>
    );
  if (tool === "imports")
    return (
      <div className="min-w-0 space-y-4">
        {header}
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate("Pipelines")}
        >
          ← Pipelines
        </Button>
        <MarketScopePreview />
        <HistoricalBootstrapPanel />
      </div>
    );
  if (!recurring.data)
    return (
      <div className="space-y-6">
        {header}
        {companyId && (
          <CompanySecCoveragePanel companyId={companyId} operations />
        )}
        <PendingOrError error={recurring.error} retry={retryAll} />
        {recurring.error && <MarketScopePreview />}
      </div>
    );

  const data = recurring.data;

  const problemJobs = pipelineRows(data).filter(
    (row) => !agentSupport(row.id) && severity(row.state) >= 3,
  );
  const integrationCards: IntegrationSummary[] = [
    {
      title: "Model proposals",
      inbox: modelSync.data?.sync_tab ?? "Model Sync Inbox",
      spreadsheetId: modelSync.data?.spreadsheet_id,
      spreadsheetUrl: modelSync.data?.spreadsheet_url,
      pollingSeconds: modelSync.data?.polling_interval_seconds,
      configured: modelSync.data?.configured,
      credentialsAvailable: modelSync.data?.credentials_available,
      lastRun: modelSync.data?.last_run,
      candidates: modelCandidates.data?.map(({ status, issue }) => ({
        status,
        issue,
      })),
      statusError: modelSync.error,
      candidatesError: modelCandidates.error,
    },
    {
      title: "Research and thesis proposals",
      inbox:
        researchSync.data?.research_inbox_tab ?? "Research / thesis inboxes",
      spreadsheetId: researchSync.data?.spreadsheet_id,
      spreadsheetUrl: researchSync.data?.spreadsheet_url,
      configured: researchSync.data?.configured,
      credentialsAvailable: researchSync.data?.credentials_available,
      lastRun: researchSync.data?.last_run,
      candidates: researchCandidates.data?.map(({ status, issue }) => ({
        status,
        issue,
      })),
      statusError: researchSync.error,
      candidatesError: researchCandidates.error,
    },
    {
      title: "Risk assessments",
      inbox: riskSync.data?.inbox_tab ?? "Risk Assessment Inbox",
      spreadsheetId: riskSync.data?.spreadsheet_id,
      spreadsheetUrl: riskSync.data?.spreadsheet_url,
      configured: riskSync.data?.configured,
      credentialsAvailable: riskSync.data?.credentials_available,
      lastRun: riskSync.data?.last_run,
      candidates: riskCandidates.data?.map(({ status, issue }) => ({
        status,
        issue,
      })),
      statusError: riskSync.error,
      candidatesError: riskCandidates.error,
    },
  ];
  const selected = integrationCards.find((i) => i.title === integration);
  const event = agentEvents.data?.find((e) => e.id === eventId);
  return (
    <div className="min-w-0 space-y-4">
      {header}
      {companyId && view === "Pipelines" && (
        <section aria-label="Company SEC refresh" className="space-y-4">
          <CompanySecCoveragePanel companyId={companyId} operations />
          <CompanyRefreshAction key={companyId} companyId={companyId} secOnly />
        </section>
      )}

      {view === "Pipelines" && (
        <section
          aria-label="Operational summary"
          className="grid grid-cols-2 gap-2 xl:grid-cols-4"
        >
          <MetricCard
            label="Market data"
            value={<StatusIndicator status={data.market_data.state} />}
            note={`Last success · ${dateTime(data.market_data.last_successful_update)}`}
          />
          <MetricCard
            label="Fresh prices"
            value={
              coverage.rows.length
                ? `${coverage.fresh} / ${coverage.rows.length}`
                : "—"
            }
            tone={coverage.fresh < coverage.rows.length ? "warning" : "default"}
            note={
              <button
                type="button"
                className="text-primary underline-offset-2 hover:underline"
                onClick={() => setView("Holdings")}
              >
                {coverage.overview.data?.portfolio.name ?? "Check holdings"} →
              </button>
            }
          />
          <MetricCard
            label="Job issues"
            value={String(problemJobs.length)}
            note="Includes overdue runs"
            tone={problemJobs.length ? "warning" : "default"}
          />
          <MetricCard
            label="Recurring worker"
            value={
              <StatusIndicator
                status={data.enabled ? data.worker_state : "DISABLED"}
              />
            }
            note={`Last heartbeat · ${dateTime(data.worker_last_seen_at)}`}
          />
        </section>
      )}

      {view === "Pipelines" && (
        <>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setTool(tool === "market" ? undefined : "market")}
            >
              {tool === "market" ? "Back to activity" : "Market diagnostics"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setTool("imports")}
            >
              Historical imports
            </Button>
          </div>
          {tool === "market" && (
            <MarketRefreshPanel status={data.market_data} />
          )}
        </>
      )}
      {view === "Agents" && (
        <>
          {coverage.id ? (
            <>
              <select
                aria-label="Portfolio"
                value={coverage.id}
                className="max-w-full rounded-lg border bg-card p-2 text-sm"
                onChange={(e) => coverage.setSelected(e.target.value)}
              >
                {coverage.portfolios.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <AgentActivity key={coverage.id} portfolio={coverage.id} />
            </>
          ) : coverage.portfolios.data ? (
            <p>No portfolio available.</p>
          ) : (
            <PendingOrError
              error={coverage.portfolios.error}
              retry={coverage.portfolios.retry}
            />
          )}
        </>
      )}
      <ManualRefreshPanel
        key={view}
        onHoldings={() => navigate("Holdings")}
        dashboard={data}
        view={view}
        workerEnabled={data.enabled}
        manualRunnerEnabled={data.manual_operations_enabled}
        workbookSyncEnabled={data.workbook_sync_enabled}
        workbookSourceConfigured={data.portfolio_workbook_source_configured}
        workbookCredentialsAvailable={
          data.portfolio_workbook_credentials_available
        }
      />

      {view === "Agents" && (
        <section className="space-y-2">
          <h2 className="font-semibold">Workbook inboxes</h2>
          <ResponsiveDataTable
            caption="Workbook inboxes"
            rows={integrationCards}
            getRowKey={(i) => i.title}
            columns={[
              {
                id: "title",
                header: "Workbook",
                render: (i) => (
                  <button
                    className="text-left text-primary underline"
                    onClick={() => setIntegration(i.title)}
                  >
                    {i.title}
                  </button>
                ),
              },
              {
                id: "status",
                header: "Connection",
                render: (i) => <StatusIndicator status={connectionState(i)} />,
              },
              {
                id: "poll",
                header: "Schedule",
                render: () =>
                  data.enabled && data.google_sheets_poll_seconds
                    ? "Every " + data.google_sheets_poll_seconds / 60 + " min"
                    : "Manual only",
              },
              {
                id: "latest",
                header: "Last sync",
                render: (i) =>
                  i.lastRun ? (
                    <>
                      {statusLabel(i.lastRun.status)}
                      <p className="text-xs">
                        {dateTime(
                          i.lastRun.completed_at ?? i.lastRun.started_at,
                        )}
                      </p>
                    </>
                  ) : i.statusError ? (
                    "Unavailable"
                  ) : (
                    "—"
                  ),
              },
              {
                id: "open",
                header: "Proposals",
                render: (i) => {
                  const counts = countCandidates(i.candidates);
                  return counts
                    ? counts.open +
                        " open · " +
                        counts.issues.length +
                        " issues"
                    : "—";
                },
              },
            ]}
          />
          {selected && (
            <DetailDrawer
              open
              title="Workbook details"
              onOpenChange={() => setIntegration(undefined)}
            >
              <IntegrationCard integration={selected} />
            </DetailDrawer>
          )}
        </section>
      )}
      {view === "Agents" && (
        <div className="mt-3">
          <PageSection
            title="Agent delivery and acknowledgments"
            description="See which research requests have reached an agent."
            actions={
              <Button asChild variant="outline">
                <Link href="/portfolio/research?view=changes">
                  Open research changes
                </Link>
              </Button>
            }
          >
            {agentEvents.error ? (
              <InlineUnavailable message="Agent event history is unavailable. Check the API and worker connection, then refresh." />
            ) : agentEvents.data?.length ? (
              <ResponsiveDataTable
                caption="Recent agent delivery and acknowledgment events"
                rows={eventPage.items}
                getRowKey={(e) => e.id}
                columns={[
                  {
                    id: "agent",
                    header: "Role",
                    render: (e) => (
                      <button
                        className="text-left text-primary underline"
                        onClick={() => setEventId(e.id)}
                      >
                        {statusLabel(e.agent_role)}
                      </button>
                    ),
                  },
                  {
                    id: "type",
                    header: "Work",
                    render: (e) => statusLabel(e.work_type),
                  },
                  {
                    id: "channel",
                    header: "Channel",
                    render: (e) =>
                      e.channel === "GOOGLE_SHEETS" ? "Google Sheets" : "API",
                  },
                  {
                    id: "state",
                    header: "Receipt",
                    render: (e) => statusLabel(e.event_type),
                  },
                  {
                    id: "at",
                    header: "Recorded",
                    render: (e) => dateTime(e.recorded_at),
                  },
                ]}
              />
            ) : agentEvents.data ? (
              <EmptyState
                title="No agent receipts recorded"
                description="Recent deliveries and acknowledgments will appear here."
              />
            ) : (
              <div
                role="status"
                className="rounded-md border p-4 text-sm text-muted-foreground"
              >
                Loading agent event history…
              </div>
            )}
            {event && (
              <DetailDrawer
                open
                title="Delivery receipt"
                onOpenChange={() => setEventId(undefined)}
              >
                <ol>
                  <AgentEventRow event={event} />
                </ol>
              </DetailDrawer>
            )}
            <ListPagination list={eventPage} label="research deliveries" />
          </PageSection>
        </div>
      )}
    </div>
  );
}

function connectionState(integration: IntegrationSummary) {
  return integration.configured === undefined
    ? "UNAVAILABLE"
    : !integration.configured
      ? "NOT_CONFIGURED"
      : integration.credentialsAvailable
        ? "CONFIGURED"
        : "BLOCKED";
}
function IntegrationCard({ integration }: { integration: IntegrationSummary }) {
  const counts = countCandidates(integration.candidates);
  return (
    <Card className="shadow-none">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="text-base">{integration.title}</CardTitle>
          <p className="mt-1 break-words text-xs text-muted-foreground">
            {integration.inbox}
          </p>
        </div>
        <StatusIndicator status={connectionState(integration)} />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border p-3">
          <p className="text-xs font-medium">Connection details</p>
          <div className="mt-3 space-y-2">
            {integration.statusError ? (
              <InlineUnavailable message="Connection status unavailable." />
            ) : (
              <p className="text-xs text-muted-foreground">
                {integration.configured
                  ? integration.credentialsAvailable
                    ? "Configuration and credentials are present; the last run below shows actual connection status."
                    : "Configuration exists, but credentials are unavailable."
                  : integration.configured === false
                    ? "This integration is not configured."
                    : "Status is still loading."}
              </p>
            )}
            {integration.spreadsheetId && (
              <StatusField
                label="Spreadsheet ID"
                value={integration.spreadsheetId}
              />
            )}
            {integration.pollingSeconds !== undefined && (
              <StatusField
                label="Polling interval"
                value={`${integration.pollingSeconds} seconds`}
              />
            )}
            {integration.spreadsheetUrl && (
              <Link
                href={integration.spreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-8 items-center text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                Open configured workbook
                <span className="sr-only"> for {integration.title}</span>
              </Link>
            )}
          </div>
        </div>
        {integration.lastRun ? (
          <div className="rounded-md border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium">Latest check</span>
              <StatusIndicator status={integration.lastRun.status} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <StatusField
                label="Started"
                value={dateTime(integration.lastRun.started_at)}
              />
              <StatusField
                label="Completed"
                value={dateTime(integration.lastRun.completed_at)}
              />
              <StatusField
                label="Candidates"
                value={String(integration.lastRun.candidate_count)}
              />
              <StatusField
                label="Run issues"
                value={String(integration.lastRun.issue_count)}
              />
            </dl>
            {(integration.lastRun.error_message ||
              integration.lastRun.error_code) && (
              <p className="mt-3 break-words text-xs text-warning">
                {integration.lastRun.error_message ??
                  integration.lastRun.error_code}
              </p>
            )}
          </div>
        ) : integration.statusError ? null : (
          <div className="rounded-md border p-3 text-xs text-muted-foreground">
            No synchronization run has been recorded.
          </div>
        )}
        {integration.candidatesError ? (
          <InlineUnavailable message="Candidate review counts unavailable." />
        ) : counts ? (
          <dl className="grid grid-cols-3 gap-2 text-xs">
            <StatusField label="Open" value={String(counts.open)} />
            <StatusField label="Conflicts" value={String(counts.conflicts)} />
            <StatusField label="Invalid" value={String(counts.invalid)} />
          </dl>
        ) : (
          <p className="text-xs text-muted-foreground">
            Loading candidate review states…
          </p>
        )}
        {counts?.issues.length ? (
          <ul className="space-y-1 rounded-md border border-warning/40 bg-warning/5 p-3 text-xs">
            {counts.issues.slice(0, 3).map((issue, index) => (
              <li key={`${issue.status}-${index}`} className="break-words">
                <span className="font-medium">
                  {statusLabel(issue.status)}:
                </span>{" "}
                {issue.issue ?? "No issue detail supplied."}
              </li>
            ))}
          </ul>
        ) : null}
        <Button asChild variant="outline" className="w-full">
          <Link href="/portfolio/research?view=reviews">
            Open proposal review
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function countCandidates(candidates: CandidateState[] | undefined) {
  if (!candidates) return null;
  const conflicts = candidates.filter((candidate) =>
    ["CONFLICT", "STALE_BASELINE"].includes(candidate.status),
  );
  const invalid = candidates.filter(
    (candidate) => candidate.status === "INVALID",
  );
  const open = candidates.filter(
    (candidate) =>
      !["ACCEPTED", "REJECTED", "NO_CHANGES"].includes(candidate.status),
  );
  return {
    open: open.length,
    conflicts: conflicts.length,
    invalid: invalid.length,
    issues: [...conflicts, ...invalid],
  };
}

function AgentEventRow({ event }: { event: ResearchAgentWorkEvent }) {
  return (
    <li className="rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{statusLabel(event.event_type)}</p>
          <p className="mt-1 break-words text-sm text-muted-foreground">
            {statusLabel(event.agent_role)} · {statusLabel(event.work_type)} ·{" "}
            {event.channel === "GOOGLE_SHEETS" ? "Google Sheets" : "API"}
          </p>
        </div>
        <StatusIndicator status={event.event_type} />
      </div>
      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <StatusField label="Recorded" value={dateTime(event.recorded_at)} />
        {event.proposal_domain && (
          <StatusField
            label="Proposal domain"
            value={statusLabel(event.proposal_domain)}
          />
        )}
        {event.blocker_code && (
          <StatusField
            label="Blocker"
            value={statusLabel(event.blocker_code)}
          />
        )}
      </dl>
      {event.reason && (
        <p className="mt-2 break-words text-sm">{event.reason}</p>
      )}
      <div className="mt-3 text-xs">
        <p className="font-medium">Delivery references</p>
        <dl className="mt-2 grid gap-2">
          <StatusField label="Work key" value={event.work_key} />
          {event.proposal_candidate_id && (
            <StatusField
              label="Candidate reference"
              value={event.proposal_candidate_id}
            />
          )}
        </dl>
      </div>
    </li>
  );
}

function InlineUnavailable({ message }: { message: string }) {
  return (
    <p
      role="status"
      className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs"
    >
      {message}
    </p>
  );
}

function StatusField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words font-medium">{value}</dd>
    </div>
  );
}
