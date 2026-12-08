"use client";

import { useEffect, useState } from "react";
import { PageSection } from "@/components/app/page-section";
import { PendingOrError, EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyFinancialStatements,
  isModelInputEvidenceList,
  type FinancialStatementCell,
  type FinancialStatementRow,
} from "@/lib/domain-contracts";
import { dateTime, statusLabel } from "@/lib/display";
import { FinancialPeriodControls } from "./financial-period-controls";
import { FilingIndex } from "../filing-index";
import { FilingHistory } from "../filing-history";
import { AnalystEvidencePanel } from "../analyst-evidence-panel";
import { AsmlIssuerDisclosures } from "./asml-issuer-disclosures";
import { AsmlMetricWorkspace } from "./asml-metric-workspace";
import { CompanyOperatingDriversWorkspace } from "../company-operating-drivers";
import { CompanySecCoveragePanel } from "../company-sec-coverage";
import {
  FinancialMetricSelector,
  type FinancialSourceKind,
  type Statement,
} from "./financial-metric-selector";
import type { FinancialComparisonMode } from "./financial-series";
import { FinancialStatementsTable } from "./financial-statements-table";
import { FinancialSeriesChart } from "./financial-series-chart";
import {
  FinancialSourceDrawer,
  type FinancialCellSelection,
} from "./financial-source-drawer";

const order = [
  "REVENUE",
  "GROSS_PROFIT",
  "OPERATING_INCOME",
  "NET_INCOME",
  "EPS",
  "EBIT",
  "EBITDA",
  "DILUTED_WEIGHTED_AVERAGE_SHARES",
  "DILUTED_SHARES",
  "CASH_AND_CASH_EQUIVALENTS",
  "CURRENT_DEBT",
  "NONCURRENT_DEBT",
  "OPERATING_CASH_FLOW",
  "CAPITAL_EXPENDITURES",
  "FREE_CASH_FLOW",
];

const financialSections = [
  ["statements", "Statements"],
  ["estimates", "Estimates & actuals"],
  ["filings", "Filings"],
] as const;

function AsmlOperatingReview({
  companyId,
  initiallyOpen,
  observationId,
}: {
  companyId: string;
  initiallyOpen: boolean;
  observationId?: string;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details
      id="operating-metrics"
      className="scroll-mt-20 rounded-xl border bg-card px-4 py-3"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="min-h-6 cursor-pointer text-sm font-medium">
        Operating KPIs &amp; model drivers
      </summary>
      {open && (
        <div className="mt-4">
          <CompanyOperatingDriversWorkspace
            companyId={companyId}
            observationId={observationId}
            showCharts={false}
          />
        </div>
      )}
    </details>
  );
}

export function FinancialStatementsWorkspace({
  companyId,
  asmlPilot = false,
  operatingReviewRequested = false,
  observationId,
}: {
  companyId: string;
  asmlPilot?: boolean;
  operatingReviewRequested?: boolean;
  observationId?: string;
}) {
  const [chosenSection, setSection] = useState<
    "statements" | "estimates" | "filings" | null
  >(null);
  const [statementsOpen, setStatementsOpen] = useState(false);
  const [filingsOpen, setFilingsOpen] = useState(false);
  useEffect(() => {
    if (asmlPilot) return;
    function followAnchor() {
      const { hash } = window.location;
      if (hash === "#reported-fundamentals" || hash === "#research-forecasts")
        setSection("statements");
      else if (hash === "#consensus-estimates") setSection("estimates");
    }
    followAnchor();
    window.addEventListener("hashchange", followAnchor);
    return () => window.removeEventListener("hashchange", followAnchor);
  }, [asmlPilot]);
  const [periodType, setPeriodType] = useState<"ANNUAL" | "QUARTERLY">(
    "ANNUAL",
  );
  const [range, setRange] = useState(10);
  const [cutoff, setCutoff] = useState("");
  const evidenceState = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    asmlPilot || (!cutoff && chosenSection !== "filings"),
  );
  const section = cutoff
    ? "statements"
    : (chosenSection ??
      (evidenceState.data?.length ? "estimates" : "statements"));
  const showStatements = asmlPilot ? statementsOpen : section === "statements";
  const [statement, setStatement] = useState<Statement>("INCOME_STATEMENT");
  const [sources, setSources] = useState<FinancialSourceKind[]>([
    "REPORTED_ACTUAL",
    "CONSENSUS",
    "AGENT_FORECAST",
  ]);
  const [comparisonMode, setComparisonMode] =
    useState<FinancialComparisonMode>("SEPARATE");
  const [selection, setSelection] = useState<string[] | null>(null);
  const [inspected, setInspected] = useState<FinancialCellSelection | null>(
    null,
  );
  const [drawer, setDrawer] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const params = new URLSearchParams({
    period_type: periodType,
    period_limit: String(range),
  });
  if (cutoff) {
    params.set("as_of", cutoff);
    params.set("known_at", `${cutoff}T23:59:59.999Z`);
  }
  const state = useResearch(
    `companies/${companyId}/financial-statements?${params}`,
    isCompanyFinancialStatements,
    0,
    showStatements,
  );
  const data = state.data;
  const demoEstimates = data?.consensus?.providers.find(
    (provider) =>
      provider.selected &&
      provider.provider_id === "eodhd_demo_estimates" &&
      provider.observation_count > 0,
  );
  const allRows = (data?.rows ?? [])
    .slice()
    .sort(
      (a, b) =>
        order.indexOf(a.metric) - order.indexOf(b.metric) ||
        a.source_kind.localeCompare(b.source_kind) ||
        a.id.localeCompare(b.id),
    );
  const periodEnds = new Set(
    (data?.periods ?? []).map((period) => period.period_end),
  );
  const chartable = (row: FinancialStatementRow) =>
    row.cells.some(
      (cell) =>
        periodEnds.has(cell.period_end) &&
        cell.status === "AVAILABLE" &&
        cell.value !== null,
    );
  const defaultRows = allRows.filter(
    (row) => row.source_kind === "REPORTED_ACTUAL" && chartable(row),
  );
  const preferredRows = defaultRows.filter((row) =>
    ["REVENUE", "OPERATING_INCOME"].includes(row.metric),
  );
  const fallbackRows = defaultRows.length
    ? defaultRows
    : allRows.filter(chartable);
  const pairedActual = defaultRows.find((actual) =>
    allRows.some(
      (row) =>
        chartable(row) &&
        row.source_kind === "CONSENSUS" &&
        row.metric === actual.metric &&
        row.unit === actual.unit &&
        row.currency === actual.currency,
    ),
  );
  const metricPair = pairedActual
    ? [
        pairedActual,
        ...allRows.filter(
          (row) =>
            row.source_kind !== "REPORTED_ACTUAL" &&
            row.metric === pairedActual.metric &&
            row.unit === pairedActual.unit &&
            row.currency === pairedActual.currency &&
            chartable(row),
        ),
      ]
    : [];
  const selected =
    selection ??
    (metricPair.length
      ? metricPair.slice(0, 6)
      : (preferredRows.length ? preferredRows : fallbackRows).slice(0, 2)
    ).map((row) => row.id);
  const hasAlignedCells = allRows.some((row) =>
    row.cells.some((cell) => periodEnds.has(cell.period_end)),
  );
  const chartAvailable =
    !asmlPilot &&
    allRows.filter((row) => sources.includes(row.source_kind)).some(chartable);
  const visibleRows = allRows.filter((row) => {
    if (!sources.includes(row.source_kind)) return false;
    if (statement === "ESTIMATES") return row.source_kind !== "REPORTED_ACTUAL";
    return row.statement === statement;
  });
  const chartRows = allRows.filter(
    (row) => selected.includes(row.id) && sources.includes(row.source_kind),
  );
  const chartBases = new Set(
    chartRows.map((row) => `${row.currency ?? "unknown"}:${row.unit}`),
  );
  const canCompare = chartRows.length > 1 && chartBases.size > 1;
  const toggle = (id: string) => {
    setNotice(null);
    if (!selected.includes(id) && selected.length >= 6) {
      setNotice(
        "Select up to six series. Remove a selected metric before adding another.",
      );
      return;
    }
    setSelection(
      selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id],
    );
  };
  const inspect = (
    row: FinancialStatementRow,
    cell: FinancialStatementCell,
  ) => {
    setInspected({ rowId: row.id, periodEnd: cell.period_end });
    setDrawer(true);
  };
  const StatementSection = asmlPilot ? "details" : "div";
  const FilingSection = asmlPilot ? "details" : "div";
  return (
    <section id="reported-fundamentals" className="scroll-mt-5">
      <PageSection
        title={
          asmlPilot
            ? "Financials"
            : section === "estimates"
              ? "Analyst estimates & reported actuals"
              : section === "filings"
                ? "Company filings"
                : "Financial statements"
        }

        contentClassName="space-y-4"
        actions={
          !asmlPilot &&
          section === "statements" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setInspected(null);
                setDrawer(true);
              }}
              disabled={!data}
            >
              Sources & alignment
            </Button>
          )
        }
      >
        {!asmlPilot && (
          <nav
            aria-label="Financial information"
            className="flex gap-1 overflow-x-auto border-b"
          >
            {financialSections.map(([id, label]) => (
              <button
                key={id}
                type="button"
                disabled={Boolean(cutoff) && id !== "statements"}
                title={
                  cutoff && id !== "statements"
                    ? "Choose Latest known to view current estimates and filings"
                    : undefined
                }
                aria-pressed={section === id}
                onClick={() => setSection(id)}
                className={`min-h-10 shrink-0 border-b-2 px-3 text-sm font-medium ${section === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
        {asmlPilot && (
          <>
            <div id="research-forecasts" className="scroll-mt-20" />
            <div id="consensus-estimates" className="scroll-mt-20">
              <AsmlMetricWorkspace
                companyId={companyId}
                evidenceState={evidenceState}
              />
            </div>
            <AsmlOperatingReview
              key={
                operatingReviewRequested
                  ? (observationId ?? "linked")
                  : "closed"
              }
              companyId={companyId}
              initiallyOpen={operatingReviewRequested}
              observationId={observationId}
            />
            <AsmlIssuerDisclosures />
          </>
        )}
        {(asmlPilot || showStatements) && (
          <StatementSection
            className={
              asmlPilot
                ? "space-y-4 rounded-xl border bg-card px-4 py-3"
                : "space-y-4"
            }
            onToggle={
              asmlPilot
                ? (event) => {
                    if (event.currentTarget instanceof HTMLDetailsElement)
                      setStatementsOpen(event.currentTarget.open);
                  }
                : undefined
            }
          >
            {asmlPilot && (
              <summary className="min-h-6 cursor-pointer text-sm font-medium">
                Full statement tables
              </summary>
            )}
            {showStatements && (
              <>
                {asmlPilot && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      Source-aligned figures and point-in-time reporting.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!data}
                      onClick={() => {
                        setInspected(null);
                        setDrawer(true);
                      }}
                    >
                      Sources &amp; alignment
                    </Button>
                  </div>
                )}
                <FinancialPeriodControls
                  periodType={periodType}
                  onPeriodType={(value) => {
                    setPeriodType(value);
                    setRange(value === "ANNUAL" ? 10 : 16);
                  }}
                  range={range}
                  onRange={setRange}
                  cutoff={cutoff}
                  onCutoff={setCutoff}
                />
                {cutoff && (
                  <p role="note" className="text-sm text-warning">
                    Historical issuer attribution has not been verified for this
                    cutoff. Review source identities before relying on reported
                    values.
                  </p>
                )}
                {!data ? (
                  <PendingOrError {...state} />
                ) : (
                  <>
                    {demoEstimates && (
                      <p
                        role="note"
                        className="rounded-lg border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground"
                      >
                        <strong className="text-foreground">
                          EODHD demo · private evaluation.
                        </strong>{" "}
                        {demoEstimates.currency === null &&
                          "Estimate currency is unverified. "}
                        EPS accounting basis is unresolved.
                      </p>
                    )}
                    {!data.periods.length && (
                      <EmptyState
                        title="No aligned financial periods"
                        description="No reported results or forecasts are available for these dates."
                      />
                    )}
                    {data.periods.length > 0 && !hasAlignedCells && (
                      <EmptyState
                        title="No financial statement rows"
                        description="No reported results or forecasts are available for these dates."
                      />
                    )}
                    {hasAlignedCells && (
                      <>
                        {chartAvailable && (
                          <FinancialSeriesChart
                            key={`${periodType}:${range}:${cutoff}`}
                            data={data}
                            rows={chartRows}
                            onInspect={inspect}
                            onRemove={toggle}
                            comparisonMode={comparisonMode}
                          />
                        )}
                        {!asmlPilot && (
                          <div
                            id="research-forecasts"
                            className="scroll-mt-20"
                          />
                        )}
                        <FinancialMetricSelector
                          statement={statement}
                          onStatement={setStatement}
                          sources={sources}
                          onSource={(kind) =>
                            setSources(
                              sources.includes(kind)
                                ? sources.filter((item) => item !== kind)
                                : [...sources, kind],
                            )
                          }
                          comparisonMode={comparisonMode}
                          onComparisonMode={setComparisonMode}
                          canCompare={canCompare}
                          chartAvailable={chartAvailable}
                        />
                        {notice && (
                          <p role="status" className="text-sm text-warning">
                            {notice}
                          </p>
                        )}
                        {visibleRows.length ? (
                          <FinancialStatementsTable
                            data={data}
                            rows={visibleRows}
                            selected={selected}
                            onToggle={toggle}
                            onInspect={inspect}
                            chartAvailable={chartAvailable}
                          />
                        ) : (
                          <EmptyState
                            title={
                              statement === "ESTIMATES"
                                ? "No aligned estimates"
                                : `No ${statusLabel(statement).toLowerCase()} rows`
                            }
                            description="No figures match these statement and source selections."
                            actions={
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setInspected(null);
                                  setDrawer(true);
                                }}
                              >
                                Inspect coverage
                              </Button>
                            }
                          />
                        )}
                        <p className="text-xs text-muted-foreground">
                          Parentheses indicate negative amounts. A dash means
                          the value is unavailable.
                        </p>
                      </>
                    )}
                    <details className="rounded-xl border bg-card px-4 py-3 text-sm">
                      <summary className="cursor-pointer font-medium">
                        Coverage and reporting dates
                      </summary>
                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                          <span>
                            {cutoff
                              ? `Known in the app by ${cutoff} · publication cutoff also applied`
                              : "Latest known filings, analyst estimates and accepted research"}
                          </span>
                          {hasAlignedCells && data.latest_observed_at && (
                            <span>
                              Latest reported observation{" "}
                              {dateTime(data.latest_observed_at)}
                            </span>
                          )}
                          {demoEstimates?.latest_observed_at && (
                            <span>
                              Latest estimate retrieval{" "}
                              {dateTime(demoEstimates.latest_observed_at)}
                            </span>
                          )}
                        </div>
                        {demoEstimates && (
                          <p className="text-xs text-muted-foreground">
                            Revision history starts with captured snapshots. The
                            original values and basis are available in Sources
                            &amp; alignment.
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {allRows.some(
                            (row) =>
                              row.source_kind === "CONSENSUS" &&
                              row.cells.some((cell) =>
                                periodEnds.has(cell.period_end),
                              ),
                          )
                            ? "Consensus uses the selected provider only."
                            : "No eligible aligned analyst consensus."}{" "}
                          {allRows.some(
                            (row) =>
                              row.source_kind === "AGENT_FORECAST" &&
                              row.cells.some((cell) =>
                                periodEnds.has(cell.period_end),
                              ),
                          )
                            ? "Agent forecasts retain separate author/scenario rows."
                            : "No eligible aligned agent forecasts."}{" "}
                          Model projections require a verified fiscal anchor;
                          inspect their mapping status in Sources & alignment.
                        </p>
                      </div>
                    </details>
                    <FinancialSourceDrawer
                      data={data}
                      selection={inspected}
                      open={drawer}
                      onOpenChange={setDrawer}
                    />
                  </>
                )}
              </>
            )}
          </StatementSection>
        )}
        {!asmlPilot && section === "estimates" && (
          <div id="consensus-estimates" className="scroll-mt-20 space-y-4">
            <AnalystEvidencePanel companyId={companyId} state={evidenceState} />
          </div>
        )}
        {(asmlPilot || section === "filings") && (
          <FilingSection
            className={
              asmlPilot
                ? "space-y-4 rounded-xl border bg-card px-4 py-3"
                : "space-y-4"
            }
            onToggle={
              asmlPilot
                ? (event) => {
                    if (event.currentTarget instanceof HTMLDetailsElement)
                      setFilingsOpen(event.currentTarget.open);
                  }
                : undefined
            }
          >
            {asmlPilot && (
              <summary className="min-h-6 cursor-pointer text-sm font-medium">
                Filings
              </summary>
            )}
            {(!asmlPilot || filingsOpen) && (
              <>
                <FilingIndex key={companyId} companyId={companyId} />
                <FilingHistory companyId={companyId} />
                <CompanySecCoveragePanel companyId={companyId} />
              </>
            )}
          </FilingSection>
        )}
      </PageSection>
    </section>
  );
}
