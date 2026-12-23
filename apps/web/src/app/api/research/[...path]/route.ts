import { sourcePreview, sourceReceipt } from "@/lib/source-revisions";
import {
  progressMedia,
  isAgentStream,
  relayAgentReply,
} from "@/lib/agent-progress";
import {
  isStrategyHistory,
  validStrategyReply,
  validResearchReply,
} from "@/lib/strategy";
import { assumptionPath, calendarPath, validHubRead } from "@/lib/research-hub";
import { isOperationsCoverage } from "@/lib/domain-contracts";
import { investorAgentPath, isScopedAgentHistory } from "@/lib/investor-agents";
import {
  executionReviewPath,
  isExecutionReview,
  isProposalAllocation,
  proposalAllocationPath,
  isScopedExecutionReview,
} from "@/lib/execution-review";
import {
  isExecutionChallenge,
  isExecutionChallengeList,
} from "@/lib/execution-challenge";
import { isModelNarrative } from "@/lib/model-narrative";
import {
  isCaptureRequest,
  isDecisionRequest,
  isExpectationCapture,
  isExpectationCaptures,
  isExpectationComparisons,
  isExpectationReleases,
  isExpectationCrossChecks,
  isExpectationDecision,
  isExpectationDecisions,
} from "@/lib/earnings-expectations";
import { isHoldingDecisions } from "@/lib/portfolio-decisions";
import { isPortfolioRisk, riskWindows } from "@/lib/portfolio-risk";
import { isFilingHistory, isFilingPage } from "@/lib/filing-history";
import {
  isEarningsInbox,
  isReviewWorkspace,
  isEarningsBatch,
  isReleaseDrafts,
  isDraftPreview,
  isReleaseImpact,
} from "@/lib/earnings-inbox";
import {
  isLedgerPublicationPlan,
  isLedgerPublication,
  isLedgerOwnership,
} from "@/lib/ledger-publication-contracts";
import { isLedgerListingSearch } from "@/lib/ledger-listing-contracts";
import {
  isReturnHurdle,
  matchesReturnHurdleRequest,
  normalizedDecimalText,
} from "@/lib/return-hurdle-contracts";
import {
  isAttentionFeed,
  isGoogleSheetsConnectionTest,
  isGoogleSheetsPortfolioStatePublish,
  isGoogleSheetsSyncCandidate,
  isGoogleSheetsSyncCheck,
  isGoogleSheetsSyncRun,
  isGoogleSheetsSyncStatus,
  isGoogleSheetsThesisWatchPublish,
  isGoogleSheetsAgentWorkPublish,
  isGoogleSheetsRiskSyncStatus,
  isGoogleSheetsRiskSyncRun,
  isGoogleSheetsRiskCandidate,
  isGoogleSheetsRiskSyncCheck,
  isGoogleSheetsResearchCandidate,
  isGoogleSheetsResearchConnectionTest,
  isGoogleSheetsResearchSyncCheck,
  isGoogleSheetsResearchSyncRun,
  isGoogleSheetsResearchSyncStatus,
  isCompanyRiskAssessments,
  isCompanyAgentContext,
  isCompanyMetricActualList,
  isCompanyMetricDefinitionList,
  isPortfolioRiskAssessments,
  isDetail,
  isEvent,
  isFxObservation,
  isFxObservations,
  isListingMarketData,
  isCorporateActions,
  isMarketRefreshStatus,
  isHistoricalBootstrapReview,
  isMarketBootstrapScopePreview,
  isHistoricalBootstrapReconciliation,
  isOperationalJobRequest,
  isOperationalJobRequestList,
  isPortfolioMarketRefresh,
  isPortfolioMarketRefreshReceipt,
  isRecurringOperationsStatus,
  isResearchAgentWorkEvents,
  isGainHistory,
  isOverview,
  isPortfolios,
  isPortfolioLedgerAnchor,
  isPortfolioLedgerPreview,
  isLedgerCandidate,
  isLedgerCandidates,
  isSnapshotRead,
  isScoreCurrents,
  isScoreDefinitions,
  isScoreHistory,
  isScoreHistoryEntry,
  isCompanyModelOutputsCurrent,
  isCompanyFinancialModelMigration,
  isModelOutputHistory,
  isCompanyRankings,
  isRankingDefinitions,
  isRankingRun,
  isRankingRunDetail,
  isRankingRuns,
  isExecutionPaceRun,
  isExecutionPaceRunDetail,
  isExecutionPaceRuns,
  isCompanyExecutionPace,
  isUniverseExecutionPaceSummary,
  isUniverseRankingSummary,
  isUniverseMarketSummary,
  isUniverseEstimateMomentumSummary,
  isUniverseScoreSummary,
  isUniverseModelOutputSummary,
  isUniverse,
  isFinancialModel,
  isFinancialModels,
  isFinancialModelRevisionDetail,
  isFinancialModelRevisionHistory,
  isFinancialModelCalculationPreview,
  isDcfSensitivity,
  isFinancialModelContract,
  isFinancialModelContractPreview,
  isFinancialModelContractImport,
  isExtendedFinancialModel,
  isExtendedFinancialModels,
  isExtendedFinancialModelRevision,
  isAdditionalModelPortableContractResponse,
  isAdditionalModelContractPreview,
  isAdditionalModelContractImport,
  isModelRevisionProposalDecisionRead,
  isModelRevisionProposalList,
  isModelRevisionProposalPreviewRead,
  isModelRevisionProposalDetailRead,
  isObservationProposalList,
  isObservationProposalRead,
  isObservationProposalPreviewRead,
  isObservationProposalDecisionRead,
  isOwnerCashFlowCalculationPreview,
  isResidualIncomeCalculationPreview,
  isCompanyReportedFundamentals,
  isModelInputEvidenceList,
  isCompanySecCoverage,
  isCompanyRefreshOptions,
  isCompanyFinancialStatements,
  isCompanyConsensusEstimates,
  isCompanyDecisionEvaluation,
  isCompanyEstimateMomentum,
  isCompanyExpectedReturnHistory,
  isCompanyExpectedReturnAttribution,
  isCompanyTemporalAlignment,
  isCompanySourceDocuments,
  isCompanyResearch,
  isCandidatePipelineQueue,
  isCompanyCandidatePipeline,
  isCandidatePipelinePublicationResult,
  isResearchPublicationResult,
  isRecord,
  isCompanyInvestmentThesis,
  isInvestmentThesisPublicationResult,
  isResearchQueue,
  isResearchQueueCompletionResult,
  isResearchQueueHistory,
  isResearchTriggerReadResult,
  isResearchTriggerRefreshResult,
  isSourceDocument,
  isReportedFundamentalDefinitions,
} from "@/lib/domain-contracts";
import {
  isActivityApproval,
  isActivityDraft,
  isActivityHistory,
  isActivityPreview,
  isActivityReceipt,
  sameActivityDraft,
} from "@/lib/activity-capture-contracts";
import {
  isCorrectionPreviewRequest,
  isCorrectionRequest,
  isTransactionPage,
  isTransactionDetail,
  sameEditableDraft,
  isExportCorrectionPreview,
  transactionKinds,
} from "@/lib/transaction-history";
import { workspaceAccess } from "@/lib/server-access";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
const id = "[0-9a-fA-F-]{36}";
const historicalReconciliationPath = new RegExp(
  `^market-data/historical-bootstrap/${id}/checkpoints/${id}/reconciliation$`,
);
const sensitivityPath = new RegExp(`^financial-models/${id}/sensitivity$`);
const returnHurdlePath = new RegExp(`^financial-models/${id}/return-hurdle$`);
const observationProposalItemPath = new RegExp(
  `^company-observation-proposals/${id}$`,
);
const observationProposalDecisionPath = new RegExp(
  `^company-observation-proposals/${id}/(preview|accept|reject)$`,
);
const digest = "[0-9a-f]{64}";
const expectationUuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const capturePath = new RegExp(
  `^companies/${expectationUuid}/earnings-expectations$`,
  "i",
);
const decisionPath = new RegExp(
  `^companies/${expectationUuid}/earnings-expectations/${expectationUuid}/decisions$`,
  "i",
);
const comparisonPath = new RegExp(
  `^financial-models/${expectationUuid}/expectations/${expectationUuid}/(comparisons|releases|cross-checks)$`,
  "i",
);
const sourceRevisionPath = new RegExp(
  `^canonical-financial-models/${id}/source-scenarios/revisions(/preview)?$`,
);
const narrativePath = new RegExp(
  `^financial-models/${expectationUuid}/narrative$`,
  "i",
);
const exactUuid = new RegExp(`^${expectationUuid}$`, "i");
const executionChallengesPath = new RegExp(
  `^portfolios/${expectationUuid}/execution-challenges$`,
  "i",
);
const executionChallengeDecisionPath = new RegExp(
  `^portfolios/${expectationUuid}/execution-challenges/${expectationUuid}/decision$`,
  "i",
);
const challengeFilters = ["run_id", "company_id", "challenge_id"] as const;

function isExecutionChallengeRequest(path: string, value: unknown): boolean {
  if (!isRecord(value) || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (executionChallengeDecisionPath.test(path)) {
    return (
      keys.every((key) => key === "action" || key === "note") &&
      (value.action === "ACCEPT" || value.action === "REJECT") &&
      (value.note === undefined ||
        value.note === null ||
        (typeof value.note === "string" && value.note.length <= 500))
    );
  }
  return (
    keys.length === 3 &&
    typeof value.run_id === "string" &&
    exactUuid.test(value.run_id) &&
    typeof value.company_id === "string" &&
    exactUuid.test(value.company_id) &&
    typeof value.question === "string" &&
    value.question.trim().length >= 10 &&
    value.question.length <= 1200
  );
}
const holdingSnapshotsPath = new RegExp(
  `^portfolios/${expectationUuid}/holding-snapshots$`,
  "i",
);
const holdingConfirmationPath = new RegExp(
  `^portfolios/${expectationUuid}/holding-confirmations$`,
  "i",
);
const activitiesPath = new RegExp(
  `^portfolios/${expectationUuid}/activity-captures$`,
  "i",
);
const activityReceiptPath = new RegExp(
  `^portfolios/${expectationUuid}/activity-captures/${expectationUuid}$`,
  "i",
);
const activityPreviewPath = new RegExp(
  `^portfolios/${expectationUuid}/activity-captures/preview$`,
  "i",
);
const transactionBase = `^portfolios/${expectationUuid}/transactions`;
const transactionsPath = new RegExp(transactionBase + "$", "i");
const transactionPath = new RegExp(
  transactionBase + `/${expectationUuid}$`,
  "i",
);
const correctionPath = new RegExp(
  transactionBase + `/${expectationUuid}/corrections$`,
  "i",
);
const correctionPreviewPath = new RegExp(
  transactionBase + `/${expectationUuid}/corrections/preview$`,
  "i",
);
const ledgerPreviewPath = new RegExp(`^portfolios/${id}/ledger/preview$`);
const portfolioRiskPath = new RegExp(`^portfolios/${id}/risk$`);
const portfolioMarketRefreshPath = new RegExp(
  `^portfolios/${id}/market-refresh$`,
);
const ledgerListingPath = new RegExp(`^portfolios/${id}/ledger/listings$`);
const ledgerCandidatesPath = new RegExp(`^portfolios/${id}/ledger/candidates$`);
const ledgerCandidatePath = new RegExp(
  `^portfolios/${id}/ledger/candidates/${id}$`,
);
const ledgerReviewPath = new RegExp(
  `^portfolios/${id}/ledger/candidates/${id}/review$`,
);
const ledgerPublicationPreviewPath = new RegExp(
  `^portfolios/${id}/ledger/candidates/${id}/publication-preview$`,
);
const ledgerPublishPath = new RegExp(
  `^portfolios/${id}/ledger/candidates/${id}/publish$`,
);
const ledgerOwnershipPath = new RegExp(`^portfolios/${id}/ledger/ownership$`);
const ledgerBodyPath = new RegExp(
  `^portfolios/${id}/ledger/(preview|candidates(?:/${id}/(?:review|publish))?)$`,
);
const releaseCheck = new RegExp(
  `^portfolios/${id}/earnings-inbox/check/${id}$`,
);
const releasePreview = new RegExp(
  `^portfolios/${id}/earnings-inbox/drafts/${id}/preview$`,
);
const sensitivity = new RegExp(
  `^portfolios/${id}/earnings-inbox/sensitivity/${id}$`,
);
const releasePublish = new RegExp(
  `^portfolios/${id}/earnings-inbox/drafts/${id}/publish$`,
);
const researchDiscussion = new RegExp(
  `^companies/${expectationUuid}/documents/discuss$`,
  "i",
);
const paperData = new RegExp(
  `^companies/${expectationUuid}/paper-data/${expectationUuid}$`,
);
const thesisEdit = new RegExp(
  `^companies/${expectationUuid}/thesis/edit$`,
  "i",
);
const documentRoute = (path: string) =>
  researchDiscussion.test(path) || thesisEdit.test(path);
const discussionPath = new RegExp(
  `^portfolios/${expectationUuid}/strategy/discuss$`,
  "i",
);
const strategyPath = new RegExp(
  `^portfolios/${expectationUuid}/strategy$`,
  "i",
);
const workspacePath = new RegExp(
  `^portfolios/${id}/earnings-inbox/workspaces/${id}$`,
);
function validWorkspace(path: string, data: unknown) {
  const parts = path.toLowerCase().split("/");
  return (
    isReviewWorkspace(data) &&
    data.portfolio_id === parts[1] &&
    data.assessment_id === parts[4]
  );
}
const draftList = new RegExp(`^portfolios/${id}/earnings-inbox/drafts$`);
const readable = new RegExp(
  `^(portfolios/${id}/market-refresh|portfolios/${id}/earnings-inbox/drafts|attention|candidate-pipeline|research-queue|research-queue/history|research-triggers|research-agent-operations/events|market-data/status|market-data/bootstrap-scope|market-data/historical-bootstrap|recurring-operations/status|operations/job-requests|operations/job-requests/${id}|universe|universe/score-summary|universe/ranking-summary|universe/execution-pace-summary|universe/market-summary|universe/estimate-momentum-summary|universe/model-output-summary|score-definitions|ranking-definitions|ranking-runs|ranking-runs/${id}|execution-pace-runs|execution-pace-runs/${id}|reported-fundamental-definitions|company-metric-definitions|model-revision-proposals|model-revision-proposals/${id}|company-observation-proposals|company-observation-proposals/${id}|google-sheets-sync/(status|runs|candidates|candidates/${id})|google-sheets-risk-sync/(status|runs|candidates|candidates/${id})|google-sheets-research-sync/(status|runs|candidates|candidates/${id})|portfolios|research-revisions|investment-thesis-revisions|companies/${id}|companies/${id}/(agent-context|metric-observations|candidate-pipeline|research|thesis|risk-assessments|market-data|filing-history|filing-documents|model-input-evidence|sec-coverage|refresh-options|job-requests|reported-fundamentals|financial-statements|source-documents|consensus-estimates|estimate-momentum|execution-pace|expected-return-history|expected-return-attribution|temporal-alignment|forecast-accuracy|decision-evaluation|scores/(current|history)|rankings|model-outputs/(current|history)|model-migration-status|financial-models|canonical-financial-models)|financial-models/${id}(/sensitivity|/return-hurdle|/contract|/revisions(/${id})?)?|canonical-financial-models/${id}(/contract(/(preview|import))?|/revisions/${id})?|listings/${id}/(market-data|corporate-actions)|fx-observations|portfolios/${id}/(earnings-inbox|decisions|overview|operations-coverage|gain-history|risk-assessments|ledger/anchor|ledger/listings|ledger/ownership|ledger/candidates(?:/${id}(?:/publication-preview)?)?))$`,
);
const earningsBatchPath = new RegExp(
  `^portfolios/${id}/earnings-inbox/(preview|publish)$`,
);
const writable = new RegExp(
  `^(portfolios/${id}/market-refresh|portfolios/${id}/earnings-inbox/(check/${id}|sensitivity/${id}|drafts/${id}/(preview|publish)|preview|publish)|operations/job-requests|operations/job-requests/${id}/retry|research-queue/${digest}/complete|research-triggers/refresh|research-revisions|investment-thesis-revisions|model-revision-proposals/${id}/(preview|accept|reject)|company-observation-proposals/${id}/(preview|accept|reject)|companies/${id}/(candidate-pipeline-revisions|lifecycle-transitions|score-assessments|source-documents|financial-models|financial-models/preview|canonical-financial-models/(owner-cash-flow|residual-income)(/preview)?)|financial-models/${id}/(revisions|revisions/preview|contract/(preview|import))|canonical-financial-models/${id}/(owner-cash-flow|residual-income)/revisions(/preview)?|canonical-financial-models/${id}/contract/(preview|import)|google-sheets-agent-operations/(DATA_UNIVERSE_STEWARD|PORTFOLIO_THESIS_SENTINEL|MODEL_ALLOCATION_STEWARD)/work/publish|google-sheets-sync/(connection-test|check|thesis-watch/publish|portfolio-state/publish|candidates/${id}/(preview|accept|reject))|google-sheets-risk-sync/(connection-test|check|candidates/${id}/(preview|accept|reject))|google-sheets-research-sync/(connection-test|check|candidates/${id}/(preview|accept|reject))|ranking-runs|execution-pace-runs|fx-observations|portfolios/${id}/holding-snapshots|portfolios/${id}/ledger/(preview|candidates(?:/${id}/(?:review|publish))?))$`,
);

function snapshotValidationMessage(data: unknown): string {
  const issues = isRecord(data) ? data.detail : null;
  const loc =
    Array.isArray(issues) && isRecord(issues[0]) ? issues[0].loc : null;
  if (Array.isArray(loc) && loc[0] === "body") {
    const [, field, index] = loc;
    if (Number.isSafeInteger(index) && index >= 0 && index < 1000) {
      if (field === "positions")
        return `Check the listing and quantity in position ${index + 1}.`;
      if (field === "cash_positions")
        return `Check the currency and balance in cash row ${index + 1}.`;
    }
    if (field === "reason")
      return "Enter a confirmation reason of up to 1,000 characters.";
    if (field === "effective_at")
      return "The API rejected the confirmation time. Refresh the app before confirming again.";
  }
  return "Check that every listing and cash currency appears once and has a non-negative balance or quantity.";
}

function matchesOwnerConfirmation(
  submitted: unknown,
  receipt: unknown,
): boolean {
  if (
    !isRecord(submitted) ||
    !isSnapshotRead(receipt) ||
    receipt.id === submitted.expected_snapshot_id ||
    receipt.actor !== "LOCAL_USER" ||
    receipt.source !== "web-holdings-confirmation" ||
    receipt.completeness !== "COMPLETE" ||
    typeof submitted.reason !== "string" ||
    receipt.reason !== submitted.reason.trim()
  )
    return false;
  function rowsMatch(
    expected: unknown,
    saved: unknown[],
    key: string,
    amount: string,
  ) {
    if (!Array.isArray(expected) || expected.length !== saved.length)
      return false;
    const values = new Map<string, string>();
    for (const row of saved) {
      if (
        !isRecord(row) ||
        typeof row[key] !== "string" ||
        typeof row[amount] !== "string"
      )
        return false;
      const value = normalizedDecimalText(row[amount]);
      if (value === null || values.has(row[key].toLowerCase())) return false;
      values.set(row[key].toLowerCase(), value);
    }
    for (const row of expected) {
      if (
        !isRecord(row) ||
        typeof row[key] !== "string" ||
        typeof row[amount] !== "string" ||
        values.get(row[key].toLowerCase()) !==
          normalizedDecimalText(row[amount]) ||
        !values.delete(row[key].toLowerCase())
      )
        return false;
    }
    return true;
  }
  return (
    rowsMatch(
      submitted.positions,
      receipt.positions,
      "listing_id",
      "quantity",
    ) &&
    rowsMatch(
      submitted.cash_positions,
      receipt.cash_positions,
      "currency",
      "balance",
    )
  );
}

function legacySnapshotInstant(
  data: unknown,
  dateHeader: string | null,
): string | null {
  const issues = isRecord(data) ? data.detail : null;
  if (!Array.isArray(issues) || issues.length !== 1 || !dateHeader) return null;
  const issue = issues[0];
  if (
    !isRecord(issue) ||
    issue.type !== "datetime_from_date_parsing" ||
    issue.input !== "now" ||
    !Array.isArray(issue.loc) ||
    issue.loc.length !== 2 ||
    issue.loc[0] !== "body" ||
    issue.loc[1] !== "effective_at"
  )
    return null;
  const instant = new Date(dateHeader);
  if (
    !Number.isFinite(instant.getTime()) ||
    instant.toUTCString() !== dateHeader ||
    Math.abs(Date.now() - instant.getTime()) > 60_000
  )
    return null;
  return instant.toISOString();
}

function validWrite(path: string, data: unknown): boolean {
  if (strategyPath.test(path))
    return isStrategyHistory(data) && data.portfolio_id === path.split("/")[1];
  if (workspacePath.test(path)) return validWorkspace(path, data);
  if (executionReviewPath.test(path))
    return isScopedExecutionReview(path, data);
  if (investorAgentPath.test(path))
    return (
      isScopedAgentHistory(path, data) &&
      isRecord(data) &&
      data.latest != null &&
      (data.disposition === "CREATED" || data.disposition === "UNCHANGED")
    );
  if (narrativePath.test(path))
    return isInvestmentThesisPublicationResult(data);
  if (correctionPath.test(path))
    return (
      isTransactionDetail(data) &&
      data.id === path.split("/")[3].toLowerCase() &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (correctionPreviewPath.test(path))
    return isActivityPreview(data) || isExportCorrectionPreview(data);
  if (activityPreviewPath.test(path)) return isActivityPreview(data);
  if (activitiesPath.test(path))
    return (
      isActivityReceipt(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (capturePath.test(path))
    return (
      isExpectationCapture(data) &&
      data.company_id === path.split("/")[1].toLowerCase()
    );
  if (decisionPath.test(path))
    return (
      isExpectationDecision(data) &&
      data.company_id === path.split("/")[1].toLowerCase() &&
      data.capture_id === path.split("/")[3].toLowerCase()
    );
  if (releasePreview.test(path))
    return (
      isDraftPreview(data) && data.draft_id === path.split("/")[4].toLowerCase()
    );
  if (sensitivity.test(path)) return isReleaseImpact(data);
  if (releasePublish.test(path))
    return typeof data === "string" && new RegExp(`^${id}$`).test(data);
  if (releaseCheck.test(path))
    return (
      data !== null &&
      typeof data === "object" &&
      "message" in data &&
      typeof data.message === "string"
    );
  if (earningsBatchPath.test(path)) return isEarningsBatch(data);
  if (ledgerPublishPath.test(path))
    return (
      isLedgerPublication(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase() &&
      data.candidate_id === path.split("/")[4].toLowerCase()
    );
  if (ledgerPreviewPath.test(path)) return isPortfolioLedgerPreview(data);
  if (ledgerCandidatesPath.test(path) || ledgerReviewPath.test(path))
    return (
      isLedgerCandidate(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase() &&
      (path.split("/").length === 4 ||
        data.id === path.split("/")[4].toLowerCase())
    );
  if (path.startsWith("model-revision-proposals/")) {
    return path.endsWith("/preview")
      ? isModelRevisionProposalPreviewRead(data) &&
          data.proposal_id === path.split("/")[1]?.toLowerCase()
      : isModelRevisionProposalDecisionRead(data) &&
          data.proposal.id === path.split("/")[1]?.toLowerCase();
  }
  if (observationProposalDecisionPath.test(path)) {
    return path.endsWith("/preview")
      ? isObservationProposalPreviewRead(data)
      : isObservationProposalDecisionRead(data);
  }
  if (path === "operations/job-requests" || path.endsWith("/retry"))
    return isOperationalJobRequest(data);
  if (portfolioMarketRefreshPath.test(path))
    return isPortfolioMarketRefreshReceipt(
      data,
      path.split("/")[1].toLowerCase(),
    );
  if (path.startsWith("research-queue/"))
    return isResearchQueueCompletionResult(data);
  if (path === "research-triggers/refresh")
    return isResearchTriggerRefreshResult(data);
  if (path.endsWith("/candidate-pipeline-revisions"))
    return isCandidatePipelinePublicationResult(data);
  if (path === "research-revisions") return isResearchPublicationResult(data);
  if (path === "investment-thesis-revisions")
    return isInvestmentThesisPublicationResult(data);
  if (path === "google-sheets-sync/connection-test")
    return isGoogleSheetsConnectionTest(data);
  if (
    path.startsWith("google-sheets-agent-operations/") &&
    path.endsWith("/work/publish")
  )
    return isGoogleSheetsAgentWorkPublish(data);
  if (path === "google-sheets-sync/check") return isGoogleSheetsSyncCheck(data);
  if (path === "google-sheets-sync/thesis-watch/publish")
    return isGoogleSheetsThesisWatchPublish(data);
  if (path === "google-sheets-sync/portfolio-state/publish")
    return isGoogleSheetsPortfolioStatePublish(data);
  if (path.startsWith("google-sheets-sync/candidates/"))
    return isGoogleSheetsSyncCandidate(data);
  if (path === "google-sheets-risk-sync/connection-test")
    return isGoogleSheetsConnectionTest(data);
  if (path === "google-sheets-risk-sync/check")
    return isGoogleSheetsRiskSyncCheck(data);
  if (path.startsWith("google-sheets-risk-sync/candidates/"))
    return isGoogleSheetsRiskCandidate(data);
  if (path === "google-sheets-research-sync/connection-test")
    return isGoogleSheetsResearchConnectionTest(data);
  if (path === "google-sheets-research-sync/check")
    return isGoogleSheetsResearchSyncCheck(data);
  if (path.startsWith("google-sheets-research-sync/candidates/"))
    return isGoogleSheetsResearchCandidate(data);
  if (sourceRevisionPath.test(path)) {
    const model = path.split("/")[1];
    return path.endsWith("/preview")
      ? sourcePreview(data, model)
      : sourceReceipt(data, model);
  }
  if (path.startsWith("canonical-financial-models/")) {
    if (path.endsWith("/contract/preview"))
      return isAdditionalModelContractPreview(data);
    if (path.endsWith("/contract/import"))
      return isAdditionalModelContractImport(data);
    if (path.endsWith("/owner-cash-flow/revisions/preview"))
      return isOwnerCashFlowCalculationPreview(data);
    if (path.endsWith("/residual-income/revisions/preview"))
      return isResidualIncomeCalculationPreview(data);
    if (
      path.endsWith("/owner-cash-flow/revisions") ||
      path.endsWith("/residual-income/revisions")
    )
      return isExtendedFinancialModelRevision(data);
    return false;
  }
  if (path.includes("/canonical-financial-models/")) {
    if (path.endsWith("/owner-cash-flow/preview"))
      return isOwnerCashFlowCalculationPreview(data);
    if (path.endsWith("/residual-income/preview"))
      return isResidualIncomeCalculationPreview(data);
    if (path.endsWith("/owner-cash-flow") || path.endsWith("/residual-income"))
      return isExtendedFinancialModel(data);
    return false;
  }
  if (path.endsWith("score-assessments")) return isScoreHistoryEntry(data);
  if (path.endsWith("/source-documents")) return isSourceDocument(data);
  if (
    path.endsWith("/revisions/preview") ||
    path.endsWith("/financial-models/preview")
  )
    return isFinancialModelCalculationPreview(data);
  if (path.endsWith("/contract/preview"))
    return isFinancialModelContractPreview(data);
  if (path.endsWith("/contract/import"))
    return isFinancialModelContractImport(data);
  if (path.endsWith("/financial-models")) return isFinancialModel(data);
  if (path.endsWith("/revisions")) return isFinancialModelRevisionDetail(data);
  if (path === "ranking-runs") return isRankingRun(data);
  if (path === "execution-pace-runs") return isExecutionPaceRun(data);
  if (holdingSnapshotsPath.test(path) || holdingConfirmationPath.test(path))
    return (
      isSnapshotRead(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (path === "fx-observations") return isFxObservation(data);
  return isEvent(data);
}

function validRead(
  path: string,
  data: unknown,
  search: URLSearchParams,
): boolean {
  if (paperData.test(path)) {
    if (!data || typeof data !== "object") return false;
    const d = data as Record<string, unknown>;
    return (
      d.company_id === path.split("/")[1] &&
      d.listing_id === path.split("/")[3] &&
      d.revision_id === search.get("revision_id") &&
      Array.isArray(d.series) &&
      Array.isArray(d.models)
    );
  }
  if (assumptionPath.test(path) || calendarPath.test(path))
    return validHubRead(path, data);
  if (strategyPath.test(path))
    return isStrategyHistory(data) && data.portfolio_id === path.split("/")[1];
  if (workspacePath.test(path)) return validWorkspace(path, data);
  if (executionReviewPath.test(path))
    return isScopedExecutionReview(path, data);
  if (investorAgentPath.test(path)) return isScopedAgentHistory(path, data);
  if (narrativePath.test(path))
    return (
      isModelNarrative(data) &&
      data.model_id === path.split("/")[1].toLowerCase()
    );
  if (transactionsPath.test(path))
    return (
      isTransactionPage(data) &&
      data.items.every(
        (row) => row.portfolio_id === path.split("/")[1].toLowerCase(),
      )
    );
  if (transactionPath.test(path))
    return (
      isTransactionDetail(data) &&
      data.id === path.split("/")[3].toLowerCase() &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (activityReceiptPath.test(path))
    return (
      isActivityReceipt(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase() &&
      data.id === path.split("/")[3].toLowerCase()
    );
  if (activitiesPath.test(path))
    return (
      isActivityHistory(data) &&
      data.items.every(
        (r) => r.portfolio_id === path.split("/")[1].toLowerCase(),
      )
    );
  if (decisionPath.test(path))
    return (
      isExpectationDecisions(data) &&
      data.every((row) => row.company_id === path.split("/")[1].toLowerCase())
    );
  if (capturePath.test(path))
    return (
      isExpectationCaptures(data) &&
      data.every((row) => row.company_id === path.split("/")[1].toLowerCase())
    );
  if (comparisonPath.test(path)) {
    if (path.endsWith("/releases")) return isExpectationReleases(data);
    if (path.endsWith("/cross-checks")) return isExpectationCrossChecks(data);
    return isExpectationComparisons(data);
  }
  if (draftList.test(path)) return isReleaseDrafts(data);
  if (path.endsWith("/earnings-inbox"))
    return (
      isEarningsInbox(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (ledgerListingPath.test(path)) return isLedgerListingSearch(data);
  if (ledgerPublicationPreviewPath.test(path))
    return (
      isLedgerPublicationPlan(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase() &&
      data.candidate_id === path.split("/")[4].toLowerCase()
    );
  if (ledgerOwnershipPath.test(path))
    return (
      isLedgerOwnership(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (ledgerCandidatesPath.test(path))
    return (
      isLedgerCandidates(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (ledgerCandidatePath.test(path))
    return (
      isLedgerCandidate(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase() &&
      (path.split("/").length === 4 ||
        data.id === path.split("/")[4].toLowerCase())
    );
  if (/^portfolios\/[0-9a-fA-F-]{36}\/ledger\/anchor$/.test(path))
    return isPortfolioLedgerAnchor(data);
  if (sensitivityPath.test(path))
    return (
      isDcfSensitivity(data) &&
      data.model_id.toLowerCase() === path.split("/")[1].toLowerCase()
    );
  if (returnHurdlePath.test(path))
    return (
      isReturnHurdle(data) &&
      data.model_id.toLowerCase() === path.split("/")[1].toLowerCase()
    );
  if (proposalAllocationPath.test(path))
    return (
      isProposalAllocation(data) &&
      data.proposal_id === path.split("/")[1].toLowerCase()
    );
  if (path === "model-revision-proposals")
    return isModelRevisionProposalList(data);
  if (path === "company-observation-proposals")
    return isObservationProposalList(data);
  if (observationProposalItemPath.test(path))
    return isObservationProposalRead(data);
  if (path.startsWith("model-revision-proposals/"))
    return (
      isModelRevisionProposalDetailRead(data) &&
      data.id === path.split("/")[1]?.toLowerCase()
    );
  if (/^companies\/[0-9a-fA-F-]{36}\/job-requests$/.test(path))
    return (
      isOperationalJobRequestList(data) &&
      data.every(
        (job) =>
          job.scope_kind === "COMPANY" &&
          job.company_id?.toLowerCase() === path.split("/")[1].toLowerCase(),
      )
    );
  if (path === "operations/job-requests")
    return isOperationalJobRequestList(data);
  if (portfolioMarketRefreshPath.test(path))
    return (
      isPortfolioMarketRefresh(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (/^operations\/job-requests\/[0-9a-fA-F-]{36}$/.test(path))
    return isOperationalJobRequest(data);
  if (path === "recurring-operations/status")
    return isRecurringOperationsStatus(data);
  if (path === "research-agent-operations/events")
    return isResearchAgentWorkEvents(data);
  if (path === "market-data/status") return isMarketRefreshStatus(data);
  if (path === "market-data/bootstrap-scope")
    return isMarketBootstrapScopePreview(data);
  if (historicalReconciliationPath.test(path))
    return (
      isHistoricalBootstrapReconciliation(data) &&
      data.run_id.toLowerCase() === path.split("/")[2].toLowerCase() &&
      data.checkpoint_id.toLowerCase() === path.split("/")[4].toLowerCase()
    );
  if (path === "market-data/historical-bootstrap")
    return isHistoricalBootstrapReview(data);
  if (path === "research-queue") return isResearchQueue(data);
  if (path === "research-queue/history") return isResearchQueueHistory(data);
  if (path === "research-triggers") return isResearchTriggerReadResult(data);
  if (path === "candidate-pipeline") return isCandidatePipelineQueue(data);
  if (path.startsWith("companies/") && path.endsWith("/candidate-pipeline"))
    return isCompanyCandidatePipeline(data);
  if (path === "attention") return isAttentionFeed(data);
  if (path === "google-sheets-sync/status")
    return isGoogleSheetsSyncStatus(data);
  if (path === "google-sheets-risk-sync/status")
    return isGoogleSheetsRiskSyncStatus(data);
  if (path === "google-sheets-research-sync/status")
    return isGoogleSheetsResearchSyncStatus(data);
  if (path === "google-sheets-research-sync/runs")
    return Array.isArray(data) && data.every(isGoogleSheetsResearchSyncRun);
  if (path === "google-sheets-research-sync/candidates")
    return Array.isArray(data) && data.every(isGoogleSheetsResearchCandidate);
  if (path.startsWith("google-sheets-research-sync/candidates/"))
    return isGoogleSheetsResearchCandidate(data);
  if (path === "google-sheets-risk-sync/runs")
    return Array.isArray(data) && data.every(isGoogleSheetsRiskSyncRun);
  if (path === "google-sheets-risk-sync/candidates")
    return Array.isArray(data) && data.every(isGoogleSheetsRiskCandidate);
  if (path.startsWith("google-sheets-risk-sync/candidates/"))
    return isGoogleSheetsRiskCandidate(data);
  if (path === "google-sheets-sync/runs")
    return Array.isArray(data) && data.every(isGoogleSheetsSyncRun);
  if (path === "google-sheets-sync/candidates")
    return Array.isArray(data) && data.every(isGoogleSheetsSyncCandidate);
  if (path.startsWith("google-sheets-sync/candidates/"))
    return isGoogleSheetsSyncCandidate(data);
  if (path.startsWith("canonical-financial-models/")) {
    if (path.endsWith("/contract"))
      return isAdditionalModelPortableContractResponse(data);
    if (path.includes("/revisions/"))
      return isExtendedFinancialModelRevision(data);
    return isExtendedFinancialModel(data);
  }
  if (path === "universe") return isUniverse(data);
  if (path === "reported-fundamental-definitions")
    return isReportedFundamentalDefinitions(data);
  if (path === "company-metric-definitions")
    return (
      isCompanyMetricDefinitionList(data) &&
      data.every(
        (row) =>
          row.company_id === null ||
          row.company_id === search.get("company_id")?.toLowerCase(),
      )
    );
  if (path.startsWith("companies/") && path.endsWith("/metric-observations"))
    return (
      isCompanyMetricActualList(data) &&
      data.every((row) => row.company_id === path.split("/")[1].toLowerCase())
    );
  if (path.startsWith("companies/") && path.endsWith("/reported-fundamentals"))
    return isCompanyReportedFundamentals(data);
  if (path.startsWith("companies/") && path.endsWith("/refresh-options"))
    return isCompanyRefreshOptions(data);
  if (path.startsWith("companies/") && path.endsWith("/filing-documents"))
    return isFilingPage(data);
  if (path.startsWith("companies/") && path.endsWith("/filing-history"))
    return isFilingHistory(data);
  if (path.startsWith("companies/") && path.endsWith("/model-input-evidence"))
    return isModelInputEvidenceList(data);
  if (path.startsWith("companies/") && path.endsWith("/sec-coverage"))
    return isCompanySecCoverage(data);
  if (path.startsWith("companies/") && path.endsWith("/financial-statements"))
    return isCompanyFinancialStatements(data);
  if (path.startsWith("companies/") && path.endsWith("/agent-context"))
    return isCompanyAgentContext(data);
  if (path.startsWith("companies/") && path.endsWith("/research"))
    return isCompanyResearch(data);
  if (path.startsWith("companies/") && path.endsWith("/thesis"))
    return isCompanyInvestmentThesis(data);
  if (path.startsWith("companies/") && path.endsWith("/risk-assessments"))
    return isCompanyRiskAssessments(data);
  if (path.startsWith("companies/") && path.endsWith("/consensus-estimates"))
    return isCompanyConsensusEstimates(data);
  if (path.startsWith("companies/") && path.endsWith("/estimate-momentum"))
    return isCompanyEstimateMomentum(data);
  if (path.startsWith("companies/") && path.endsWith("/decision-evaluation"))
    return isCompanyDecisionEvaluation(data);
  if (
    path.startsWith("companies/") &&
    path.endsWith("/expected-return-history")
  )
    return isCompanyExpectedReturnHistory(data);
  if (
    path.startsWith("companies/") &&
    path.endsWith("/expected-return-attribution")
  )
    return isCompanyExpectedReturnAttribution(data);
  if (path.startsWith("companies/") && path.endsWith("/temporal-alignment"))
    return isCompanyTemporalAlignment(data);
  if (path.startsWith("companies/") && path.endsWith("/source-documents"))
    return isCompanySourceDocuments(data);
  if (path === "universe/score-summary") return isUniverseScoreSummary(data);
  if (path === "universe/ranking-summary")
    return isUniverseRankingSummary(data);
  if (path === "universe/execution-pace-summary")
    return isUniverseExecutionPaceSummary(data);
  if (path === "universe/market-summary") return isUniverseMarketSummary(data);
  if (path === "universe/estimate-momentum-summary")
    return isUniverseEstimateMomentumSummary(data);
  if (path === "universe/model-output-summary")
    return isUniverseModelOutputSummary(data);
  if (path === "fx-observations") return isFxObservations(data);
  if (path === "score-definitions") return isScoreDefinitions(data);
  if (path === "ranking-definitions") return isRankingDefinitions(data);
  if (path === "ranking-runs") return isRankingRuns(data);
  if (path.startsWith("ranking-runs/")) return isRankingRunDetail(data);
  if (path === "execution-pace-runs") return isExecutionPaceRuns(data);
  if (path.startsWith("execution-pace-runs/"))
    return isExecutionPaceRunDetail(data);
  if (path.startsWith("companies/") && path.endsWith("/execution-pace"))
    return isCompanyExecutionPace(data);
  if (path === "universe/execution-pace-summary")
    return isUniverseExecutionPaceSummary(data);
  if (path.startsWith("companies/") && path.endsWith("/rankings"))
    return isCompanyRankings(data);
  if (path === "portfolios") return isPortfolios(data);
  if (path.endsWith("/gain-history"))
    return (
      isGainHistory(data) &&
      (data === null ||
        data.portfolio_id.toLowerCase() === path.split("/")[1].toLowerCase())
    );
  if (portfolioRiskPath.test(path))
    return (
      isPortfolioRisk(data) &&
      data.portfolio_id === path.split("/")[1].toLowerCase()
    );
  if (path.endsWith("/decisions")) return isHoldingDecisions(data);
  if (path.endsWith("/operations-coverage"))
    return (
      isOperationsCoverage(data) && data.portfolio_id === path.split("/")[1]
    );
  if (path.endsWith("/overview")) return isOverview(data);
  if (path.endsWith("/risk-assessments"))
    return isPortfolioRiskAssessments(data);
  if (path.endsWith("/scores/current")) return isScoreCurrents(data);
  if (path.endsWith("/scores/history")) return isScoreHistory(data);
  if (path.endsWith("/model-outputs/current"))
    return isCompanyModelOutputsCurrent(data);
  if (path.endsWith("/model-migration-status"))
    return isCompanyFinancialModelMigration(data);
  if (path.endsWith("/model-outputs/history"))
    return isModelOutputHistory(data);
  if (path.endsWith("/contract")) return isFinancialModelContract(data);
  if (path.endsWith("/canonical-financial-models"))
    return isExtendedFinancialModels(data);
  if (path.endsWith("/financial-models")) return isFinancialModels(data);
  if (path.endsWith("/revisions")) return isFinancialModelRevisionHistory(data);
  if (path.includes("/revisions/")) return isFinancialModelRevisionDetail(data);
  if (path.startsWith("financial-models/")) return isFinancialModel(data);
  if (path.startsWith("listings/") && path.endsWith("/corporate-actions"))
    return (
      isCorporateActions(data) &&
      data.every(
        (action) =>
          action.listing_id.toLowerCase() === path.split("/")[1].toLowerCase(),
      )
    );
  if (path.endsWith("/market-data") && path.startsWith("listings/"))
    return isListingMarketData(data);
  if (path.endsWith("/market-data"))
    return Array.isArray(data) && data.every(isListingMarketData);
  return isDetail(data);
}

function documentError(joined: string, response: Response, data: unknown) {
  const status = [401, 403, 404, 409, 422, 504].includes(response.status)
    ? response.status
    : 503;
  return Response.json(
    {
      detail:
        researchDiscussion.test(joined) &&
        isRecord(data) &&
        data.detail === "Could not verify an agent reply. Draft unchanged."
          ? "Invalid suggestion"
          : documentRoute(joined)
            ? "Research document unavailable."
            : status === 409
              ? "Strategy changed. Reload before editing."
              : status === 422
                ? "Check the values and change at least one rule."
                : "Strategy unavailable.",
    },
    { status, headers },
  );
}

async function proxy(request: Request, path: string[]) {
  const access = await workspaceAccess(request);
  if (access instanceof Response) return access;

  const joined = path.join("/");
  const challengeList = executionChallengesPath.test(joined);
  const challengeDecision =
    request.method === "POST" && executionChallengeDecisionPath.test(joined);
  const challengeRoute = challengeList || challengeDecision;
  if (
    !(request.method === "GET" ? readable : writable).test(joined) &&
    !(
      request.method === "GET" &&
      (proposalAllocationPath.test(joined) ||
        assumptionPath.test(joined) ||
        calendarPath.test(joined))
    ) &&
    !(
      request.method === "POST" &&
      (discussionPath.test(joined) || documentRoute(joined))
    ) &&
    !(request.method === "GET" && paperData.test(joined)) &&
    !strategyPath.test(joined) &&
    !workspacePath.test(joined) &&
    !narrativePath.test(joined) &&
    !investorAgentPath.test(joined) &&
    !executionReviewPath.test(joined) &&
    !challengeRoute &&
    !activitiesPath.test(joined) &&
    !(request.method === "POST" && sourceRevisionPath.test(joined)) &&
    !(request.method === "POST" && holdingConfirmationPath.test(joined)) &&
    !(
      request.method === "GET" &&
      (transactionsPath.test(joined) || transactionPath.test(joined))
    ) &&
    !(
      request.method === "POST" &&
      (correctionPath.test(joined) || correctionPreviewPath.test(joined))
    ) &&
    !(request.method === "GET" && activityReceiptPath.test(joined)) &&
    !(request.method === "POST" && activityPreviewPath.test(joined)) &&
    !capturePath.test(joined) &&
    !decisionPath.test(joined) &&
    !(
      request.method === "GET" &&
      (historicalReconciliationPath.test(joined) ||
        comparisonPath.test(joined) ||
        portfolioRiskPath.test(joined))
    )
  ) {
    return Response.json(
      { detail: "Unknown research operation" },
      { status: 404, headers },
    );
  }
  try {
    const base = access.baseUrl;
    if (!base) throw new Error("Missing API configuration");
    const url = new URL(`v1/${joined}`, `${base.replace(/\/$/, "")}/`);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      (process.env.NODE_ENV === "production" && url.protocol !== "https:")
    )
      throw new Error("Invalid API configuration");
    const search = new URL(request.url).searchParams;
    if (joined === "company-metric-definitions") {
      const companyId = search.get("company_id");
      if (
        search.size !== 1 ||
        !companyId ||
        !new RegExp(`^${id}$`).test(companyId)
      )
        return Response.json(
          { detail: "An exact company ID is required." },
          { status: 400, headers },
        );
      url.searchParams.set("company_id", companyId);
    }
    if (joined.endsWith("/metric-observations")) {
      const limit = search.get("limit");
      if (limit !== null) url.searchParams.set("limit", limit);
    }
    if (portfolioRiskPath.test(joined) && search.size) {
      const window = search.get("window");
      if (search.size !== 1 || !riskWindows.some((value) => value === window))
        return Response.json(
          { detail: "Unknown risk period." },
          { status: 400, headers },
        );
      if (window !== null) url.searchParams.set("window", window);
    }
    if (joined.endsWith("/gain-history") && search.has("securities_basis")) {
      const values = search.getAll("securities_basis");
      if (
        values.length !== 1 ||
        !["published", "transactions"].includes(values[0])
      )
        return Response.json(
          { detail: "Unknown securities history." },
          { status: 400, headers },
        );
      url.searchParams.set("securities_basis", values[0]);
    }
    if (investorAgentPath.test(joined) && search.size)
      return Response.json(
        { detail: "Unexpected analyst filter." },
        { status: 400, headers },
      );
    if (
      (proposalAllocationPath.test(joined) ||
        assumptionPath.test(joined) ||
        calendarPath.test(joined)) &&
      search.size
    )
      return Response.json(
        { detail: "This view uses the scope in its URL." },
        { status: 400, headers },
      );
    if (executionReviewPath.test(joined) && search.size) {
      const run = search.get("run_id");
      if (
        request.method !== "GET" ||
        search.size !== 1 ||
        !run ||
        !exactUuid.test(run)
      )
        return Response.json(
          { detail: "Select one completed execution review." },
          { status: 400, headers },
        );
      url.searchParams.set("run_id", run.toLowerCase());
    }
    if (
      (narrativePath.test(joined) ||
        sourceRevisionPath.test(joined) ||
        documentRoute(joined)) &&
      search.size
    )
      return Response.json(
        { detail: "Unexpected narrative filter." },
        { status: 400, headers },
      );
    if (challengeRoute) {
      for (const [key, value] of search) {
        if (
          request.method !== "GET" ||
          !challengeFilters.some((allowed) => allowed === key) ||
          search.getAll(key).length !== 1 ||
          !exactUuid.test(value)
        )
          return Response.json(
            { detail: "Select a valid execution review or challenge." },
            { status: 400, headers },
          );
        url.searchParams.set(key, value.toLowerCase());
      }
    }
    if (
      (transactionPath.test(joined) ||
        correctionPath.test(joined) ||
        correctionPreviewPath.test(joined)) &&
      search.size
    ) {
      return Response.json(
        { detail: "Unexpected transaction filter." },
        { status: 400, headers },
      );
    }
    if (
      (activitiesPath.test(joined) || transactionsPath.test(joined)) &&
      request.method === "GET"
    ) {
      for (const [key, value] of search.entries()) {
        const bounded =
          key === "limit"
            ? /^[1-9]\d?$|^100$/.test(value)
            : (key === "offset" && /^(?:0|[1-9]\d{0,7})$/.test(value)) ||
              (transactionsPath.test(joined) &&
                key === "kind" &&
                Object.hasOwn(transactionKinds, value));
        if (!bounded || search.getAll(key).length !== 1)
          return Response.json(
            { detail: "Invalid activity page." },
            { status: 400, headers },
          );
        url.searchParams.set(key, value);
      }
    }
    if (request.method === "GET" && paperData.test(joined)) {
      const revision = search.get("revision_id");
      if (
        search.size &&
        (search.size !== 1 ||
          !revision ||
          !new RegExp(`^${expectationUuid}$`).test(revision))
      )
        return Response.json(
          { detail: "Invalid revision" },
          { status: 400, headers },
        );
      if (revision) url.searchParams.set("revision_id", revision);
    }
    if (request.method === "GET" && capturePath.test(joined)) {
      for (const key of ["model_id", "listing_id"]) {
        const entries = search.getAll(key);
        if (entries.length !== 1 || !exactUuid.test(entries[0]))
          return Response.json(
            { detail: "Select one model and listing." },
            { status: 400, headers },
          );
        url.searchParams.set(key, entries[0].toLowerCase());
      }
    }
    if (joined.endsWith("/filing-documents") && search.size) {
      const cursor = search.get("cursor") ?? "";
      if (
        search.size !== 1 ||
        !/^\d{4}-\d{2}-\d{2}\|[0-9]{10}-[0-9]{2}-[0-9]{6}$/.test(cursor)
      )
        return Response.json(
          { detail: "Invalid filing page." },
          { status: 400, headers },
        );
      url.searchParams.set("cursor", cursor);
    }
    if (joined.endsWith("/filing-history") && search.has("accession")) {
      const accession = search.get("accession") ?? "";
      if (
        !/^(?:[0-9]{10}-[0-9]{2}-[0-9]{6}|adyen-[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(
          accession,
        )
      )
        return Response.json(
          { detail: "Invalid filing accession." },
          { status: 400, headers },
        );
      url.searchParams.set("accession", accession);
    }
    if (joined === "market-data/bootstrap-scope") {
      for (const key of ["start_date", "end_date"]) {
        const values = search.getAll(key);
        if (values.length !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(values[0]))
          return Response.json(
            { detail: "Provide one start and end date." },
            { status: 400, headers },
          );
        url.searchParams.set(key, values[0]);
      }
    }
    if (ledgerListingPath.test(joined)) {
      const tickers = search.getAll("ticker");
      const ticker = tickers[0]?.trim();
      if (
        tickers.length !== 1 ||
        !ticker ||
        ticker.length > 40 ||
        ticker.includes("\0")
      )
        return Response.json(
          { detail: "Provide one exact listing ticker." },
          { status: 400, headers },
        );
      url.searchParams.set("ticker", ticker);
    }
    if (
      joined === "market-data/historical-bootstrap" &&
      ["run_id", "offset"].some((key) => search.getAll(key).length > 1)
    )
      return Response.json(
        { detail: "Invalid review page" },
        { status: 400, headers },
      );
    if (
      (sensitivityPath.test(joined) || returnHurdlePath.test(joined)) &&
      (search.getAll("base_revision_id").length !== 1 ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
          search.get("base_revision_id") ?? "",
        ))
    )
      return Response.json(
        { detail: "Provide exactly one valid base revision." },
        { status: 400, headers },
      );
    if (returnHurdlePath.test(joined)) {
      const required = search.get("required_return") ?? "";
      const entry = search.get("entry_price");
      if (
        search.getAll("required_return").length !== 1 ||
        !/^0(?:\.\d{1,18})?$/.test(required) ||
        search.getAll("entry_price").length > 1 ||
        (entry !== null &&
          (!/^\d{1,18}(?:\.\d{1,10})?$/.test(entry) ||
            normalizedDecimalText(entry) === "0"))
      )
        return Response.json(
          {
            detail:
              "Provide a return from zero to below 100% and an optional positive entry price.",
          },
          { status: 400, headers },
        );
      url.searchParams.set("base_revision_id", search.get("base_revision_id")!);
      url.searchParams.set("required_return", required);
      if (entry !== null) url.searchParams.set("entry_price", entry);
    }
    if (
      joined.startsWith("listings/") &&
      joined.endsWith("/corporate-actions")
    ) {
      for (const key of ["as_of", "known_at", "limit"]) {
        const value = search.get(key);
        if (value !== null) url.searchParams.set(key, value);
      }
    }
    for (const key of [
      "lifecycle",
      "search",
      "dimension",
      "ranking_type",
      "history_limit",
      "base_currency",
      "quote_currency",
      "period_type",
      "period_limit",
      "as_of",
      "known_at",
      "outcome_known_at",
      "fiscal_year",
      "horizon_days",
      "horizons_days",
      "prior_point_id",
      "current_point_id",
      "base_revision_id",
      "document_type",
      "company_id",
      "event_type",
      "trigger_type",
      "processing_state",
      "severity",
      "status",
      "lookback_days",
      "limit",
      "run_id",
      "offset",
    ]) {
      const value = search.get(key);
      if (
        value !== null &&
        joined === "market-data/historical-bootstrap" &&
        ["run_id", "offset"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        key === "base_revision_id" &&
        sensitivityPath.test(joined)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "attention" &&
        [
          "company_id",
          "event_type",
          "lifecycle",
          "severity",
          "status",
          "lookback_days",
          "limit",
        ].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/decision-evaluation") &&
        key === "outcome_known_at"
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/decision-evaluation") &&
        key === "horizons_days"
      ) {
        for (const horizon of search.getAll(key))
          url.searchParams.append(key, horizon);
      }
      if (
        value !== null &&
        joined === "google-sheets-research-sync/candidates" &&
        ["status", "limit"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        (joined === "model-revision-proposals" ||
          joined === "company-observation-proposals") &&
        ["company_id", "status", "limit"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "research-agent-operations/events" &&
        key === "limit"
      )
        url.searchParams.set(key, value);
      if (value !== null && joined === "candidate-pipeline" && key === "search")
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "research-queue" &&
        ["lifecycle", "search", "include_complete"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "research-queue/history" &&
        key === "limit"
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "research-triggers" &&
        [
          "as_of",
          "company_id",
          "trigger_type",
          "processing_state",
          "limit",
        ].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "research-triggers/refresh" &&
        ["as_of", "company_id", "lookback_days"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        (joined === "universe" ||
          joined === "universe/score-summary" ||
          joined === "universe/market-summary" ||
          joined === "universe/estimate-momentum-summary") &&
        key !== "dimension"
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "score-definitions" &&
        key === "dimension"
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined === "ranking-definitions" &&
        key === "ranking_type"
      )
        url.searchParams.set(key, value);
      if (value !== null && joined === "ranking-runs" && key === "ranking_type")
        url.searchParams.set(key, value);
      if (
        value !== null &&
        (joined.endsWith("/market-data") || joined === "fx-observations") &&
        ["history_limit", "base_currency", "quote_currency"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/rankings") &&
        key === "ranking_type"
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/source-documents") &&
        ["document_type", "as_of", "known_at", "limit"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/temporal-alignment") &&
        [
          "fiscal_year",
          "as_of",
          "known_at",
          "outcome_known_at",
          "horizon_days",
        ].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/research") &&
        ["as_of", "known_at"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/thesis") &&
        ["as_of", "known_at"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/financial-statements") &&
        ["period_type", "period_limit", "as_of", "known_at"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        (joined.endsWith("/reported-fundamentals") ||
          joined.endsWith("/consensus-estimates") ||
          joined.endsWith("/estimate-momentum")) &&
        ["period_type", "as_of", "known_at"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/expected-return-history") &&
        ["as_of", "known_at"].includes(key)
      )
        url.searchParams.set(key, value);
      if (
        value !== null &&
        joined.startsWith("companies/") &&
        joined.endsWith("/expected-return-attribution") &&
        ["prior_point_id", "current_point_id", "as_of", "known_at"].includes(
          key,
        )
      )
        url.searchParams.set(key, value);
    }
    let body: string | undefined;
    let submitted: unknown;
    if (request.method === "POST") {
      // Same-origin UI operation. No authenticated cross-origin editing interface.
      const origin = request.headers.get("origin");
      const requestUrl = new URL(request.url);
      // Next.js may construct request.url with its internal "localhost" hostname.
      // Host retains the browser's actual destination, including its local port.
      const host = request.headers.get("host") ?? requestUrl.host;
      if (
        (origin &&
          (new URL(origin).host !== host ||
            new URL(origin).protocol !== requestUrl.protocol)) ||
        (!origin && process.env.NODE_ENV === "production")
      ) {
        return Response.json(
          { detail: "Invalid request origin" },
          { status: 403, headers },
        );
      }
      body = await request.text();
      if (
        body.length === 0 &&
        (/^model-revision-proposals\/[0-9a-fA-F-]{36}\/preview$/.test(joined) ||
          /^company-observation-proposals\/[0-9a-fA-F-]{36}\/preview$/.test(
            joined,
          ))
      )
        body = undefined;
      if (
        ledgerBodyPath.test(joined) &&
        new TextEncoder().encode(body ?? "").byteLength >
          (ledgerPreviewPath.test(joined) ? 1_000_000 : 1_010_000)
      )
        return Response.json(
          {
            detail:
              "Ledger review files are limited to 1 MB plus bounded submission metadata.",
          },
          { status: 413, headers },
        );
      if (
        !ledgerBodyPath.test(joined) &&
        (body?.length ?? 0) >
          (strategyPath.test(joined) ||
          discussionPath.test(joined) ||
          documentRoute(joined)
            ? 800_000
            : earningsBatchPath.test(joined) ||
                capturePath.test(joined) ||
                decisionPath.test(joined) ||
                joined.includes("financial-models") ||
                joined === "research-revisions" ||
                joined === "investment-thesis-revisions" ||
                joined.includes("candidate-pipeline") ||
                joined.startsWith("research-queue/")
              ? 500_000
              : holdingSnapshotsPath.test(joined) ||
                  holdingConfirmationPath.test(joined)
                ? 128_000
                : workspacePath.test(joined)
                  ? 16000
                  : 5_000)
      )
        return Response.json(
          { detail: "Request is too large" },
          { status: 413, headers },
        );
      if (body !== undefined) {
        try {
          submitted = JSON.parse(body);
          if (challengeRoute && !isExecutionChallengeRequest(joined, submitted))
            return Response.json(
              { detail: "Check the selected review and question or decision." },
              { status: 422, headers },
            );
          if (
            (investorAgentPath.test(joined) ||
              executionReviewPath.test(joined) ||
              portfolioMarketRefreshPath.test(joined)) &&
            (!isRecord(submitted) ||
              Array.isArray(submitted) ||
              Object.keys(submitted).length !== 0)
          )
            return Response.json(
              { detail: "Run the analysis using the current inputs." },
              { status: 422, headers },
            );
          if (
            narrativePath.test(joined) &&
            (!isRecord(submitted) ||
              typeof submitted.stream_key !== "string" ||
              !(
                submitted.stream_key.startsWith(
                  "model-narrative:" + joined.split("/")[1].toLowerCase() + ":",
                ) ||
                submitted.stream_key.startsWith(
                  "model-brief:" + joined.split("/")[1].toLowerCase() + ":",
                )
              ))
          )
            return Response.json(
              { detail: "Select the condition's own model before saving." },
              { status: 422, headers },
            );
          if (
            (correctionPreviewPath.test(joined) &&
              !isCorrectionPreviewRequest(submitted)) ||
            (correctionPath.test(joined) && !isCorrectionRequest(submitted)) ||
            (activityPreviewPath.test(joined) && !isActivityDraft(submitted)) ||
            (activitiesPath.test(joined) && !isActivityApproval(submitted))
          )
            return Response.json(
              { detail: "Check the transaction fields and amounts." },
              { status: 422, headers },
            );
          if (
            (capturePath.test(joined) && !isCaptureRequest(submitted)) ||
            (decisionPath.test(joined) && !isDecisionRequest(submitted))
          )
            return Response.json(
              { detail: "Check the selected evidence and review fields." },
              { status: 422, headers },
            );
        } catch {
          return Response.json(
            { detail: "Invalid JSON" },
            { status: 400, headers },
          );
        }
      }
    }
    const apiAccessToken = access.apiToken;
    const ownerPortfolioWrite =
      request.method === "POST" &&
      (holdingConfirmationPath.test(joined) ||
        activitiesPath.test(joined) ||
        correctionPath.test(joined));
    const modelProposalReview =
      (request.method === "POST" &&
        (narrativePath.test(joined) ||
          sourceRevisionPath.test(joined) ||
          investorAgentPath.test(joined) ||
          executionReviewPath.test(joined) ||
          challengeRoute)) ||
      decisionPath.test(joined) ||
      (request.method === "POST" && capturePath.test(joined)) ||
      strategyPath.test(joined) ||
      discussionPath.test(joined) ||
      documentRoute(joined) ||
      workspacePath.test(joined) ||
      draftList.test(joined) ||
      releaseCheck.test(joined) ||
      releasePreview.test(joined) ||
      sensitivity.test(joined) ||
      releasePublish.test(joined) ||
      earningsBatchPath.test(joined) ||
      joined.endsWith("/earnings-inbox") ||
      joined.endsWith("/decisions") ||
      joined === "model-revision-proposals" ||
      assumptionPath.test(joined) ||
      proposalAllocationPath.test(joined) ||
      /^model-revision-proposals\/[0-9a-fA-F-]{36}(?:\/(?:preview|accept|reject))?$/.test(
        joined,
      );
    const modelProposalReviewerToken = access.modelReviewer;
    const observationProposalReview =
      joined === "company-observation-proposals" ||
      observationProposalItemPath.test(joined) ||
      observationProposalDecisionPath.test(joined);
    const observationReviewerToken = access.observationReviewer;
    if (process.env.NODE_ENV === "production" && !apiAccessToken) {
      throw new Error("API_ACCESS_TOKEN is missing.");
    }
    if (
      ownerPortfolioWrite &&
      process.env.NODE_ENV === "production" &&
      !modelProposalReviewerToken
    ) {
      return Response.json(
        {
          code: "OWNER_ACCESS_UNAVAILABLE",
          detail: "Portfolio owner access is not configured on the web server.",
        },
        { status: 503, headers },
      );
    }
    if (modelProposalReview && !modelProposalReviewerToken) {
      return Response.json(
        { detail: "Model proposal reviewer access is not configured." },
        { status: 503, headers },
      );
    }
    if (observationProposalReview && !observationReviewerToken) {
      return Response.json(
        { detail: "Observation proposal reviewer access is not configured." },
        { status: 503, headers },
      );
    }
    const discussion =
      request.method === "POST" &&
      (researchDiscussion.test(joined) || discussionPath.test(joined));
    const stream =
      discussion && request.headers.get("accept") === progressMedia;
    const workspaceWrite =
      workspacePath.test(joined) && request.method === "POST";
    const agentCall =
      discussion ||
      releaseCheck.test(joined) ||
      (workspaceWrite &&
        isRecord(submitted) &&
        (submitted.action === "ask" || submitted.action === "suggest"));
    const fetchOptions: RequestInit = {
      method: request.method,
      body,
      headers: {
        "Content-Type": "application/json",
        ...(access.authorization
          ? { Authorization: access.authorization }
          : {}),
        ...(stream ? { Accept: progressMedia } : {}),
        ...(apiAccessToken ? { "X-API-Access-Token": apiAccessToken } : {}),
        ...((modelProposalReview || ownerPortfolioWrite) &&
        modelProposalReviewerToken
          ? { "X-Model-Proposal-Token": modelProposalReviewerToken }
          : {}),
        ...(observationProposalReview && observationReviewerToken
          ? { "X-Observation-Proposal-Token": observationReviewerToken }
          : {}),
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(
        agentCall
          ? 270_000
          : paperData.test(joined)
            ? 25000
            : workspaceWrite
              ? 160_000
              : documentRoute(joined) ||
                  workspacePath.test(joined) ||
                  (investorAgentPath.test(joined) && request.method === "POST")
                ? 90000
                : ownerPortfolioWrite ||
                    portfolioMarketRefreshPath.test(joined) ||
                    releasePreview.test(joined) ||
                    sensitivity.test(joined) ||
                    earningsBatchPath.test(joined) ||
                    joined.endsWith("/gain-history") ||
                    portfolioRiskPath.test(joined) ||
                    calendarPath.test(joined) ||
                    assumptionPath.test(joined) ||
                    proposalAllocationPath.test(joined) ||
                    joined.endsWith("/decisions")
                  ? 30000
                  : 6000,
      ),
    };
    let response = await fetch(url, fetchOptions);
    if (discussion) {
      const verify = (reply: Response, data: unknown) => {
        if (!reply.ok) return documentError(joined, reply, data);
        const valid = researchDiscussion.test(joined)
          ? validResearchReply
          : validStrategyReply;
        if (!valid(data, path[1], submitted))
          throw Error("Invalid discussion reply");
        return Response.json(data, { status: reply.status, headers });
      };
      if (stream && isAgentStream(response))
        return relayAgentReply(response, verify);
      return verify(response, await response.json());
    }
    let data: unknown = await response.json();
    // Older APIs reject "now" before entering the write handler. Only this
    // precise pre-write rejection may be resubmitted using the API's own clock.
    if (
      request.method === "POST" &&
      holdingSnapshotsPath.test(joined) &&
      response.status === 422 &&
      isRecord(submitted) &&
      submitted.effective_at === "now"
    ) {
      const effectiveAt = legacySnapshotInstant(
        data,
        response.headers.get("date"),
      );
      if (effectiveAt) {
        response = await fetch(url, {
          ...fetchOptions,
          body: JSON.stringify({ ...submitted, effective_at: effectiveAt }),
        });
        data = await response.json();
      }
    }
    if (!response.ok) {
      if (
        joined === "portfolios" &&
        request.method === "GET" &&
        (response.status === 401 || response.status === 403)
      ) {
        return Response.json(
          { detail: "Portfolio access could not be verified." },
          { status: response.status, headers },
        );
      }
      if (
        strategyPath.test(joined) ||
        discussionPath.test(joined) ||
        documentRoute(joined)
      ) {
        return documentError(joined, response, data);
      }
      if (workspacePath.test(joined)) {
        const reasons: Record<number, string> = {
          404: "This assessment is no longer available.",
          409: "Review changed or proposal already saved. Reload the latest version.",
          422: "Check the values, evidence and selection. No changes were saved.",
          504: "The agent timed out. Check the latest review before retrying.",
        };
        return Response.json(
          {
            detail:
              reasons[response.status] ??
              "Workspace unavailable. Reload before retrying.",
          },
          { status: reasons[response.status] ? response.status : 503, headers },
        );
      }
      if (challengeRoute) {
        const messages: Record<number, string> = {
          401: "Reviewer sign-in is required.",
          403: "This action is unavailable with the current reviewer access.",
          404: "The selected review or challenge is unavailable.",
          409: challengeDecision
            ? "The thesis, evidence or decision changed. Open the latest recommendation and ask a new question."
            : "This review cannot accept the question right now. Check for an active challenge in Portfolio Review.",
          422: "Check the question or decision.",
        };
        return Response.json(
          {
            detail:
              messages[response.status] ??
              "Execution review is temporarily unavailable.",
          },
          {
            status: response.status in messages ? response.status : 503,
            headers,
          },
        );
      }
      if (holdingConfirmationPath.test(joined)) {
        if (
          response.status === 503 &&
          isRecord(data) &&
          data.detail ===
            "Model proposal reviewer authentication is not configured."
        ) {
          return Response.json(
            {
              code: "OWNER_ACCESS_UNAVAILABLE",
              detail: "Portfolio owner access is not configured on the API.",
            },
            { status: 503, headers },
          );
        }
        const messages: Record<number, string> = {
          401: "The API rejected the app’s owner credentials. Check the server-side access configuration.",
          403: "The production holdings write target could not be verified. Your changes have been kept in this form.",
          404:
            isRecord(data) && data.detail === "Not Found"
              ? "Holdings confirmation is unavailable on the active API release."
              : "The portfolio or a listing is unavailable. Refresh and review the current positions.",
          409: "Holdings or their source changed. Refresh and review the current positions before confirming again.",
          422: snapshotValidationMessage(data),
        };
        return Response.json(
          {
            detail:
              messages[response.status] ??
              "Could not verify the save. You can retry the same confirmation.",
          },
          {
            status: response.status in messages ? response.status : 503,
            headers,
          },
        );
      }
      if (investorAgentPath.test(joined) || executionReviewPath.test(joined)) {
        const statuses = [400, 401, 403, 404, 409, 422, 503];
        return Response.json(
          { detail: "The agent analysis could not be completed." },
          {
            status: statuses.includes(response.status) ? response.status : 503,
            headers,
          },
        );
      }
      if (request.method === "POST" && narrativePath.test(joined)) {
        const messages: Record<number, string> = {
          401: "Research reviewer sign-in is required.",
          403: "Research reviewer access is required.",
          404: "The selected model or record is unavailable.",
          409: "The model or condition changed. Refresh the review.",
          422: "Check the evidence, review trigger and model assumption.",
        };
        return Response.json(
          {
            detail:
              messages[response.status] ?? "The review could not be saved.",
          },
          {
            status: messages[response.status] ? response.status : 503,
            headers,
          },
        );
      }
      if (
        modelProposalReview &&
        !earningsBatchPath.test(joined) &&
        !decisionPath.test(joined) &&
        !capturePath.test(joined) &&
        response.status === 409
      ) {
        const detail =
          data && typeof data === "object" && "detail" in data
            ? data.detail
            : null;
        const guidance =
          detail ===
          "Calculated market or model inputs changed during acceptance; preview again"
            ? "The saved calculation differed from the preview. Refresh the preview and compare the results before confirming again."
            : detail ===
                "A current reviewer preview is required before accepting this proposal"
              ? "The preview has expired. Refresh it before confirming again."
              : "The proposal conflicts with its current state. Check the saved decision and refresh the preview if it is still pending.";
        return Response.json({ detail: guidance }, { status: 409, headers });
      }
      if (
        (capturePath.test(joined) || decisionPath.test(joined)) &&
        (response.status === 409 || response.status === 422)
      ) {
        const detail =
          response.status === 422
            ? "Check the evidence, fiscal period, source basis and required review fields."
            : capturePath.test(joined)
              ? "The release window closed or the accepted model changed. Refresh this review."
              : "The evidence, accepted model or previous decision changed. Refresh this review.";
        return Response.json({ detail }, { status: response.status, headers });
      }
      if (
        (correctionPath.test(joined) || correctionPreviewPath.test(joined)) &&
        response.status === 409
      ) {
        const upstream = isRecord(data) ? data.detail : null;
        const duplicate =
          upstream ===
            "This broker reference already belongs to another transaction" ||
          upstream ===
            "This correction matches another transaction. Review transaction history";
        return Response.json(
          {
            code: duplicate ? "DUPLICATE" : "RELOAD",
            detail: duplicate
              ? "This correction matches another saved transaction."
              : "Reload the transaction to review its latest version.",
          },
          { status: 409, headers },
        );
      }
      if (activitiesPath.test(joined) || activityPreviewPath.test(joined)) {
        const messages: Record<number, string> = {
          403: "Activity approval requires portfolio owner access.",
          404: "The portfolio or selected listing is unavailable.",
          409: "This transaction conflicts with a saved receipt or its preview changed. Check recent activity, then preview again.",
          422: "Check the booking date, currency, listing, gross amount, fees and taxes against your confirmation.",
        };
        const currentBalanceError =
          isRecord(data) &&
          ((response.status === 409 &&
            data.detail ===
              "Portfolio balances changed. Refresh the booking form") ||
            (response.status === 422 &&
              data.detail === "Select one of the confirmed cash accounts"))
            ? data.detail
            : null;
        return Response.json(
          {
            detail:
              currentBalanceError ??
              (messages[response.status] ||
                "Activity is temporarily unavailable. Check your recent activity before retrying."),
          },
          {
            status: messages[response.status] ? response.status : 503,
            headers,
          },
        );
      }
      const message =
        response.status === 403 && ledgerBodyPath.test(joined)
          ? "Ledger writes require separate server-side owner authorization."
          : response.status === 409
            ? "The record changed or conflicts with existing data. Reload and retry."
            : response.status === 404
              ? "The requested record was not found."
              : response.status === 422
                ? ledgerBodyPath.test(joined)
                  ? "Check the ledger contract, exact listing/currency identities, dates and complete account observations."
                  : joined.endsWith("score-assessments")
                    ? "Check the score, status, reason and effective timestamp."
                    : joined.endsWith("candidate-pipeline-revisions")
                      ? "Check the Candidate stage sequence, gate outcomes, evidence, current score/model inputs and revision base."
                      : joined === "investment-thesis-revisions"
                        ? "Check the thesis, company/security identity, source evidence and current revision base."
                        : joined === "ranking-runs"
                          ? "Check the ranking type and run reason."
                          : joined === "fx-observations"
                            ? "Check the currencies, positive rate, effective timestamp and source."
                            : holdingSnapshotsPath.test(joined)
                              ? snapshotValidationMessage(data)
                              : joined.includes("financial-models")
                                ? "Check the model inputs, all three scenarios, probabilities, currency and revision base."
                                : "Check the lifecycle selection, reason and effective timestamp."
                : "Research data is unavailable. Check the API, database and migrations.";
      return Response.json(
        { detail: message },
        {
          status: [
            404,
            409,
            422,
            ...(ledgerBodyPath.test(joined) ? [403] : []),
          ].includes(response.status)
            ? response.status
            : 503,
          headers,
        },
      );
    }
    const portfolioId = path[1]?.toLowerCase();
    const valid = challengeRoute
      ? request.method === "GET"
        ? isExecutionChallengeList(data) &&
          data.items.every(
            (item) =>
              item.portfolio_id === portfolioId &&
              (!url.searchParams.has("run_id") ||
                item.run_id === url.searchParams.get("run_id")) &&
              (!url.searchParams.has("company_id") ||
                item.company_id === url.searchParams.get("company_id")) &&
              (!url.searchParams.has("challenge_id") ||
                item.id === url.searchParams.get("challenge_id")),
          )
        : isExecutionChallenge(data) &&
          isRecord(submitted) &&
          data.portfolio_id === portfolioId &&
          (challengeDecision
            ? data.id === path[3]?.toLowerCase() &&
              data.decision?.action === submitted.action &&
              data.decision?.note ===
                ((typeof submitted.note === "string" &&
                  submitted.note.trim()) ||
                  null)
            : typeof submitted.run_id === "string" &&
              typeof submitted.company_id === "string" &&
              data.run_id === submitted.run_id.toLowerCase() &&
              data.company_id === submitted.company_id.toLowerCase() &&
              typeof submitted.question === "string" &&
              data.question === submitted.question.trim())
      : request.method === "POST"
        ? thesisEdit.test(joined)
          ? isRecord(submitted) &&
            isInvestmentThesisPublicationResult(data) &&
            data.revision.company_id === joined.split("/")[1] &&
            typeof submitted.stream_key === "string" &&
            (submitted.target_model_revision_id &&
            submitted.stream_key.startsWith("model-brief:") &&
            submitted.stream_key.split(":")[2] !==
              submitted.target_model_revision_id
              ? data.revision.stream_key ===
                  "model-brief:" +
                    submitted.stream_key.split(":")[1] +
                    ":" +
                    submitted.target_model_revision_id &&
                data.revision.supersedes_revision_id === null &&
                data.revision.revision_number === 1
              : data.revision.stream_key === submitted.stream_key &&
                data.revision.supersedes_revision_id === submitted.base_id)
          : validWrite(joined, data)
        : validRead(joined, data, url.searchParams);
    if (
      !valid ||
      (sourceRevisionPath.test(joined) &&
        joined.endsWith("/preview") &&
        (!isRecord(submitted) ||
          !isRecord(data) ||
          submitted.base_revision_id !== data.base_revision_id)) ||
      (executionReviewPath.test(joined) &&
        url.searchParams.has("run_id") &&
        (!isExecutionReview(data) ||
          data.state !== "HISTORICAL" ||
          data.current?.id !== url.searchParams.get("run_id"))) ||
      (portfolioRiskPath.test(joined) &&
        (!isPortfolioRisk(data) ||
          data.window !== (url.searchParams.get("window") ?? "1Y"))) ||
      (holdingConfirmationPath.test(joined) &&
        !matchesOwnerConfirmation(submitted, data)) ||
      (request.method === "POST" &&
        narrativePath.test(joined) &&
        (!isRecord(submitted) ||
          !isInvestmentThesisPublicationResult(data) ||
          data.revision.stream_key !== submitted.stream_key ||
          data.revision.company_id !== submitted.company_id ||
          data.revision.security_id !== submitted.security_id ||
          data.revision.external_revision_id !==
            submitted.external_revision_id)) ||
      (transactionsPath.test(joined) &&
        (!isTransactionPage(data) ||
          data.items.length > Number(url.searchParams.get("limit") ?? 100) ||
          (search.has("kind") &&
            data.items.some(
              (row) => row.draft.kind !== search.get("kind"),
            )))) ||
      (correctionPreviewPath.test(joined) &&
        (!isCorrectionPreviewRequest(submitted) ||
          !(isActivityPreview(data) || isExportCorrectionPreview(data)) ||
          !sameEditableDraft(submitted.draft, data.draft))) ||
      (correctionPath.test(joined) &&
        (!isCorrectionRequest(submitted) ||
          !isTransactionDetail(data) ||
          data.version_sha256 === submitted.expected_version_sha256 ||
          data.revisions.at(-1)?.reason !== submitted.reason.trim() ||
          !sameEditableDraft(submitted.draft, data.draft))) ||
      (activityPreviewPath.test(joined) &&
        (!isActivityDraft(submitted) ||
          !isActivityPreview(data) ||
          !sameActivityDraft(
            data.existing_id
              ? {
                  ...submitted,
                  balance_snapshot_id: data.draft.balance_snapshot_id,
                }
              : submitted,
            data.draft,
          ))) ||
      (activitiesPath.test(joined) &&
        request.method === "POST" &&
        (!isActivityApproval(submitted) ||
          !isActivityReceipt(data) ||
          !sameActivityDraft(submitted.draft, data.draft) ||
          data.review_sha256 !== submitted.expected_review_sha256)) ||
      (request.method === "GET" &&
        capturePath.test(joined) &&
        (!isExpectationCaptures(data) ||
          data.some(
            (row) =>
              row.model_id !== url.searchParams.get("model_id") ||
              row.listing_id !== url.searchParams.get("listing_id"),
          ))) ||
      (request.method === "POST" &&
        capturePath.test(joined) &&
        (!isExpectationCapture(data) ||
          !isCaptureRequest(submitted) ||
          data.revision_id !== submitted.revision_id ||
          data.listing_id !== submitted.listing_id ||
          data.model_id !== submitted.model_id ||
          data.reporting_period_end !== submitted.reporting_period_end ||
          data.expected_release_date !== submitted.expected_release_date ||
          data.release_source_url !== submitted.release_source_url)) ||
      (request.method === "POST" &&
        decisionPath.test(joined) &&
        (!isExpectationDecision(data) ||
          !isDecisionRequest(submitted) ||
          data.comparison_digest !== submitted.comparison_digest ||
          data.actual_id !== submitted.comparison.actual_id ||
          data.expectation_id !== submitted.comparison.expectation_id ||
          data.outcome !== submitted.outcome)) ||
      (joined === "market-data/bootstrap-scope" &&
        (!isMarketBootstrapScopePreview(data) ||
          data.date_window.start !== search.get("start_date") ||
          data.date_window.end !== search.get("end_date"))) ||
      (joined === "market-data/historical-bootstrap" &&
        (!isHistoricalBootstrapReview(data) ||
          (search.has("run_id") &&
            data.run_id?.toLowerCase() !==
              search.get("run_id")?.toLowerCase()) ||
          (search.has("offset") &&
            String(data.offset) !== search.get("offset")))) ||
      (sensitivityPath.test(joined) &&
        (!isDcfSensitivity(data) ||
          data.revision_id.toLowerCase() !==
            search.get("base_revision_id")?.toLowerCase())) ||
      (returnHurdlePath.test(joined) &&
        (!isReturnHurdle(data) ||
          !matchesReturnHurdleRequest(data, {
            modelId: joined.split("/")[1].toLowerCase(),
            revisionId: search.get("base_revision_id")!.toLowerCase(),
            requiredReturn: search.get("required_return")!,
            entryPrice: search.get("entry_price"),
          }))) ||
      (ledgerListingPath.test(joined) &&
        (!isLedgerListingSearch(data) ||
          data.results.some(
            (row) =>
              row.ticker.toUpperCase() !==
              search.get("ticker")?.trim().toUpperCase(),
          )))
    )
      throw new Error("Invalid domain response");
    return Response.json(data, { status: response.status, headers });
  } catch (error) {
    if (
      (researchDiscussion.test(joined) || discussionPath.test(joined)) &&
      error instanceof Error &&
      error.name === "TimeoutError"
    )
      return Response.json(
        { detail: "Agent timeout." },
        { status: 504, headers },
      );
    return Response.json(
      {
        detail:
          "Research data is unavailable. Check the API, database and migrations.",
      },
      { status: 503, headers },
    );
  }
}

type Context = { params: Promise<{ path: string[] }> };
export async function GET(request: Request, context: Context) {
  return proxy(request, (await context.params).path);
}
export async function POST(request: Request, context: Context) {
  return proxy(request, (await context.params).path);
}
