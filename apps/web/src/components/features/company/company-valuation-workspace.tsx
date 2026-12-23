"use client";

import { CompanyDisclosure } from "./company-disclosure";
import { SourceRevisionEditor } from "./source-revision-editor";
import { usePublication } from "@/components/app/publication";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { MarketExpectations } from "../investor-agents/market-expectations";
import { ModelNarrativeWorkspace } from "./model-narrative-workspace";
import { DcfModelReasoning } from "./dcf-model-reasoning";
import { ModelRevisionReasoning } from "./model-revision-reasoning";
import { SelectedModelEvidence } from "./selected-model-evidence";
import { EarningsExpectations } from "./earnings-expectations/workspace";
import { AcceptedModelProjections } from "@/components/features/modeling/accepted-model-projections";
import { PageSection } from "@/components/app/page-section";
import { StatusIndicator } from "@/components/app/status-indicator";
import { CanonicalArchetypeExplorer } from "@/components/canonical-archetypes";
import { CanonicalDcfExplorer } from "@/components/canonical-dcf";
import { ModelMigrationStatus } from "@/components/model-migration-status";
import { ModelOutputs as CompanyModelOutputHistory } from "@/components/features/company/company-model-output-history";
import { ModelRevisionProposalReview } from "@/components/features/modeling/model-revision-proposal-review";
import { ScenarioValuePlot } from "@/components/features/modeling/scenario-value-plot";
import { DcfSensitivityPanel } from "@/components/features/modeling/dcf-sensitivity";
import { ReturnHurdleExplorer } from "@/components/features/modeling/return-hurdle-explorer";
import { useResearch } from "@/hooks/use-research";
import {
  DcfAssumptionWhatIf,
  exactDcfAssumption,
} from "./dcf-assumption-preview";
import {
  assumptionFromSearch,
  evidenceReturnHref,
  evidenceReviewFromSearch,
  modelAssumptionWhatIfHref,
  modelNarrativeReturnHref,
  type DcfAssumption,
} from "./model-evidence-review-link";
import {
  isCompanyAgentContext,
  isCompanyExpectedReturnHistory,
  isCompanyModelOutputsCurrent,
  isExtendedFinancialModels,
  isFinancialModels,
  isModelInputEvidenceList,
} from "@/lib/domain-contracts";
import {
  dateOnly,
  dateTime,
  formatCurrency,
  formatPercent,
  quantity,
  statusLabel,
} from "@/lib/display";
import { sourceUrl } from "@/lib/earnings-expectations";

import {
  modelDescriptors,
  sourceDrivers,
  methodFor,
  methodDisplay,
  methodLabels,
  methodDescriptions,
  methodOrder,
  scenarioNames,
  scenarioOutput,
  type ScenarioName,
  type ModelMethod,
  type ModelDescriptor,
} from "./company-valuation-models";

type Listing = {
  id: string;
  security_id: string;
  ticker: string;
  venue: string;
  currency?: string | null;
  is_demo: boolean;
};

function formatOutputValue(value: string | null, currency: string | null) {
  return formatCurrency(value, currency, 2, "Unavailable");
}

export function formatRatioValue(value: string | null) {
  return formatPercent(value, 1, "Unavailable");
}

function ScenarioComparison({
  descriptor,
  inputHref,
}: {
  descriptor: ModelDescriptor;
  inputHref?: (scenario: ScenarioName) => string | null;
}) {
  const [selected, setSelected] = useState<ScenarioName>("BASE");
  const output = descriptor.output;
  if (!output) return null;
  const scenarioPrefix = `${selected} `;
  const drivers = descriptor.sourceInputs
    ? sourceDrivers(descriptor.sourceInputs, selected)
    : descriptor.driverSets[selected].filter((driver) =>
        driver.label.startsWith(scenarioPrefix),
      );
  const growthLink = inputHref?.(selected);
  return (
    <ScenarioPanel
      cases={scenarioNames.map((scenario) => ({
        scenario,
        ...scenarioOutput(output, scenario),
      }))}
      currency={output.modelCurrency}
      close={descriptor.acceptedReference?.value ?? null}
      closeDate={descriptor.acceptedReference?.marketAt ?? null}
      selected={selected}
      onSelect={setSelected}
    >
      {" "}
      {drivers.length ? (
        <dl className="mt-2 divide-y text-sm">
          {drivers.map((driver) => (
            <div
              key={driver.label}
              className="flex items-baseline justify-between gap-3 py-1.5"
            >
              <dt className="min-w-0 text-muted-foreground">
                {driver.label.startsWith(scenarioPrefix)
                  ? driver.label.slice(scenarioPrefix.length)
                  : driver.label}
              </dt>
              <dd className="shrink-0 font-semibold tabular-nums">
                {driver.value === null
                  ? "Unavailable"
                  : driver.kind === "ratio"
                    ? formatRatioValue(driver.value)
                    : quantity(driver.value)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          {descriptor.sourceInputs?.profile === "P-MORN"
            ? "The source review published fixed valuation marks."
            : "Scenario inputs are unavailable."}
        </p>
      )}
      {growthLink && (
        <Link
          href={growthLink}
          className="mt-2 inline-flex min-h-8 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Test Year 1 revenue growth →
        </Link>
      )}
    </ScenarioPanel>
  );
}

export function ScenarioPanel({
  children,
  ...plot
}: React.ComponentProps<typeof ScenarioValuePlot> & {
  children: React.ReactNode;
}) {
  const { selected } = plot;
  return (
    <div className="grid min-w-0 items-start gap-4 border-t pt-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="min-w-0" aria-label="Scenario range">
        <h4 className="text-sm font-semibold">Scenario range</h4>
        <p className="mb-2 mt-1 text-xs text-muted-foreground">
          Fair value per share · {plot.currency ?? "currency unavailable"} ·
          Scenario probabilities
        </p>
        <ScenarioValuePlot {...plot} />
      </section>
      <section
        className="min-w-0 border-t pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0"
        aria-label="Selected scenario assumptions"
      >
        <h4 className="text-sm font-semibold">
          {selected[0] + selected.slice(1).toLowerCase()} assumptions
        </h4>
        {children}{" "}
      </section>
    </div>
  );
}

export function ValuationSummary({
  descriptor,
  onOpenNarrative,
  inputHref,
}: {
  descriptor: ModelDescriptor;
  onOpenNarrative?: () => void;
  inputHref?: (scenario: ScenarioName) => string | null;
}) {
  const accepted = descriptor.output;
  const current = descriptor.currentOutput;
  const quote = current ?? accepted;
  const currency = descriptor.currency;
  const fixedReview =
    descriptor.sourceInputs?.profile === "P-MORN" ||
    accepted?.methodology?.code === "REVIEWED_EQUITY_RETURN";
  const method = (current ?? accepted)?.methodology;
  const fixedReturn = fixedReview
    ? (descriptor.sourceInputs?.cells.AA212 ?? null)
    : null;
  const rateLabel = fixedReview
    ? "Reviewed equity return"
    : method?.perspective === "ENTERPRISE"
      ? "Expected enterprise IRR"
      : method?.perspective === "EQUITY"
        ? "Expected shareholder IRR"
        : "Recorded expected return";
  const quoteDate = quote?.priceEffectiveAt;
  return (
    <ValuationCard
      currency={currency}
      rateLabel={rateLabel}
      title={descriptor.native ? "Accepted valuation" : "Imported valuation"}
      version={
        descriptor.revisionNumber != null
          ? `Revision ${descriptor.revisionNumber}`
          : "Source snapshot"
      }
      fairValue={accepted?.weightedFv ?? null}
      effective={
        descriptor.effectiveAt
          ? dateTime(descriptor.effectiveAt)
          : "Effective date unavailable"
      }
      priceLabel={
        current ? "Current exact-listing price" : "Accepted reference price"
      }
      price={quote?.currentPrice ?? null}
      priceCurrency={quote?.modelCurrency ?? currency}
      priceDate={quoteDate ? dateTime(quoteDate) : "Price date unavailable"}
      status={quote?.priceStatus}
      comparisonLabel={
        current ? "Upside at this quote" : "Upside at acceptance"
      }
      comparison={formatRatioValue(quote?.weightedUpside ?? null)}
      rate={fixedReview ? fixedReturn : (quote?.expectedIrr ?? null)}
      rateNote={
        fixedReview
          ? descriptor.sourceInputs?.profile === "P-MORN"
            ? "September 2, 2026 review · fixed until reviewed again"
            : "Dated source review"
          : current
            ? "At this quote"
            : "At acceptance"
      }
    >
      {(quote?.priceReason || (!fixedReview && quote?.irrReason)) && (
        <p className="text-xs text-muted-foreground">
          {quote?.priceReason ?? quote?.irrReason}
        </p>
      )}
      <ScenarioComparison
        key={descriptor.key + (descriptor.revisionId ?? "")}
        descriptor={descriptor}
        inputHref={inputHref}
      />
      {onOpenNarrative && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onOpenNarrative}
        >
          Read model reasoning
        </Button>
      )}
    </ValuationCard>
  );
}

export function ValuationCard({
  currency,
  rateLabel,
  children,
  title,
  version,
  fairValue,
  effective,
  priceLabel,
  price,
  priceCurrency,
  priceDate,
  status,
  comparisonLabel,
  comparison,
  rate,
  rateNote,
}: {
  currency: string | null;
  rateLabel: string;
  children: React.ReactNode;
  title: string;
  version: string;
  fairValue: string | null;
  effective: string;
  priceLabel: string;
  price: string | null;
  priceCurrency: string | null;
  priceDate: string;
  status?: string | null;
  comparisonLabel: string;
  comparison: string;
  rate: string | null;
  rateNote: string;
}) {
  return (
    <Card className="min-w-0 overflow-hidden border-primary/20 shadow-none">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap justify-between gap-2">
          <CardTitle className="text-base">{title}</CardTitle>
          <span className="text-xs text-muted-foreground">{version}</span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">
              Weighted fair value / share
            </p>
            <strong className="mt-1 block break-words text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
              {formatOutputValue(fairValue, currency)}
            </strong>
            <p className="text-xs text-muted-foreground">{effective}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{priceLabel}</p>
            <strong className="mt-1 block break-words text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
              {formatOutputValue(price, priceCurrency)}
            </strong>
            <p className="text-xs text-muted-foreground">
              {priceDate}
              {status && status !== "FRESH" ? ` · ${statusLabel(status)}` : ""}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{comparisonLabel}</p>
            <strong className="mt-1 block text-xl font-semibold tabular-nums sm:text-2xl">
              {comparison}
            </strong>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{rateLabel}</p>
            <strong className="mt-1 block text-xl font-semibold tabular-nums sm:text-2xl">
              {formatRatioValue(rate)}
            </strong>
            <p className="text-xs text-muted-foreground">{rateNote}</p>
          </div>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function MethodSelector({
  descriptors,
  selected,
  selectedModelKey,
  onSelect,
  disabled = false,
}: {
  descriptors: ModelDescriptor[];
  selected: ModelMethod | null;
  selectedModelKey: string;
  onSelect: (method: ModelMethod) => void;
  disabled?: boolean;
}) {
  return (
    <Card className="min-w-0 shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Canonical financial models</CardTitle>
        <p className="text-sm text-muted-foreground">
          Select the applicable methodology before opening its assumptions. The
          application keeps enterprise UFCF and equity methods distinct.
        </p>
      </CardHeader>
      <CardContent className="grid gap-2 md:grid-cols-3">
        {methodOrder
          .filter(
            (method) =>
              method !== "SOURCE_SCENARIO_V1" ||
              descriptors.some((m) => m.method === method),
          )
          .map((method) => {
            const available = descriptors.filter(
              (item) => item.method === method && item.native,
            );
            const model =
              available.find((item) => item.key === selectedModelKey) ??
              available[0];
            return (
              <button
                key={method}
                type="button"
                aria-pressed={selected === method}
                disabled={disabled}
                onClick={() => onSelect(method)}
                className={`min-w-0 rounded-lg border px-2.5 py-3 sm:p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected === method ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{methodLabels[method]}</span>
                  <StatusIndicator
                    status={model ? model.output?.status : "NOT_MIGRATED"}
                    label={model ? "Accepted" : "Not accepted"}
                  />
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {methodDescriptions[method]}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {model
                    ? `${available.length} accepted · ${model.name} · revision ${model.revisionNumber ?? "—"}`
                    : "Choose this method to start a supported model."}
                </p>
              </button>
            );
          })}
      </CardContent>
    </Card>
  );
}

function AcceptedRevisionHistory({
  descriptor,
  onCompare,
}: {
  descriptor: ModelDescriptor | null;
  onCompare: () => void;
}) {
  if (!descriptor || !descriptor.native) {
    return (
      <EmptyState
        title="No native revision history is available"
        description="Imported output snapshots are read-only and do not contain accepted model inputs or revision ancestry."
      />
    );
  }
  const history = [...descriptor.revisionHistory].sort(
    (left, right) => (right.revisionNumber ?? 0) - (left.revisionNumber ?? 0),
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Accepted revisions</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Recorded revisions are immutable. Input-level comparisons are
            available in the method editor.
          </p>
        </div>
        {descriptor.method &&
          descriptor.method !== "SOURCE_SCENARIO_V1" &&
          history.length > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCompare}
            >
              Compare assumptions
            </Button>
          )}
      </div>
      {history.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No revision summaries were returned.
        </p>
      ) : (
        <ol className="divide-y rounded-md border">
          {history.map((revision) => (
            <li
              key={revision.id}
              className="grid gap-2 p-3 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1.3fr)]"
            >
              <div>
                <p className="text-sm font-medium">
                  Revision {revision.revisionNumber ?? "—"}
                  {revision.revisionNumber === descriptor.revisionNumber
                    ? " · current"
                    : ""}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Effective{" "}
                  {revision.effectiveAt
                    ? dateTime(revision.effectiveAt)
                    : "unavailable"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Recorded{" "}
                  {revision.recordedAt
                    ? dateTime(revision.recordedAt)
                    : "unavailable"}
                </p>
              </div>
              <div className="min-w-0 space-y-1 text-xs">
                <p className="break-words text-muted-foreground">
                  {revision.methodologyVersion ?? "Method version unavailable"}{" "}
                  · {revision.source ?? "Source not recorded"}
                </p>
                <p className="break-words">
                  {revision.rationale ?? "Rationale not recorded"}
                </p>
                <p className="tabular-nums text-muted-foreground">
                  Weighted fair value{" "}
                  {formatOutputValue(
                    revision.weightedFairValue,
                    descriptor.currency,
                  )}
                  {" · "}Expected return{" "}
                  {formatRatioValue(revision.expectedReturn)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function CompanyValuationWorkspace({
  companyName,
  companyId,
  listings,
  portfolioId,
  beforeLeave: beforeLeaveRef,
}: {
  companyId: string;
  companyName: string;
  listings: Listing[];
  portfolioId?: string;
  beforeLeave?: RefObject<(() => boolean) | null>;
}) {
  const contextState = useResearch(
    `companies/${encodeURIComponent(companyId)}/agent-context`,
    isCompanyAgentContext,
  );
  const dcfState = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-models`,
    isFinancialModels,
  );
  const archetypeState = useResearch(
    `companies/${encodeURIComponent(companyId)}/canonical-financial-models`,
    isExtendedFinancialModels,
  );
  const outputState = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-outputs/current`,
    isCompanyModelOutputsCurrent,
  );
  const returnState = useResearch(
    `companies/${encodeURIComponent(companyId)}/expected-return-history`,
    isCompanyExpectedReturnHistory,
  );
  const query = useSearchParams();
  const requestedModel = query?.get("model") ?? "";
  const requestedListing = query?.get("listing") ?? "";
  const requestedProposal = query?.get("proposal") ?? "";
  const desk = query?.get("desk") ?? "";
  const [hash, setHash] = useState("");
  const [editorIdentity, setEditorIdentity] = useState("");
  const identity = JSON.stringify([
    companyId,
    requestedModel,
    requestedListing,
  ]);
  const editorOpen = editorIdentity === identity;
  const setEditorOpen = (open: boolean) =>
    setEditorIdentity(open ? identity : "");
  const [draftStatus, setDraftStatus] = useState({ dirty: false, busy: false });
  const [inspectOpen, setInspectOpen] = useState(false);
  const [diagnostics, setDiagnostics] = useState(false);
  const [acceptedMessage, setAcceptedMessage] = useState(false);
  const linkedSection = sectionFromLink(hash, requestedProposal);
  const section =
    linkedSection !== "overview"
      ? linkedSection
      : (deskSections.find((item) => item.id === desk)?.id ?? "overview");
  const linkedEvidence =
    section === "reviews" ? evidenceReviewFromSearch(query) : null;
  const malformedEvidence =
    section === "reviews" &&
    Boolean(query?.has("reviewActual")) &&
    !linkedEvidence;
  const linkedAssumption =
    section === "what-if" ? assumptionFromSearch(query) : null;
  const assumptionRequested =
    section === "what-if" && Boolean(query?.has("assumptionRevision"));
  const reasoningReturnHref = modelNarrativeReturnHref(companyId, query);
  const evidenceRead = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    Boolean(linkedEvidence),
  );
  const targetEvidence = linkedEvidence
    ? evidenceRead.data?.find(
        (row) =>
          row.id === linkedEvidence.actualId &&
          row.revision_id === linkedEvidence.revisionId &&
          row.kind === "REPORTED_ACTUAL" &&
          sourceUrl(row.source_url),
      )
    : undefined;
  const auditLinked = [
    "model-migration-status",
    "model-output-history",
  ].includes(hash);

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash.slice(1));
    syncHash();
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("popstate", syncHash);
    return () => {
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("popstate", syncHash);
    };
  }, []);

  const descriptors = useMemo(
    () =>
      modelDescriptors(
        dcfState.data,
        archetypeState.data,
        (returnState.data?.current_calculations ?? []) as unknown as Record<
          string,
          unknown
        >[],
        outputState.data,
        contextState.data,
        returnState.data?.history,
      ),
    [
      dcfState.data,
      archetypeState.data,
      returnState.data,
      outputState.data,
      contextState.data,
    ],
  );

  const reads = [
    dcfState,
    archetypeState,
    contextState,
    outputState,
    returnState,
  ];
  const loading = reads.some((read) => !read.data && !read.error);
  const partialErrors = reads.filter((read) => read.error);
  const available = descriptors.filter(
    (model) =>
      !requestedListing ||
      !model.native ||
      model.listingId === requestedListing,
  );
  const requestedKey = requestedModel.includes(":")
    ? requestedModel
    : requestedModel
      ? `native:${requestedModel}`
      : "";
  const creating =
    requestedKey.startsWith("new:") && requestedKey !== "new:SOURCE_SCENARIO_V1"
      ? methodFor(requestedKey.slice(4))
      : null;
  const active = requestedKey
    ? (available.find((model) => model.key === requestedKey) ?? null)
    : linkedEvidence
      ? (available.find(
          (model) =>
            model.native && model.revisionId === linkedEvidence.revisionId,
        ) ?? null)
      : available.length === 1 && !requestedProposal
        ? available[0]
        : null;
  const method = active?.method ?? creating;
  const actualModel = active?.native
    ? [...(dcfState.data ?? []), ...(archetypeState.data ?? [])].find(
        (model) => model.id === active.modelId,
      )
    : undefined;
  const dcfModel =
    active?.method === "UFCF_DCF_10Y_FADE"
      ? dcfState.data?.find((model) => model.id === active.modelId)
      : undefined;
  const detailedReasoningModel =
    actualModel &&
    active &&
    actualModel.company_id === companyId &&
    actualModel.valuation_listing.id === active.listingId &&
    actualModel.current_revision_id === active.revisionId &&
    actualModel.current_revision.id === active.revisionId &&
    actualModel.current_revision.model_id === active.modelId
      ? actualModel
      : undefined;
  const contextRevision =
    contextState.data?.company.id === companyId &&
    contextState.data.native_models.find(
      (model) =>
        model.model_id === active?.modelId &&
        model.valuation_listing_id === active.listingId &&
        model.model_type === active.method &&
        model.accepted_revision.id === active.revisionId &&
        model.accepted_revision.model_id === model.model_id,
    )?.accepted_revision;
  const reasoningRevision =
    detailedReasoningModel?.current_revision || contextRevision;
  const exactAssumption =
    dcfModel &&
    linkedAssumption &&
    exactDcfAssumption(dcfModel, companyId, linkedAssumption) !== null
      ? linkedAssumption
      : null;
  const portfolioDecisionHref = portfolioId
    ? `/portfolio/${encodeURIComponent(portfolioId)}/decisions?company=${encodeURIComponent(companyId)}`
    : undefined;
  function assumptionHref(
    scenario: ScenarioName,
    year: number,
    field: DcfAssumption["field"],
  ) {
    if (!dcfModel) return null;
    const assumption: DcfAssumption = {
      modelId: dcfModel.id,
      revisionId: dcfModel.current_revision_id,
      listingId: dcfModel.valuation_listing.id,
      scenario,
      year,
      field,
    };
    return exactDcfAssumption(dcfModel, companyId, assumption) === null
      ? null
      : modelAssumptionWhatIfHref(
          companyId,
          assumption,
          query,
          section === "narrative" ? "narrative" : undefined,
        );
  }
  const relevantModelsAvailable =
    method === "UFCF_DCF_10Y_FADE"
      ? Boolean(dcfState.data)
      : Boolean(archetypeState.data);
  const editable = Boolean(
    method &&
    method !== "SOURCE_SCENARIO_V1" &&
    (actualModel || (creating && relevantModelsAvailable)),
  );
  const source = active?.sourceInputs;
  const publication = usePublication();
  const listing = listings.find((row) => row.id === requestedListing);
  const createListings = listing ? [listing] : listings;

  function guardDraft() {
    if (editorOpen && draftStatus.busy) return false;
    if (
      editorOpen &&
      draftStatus.dirty &&
      !window.confirm("Discard the unsaved changes to this model?")
    )
      return false;
    setEditorOpen(false);
    setDraftStatus({ dirty: false, busy: false });
    return true;
  }
  useEffect(() => {
    if (!editorOpen) return;
    function mayLeave() {
      if (
        draftStatus.busy ||
        (draftStatus.dirty &&
          !window.confirm("Discard the unsaved changes to this model?"))
      )
        return false;
      setEditorIdentity("");
      setDraftStatus({ dirty: false, busy: false });
      return true;
    }
    function preventUnload(event: BeforeUnloadEvent) {
      if (!draftStatus.dirty && !draftStatus.busy) return;
      event.preventDefault();
      event.returnValue = "";
    }
    if (beforeLeaveRef) beforeLeaveRef.current = mayLeave;
    window.addEventListener("beforeunload", preventUnload);
    return () => {
      if (beforeLeaveRef?.current === mayLeave) beforeLeaveRef.current = null;
      window.removeEventListener("beforeunload", preventUnload);
    };
  }, [beforeLeaveRef, draftStatus.busy, draftStatus.dirty, editorOpen]);
  function updateDesk(
    sectionId: string,
    modelKey?: string,
    listingId?: string | null,
  ) {
    if (!guardDraft()) return;
    setAcceptedMessage(false);
    setInspectOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("view", "valuation");
    url.searchParams.set("desk", sectionId);
    if (sectionId !== "reviews" || modelKey !== undefined) {
      url.searchParams.delete("proposal");
      url.searchParams.delete("reviewActual");
      url.searchParams.delete("reviewRevision");
    }
    if (sectionId !== "what-if" || modelKey !== undefined) {
      for (const key of [
        "assumptionFrom",
        "assumptionRevision",
        "assumptionScenario",
        "assumptionYear",
        "assumptionField",
      ])
        url.searchParams.delete(key);
    }
    if (modelKey !== undefined) {
      if (modelKey)
        url.searchParams.set("model", modelKey.replace(/^native:/, ""));
      else url.searchParams.delete("model");
      url.searchParams.delete("proposal");
    }
    if (listingId) url.searchParams.set("listing", listingId);
    url.hash = "";
    setHash("");
    window.history.pushState(null, "", url);
  }
  function chooseMethod(next: ModelMethod) {
    const same = available.filter(
      (item) => item.method === next && item.native,
    );
    const chosen =
      same.find((item) => item.key === active?.key) ??
      (same.length === 1 ? same[0] : null);
    if (same.length > 1 && !chosen) {
      document.getElementById("valuation-model")?.focus();
      return;
    }
    if (next === "SOURCE_SCENARIO_V1" && !chosen) {
      const sourceModels = descriptors.filter((item) => item.method === next);
      if (sourceModels.length === 1)
        updateDesk(
          "assumptions",
          sourceModels[0].key,
          sourceModels[0].listingId,
        );
      else document.getElementById("valuation-model")?.focus();
      return;
    }
    updateDesk("assumptions", chosen?.key ?? `new:${next}`, chosen?.listingId);
  }
  function refreshModels() {
    for (const read of reads) read.retry();
  }
  function onEditorDone(accepted: boolean) {
    setEditorOpen(false);
    setDraftStatus({ dirty: false, busy: false });
    if (accepted) {
      setAcceptedMessage(true);
      if (creating) {
        const url = new URL(window.location.href);
        url.searchParams.delete("model");
        window.history.replaceState(null, "", url);
      }
      refreshModels();
    }
  }
  function explorer(directEdit: boolean) {
    const props = {
      companyId,
      listings: creating ? createListings : listings,
      embedded: true,
      inspectionOnly: !directEdit,
      focusedModelId: active?.modelId ?? undefined,
      directEdit,
      onDraftStateChange: (dirty: boolean, busy: boolean) =>
        setDraftStatus((prior) =>
          prior.dirty === dirty && prior.busy === busy
            ? prior
            : { dirty, busy },
        ),
      onDone: onEditorDone,
    };
    if (method === "UFCF_DCF_10Y_FADE")
      return <CanonicalDcfExplorer {...props} />;
    if (
      method === "OWNER_CASH_FLOW_10Y" ||
      method === "RESIDUAL_INCOME_10Y_FADE"
    )
      return (
        <CanonicalArchetypeExplorer
          {...props}
          focusedKind={
            method === "OWNER_CASH_FLOW_10Y"
              ? "owner-cash-flow"
              : "residual-income"
          }
        />
      );
    return null;
  }

  const openNarrative =
    active?.native && active.modelId && active.listingId && active.revisionId
      ? () => updateDesk("narrative", active.key, active.listingId)
      : undefined;

  return (
    <ValuationDesk
      active={active}
      creating={creating}
      descriptors={descriptors}
      editorOpen={editorOpen}
      requestedKey={requestedKey}
      section={section}
      updateDesk={updateDesk}
    >
      {acceptedMessage && (
        <p
          role="status"
          className="rounded-md border border-positive/25 bg-positive/5 px-3 py-2 text-sm font-medium"
        >
          Model revision accepted.
        </p>
      )}
      {partialErrors.length > 0 && !loading && (
        <p className="rounded-md border border-warning/35 bg-warning/5 px-3 py-2 text-xs text-muted-foreground">
          Some model data could not be loaded.{" "}
          <button
            type="button"
            className="font-semibold text-primary underline"
            onClick={refreshModels}
          >
            Retry
          </button>
        </p>
      )}
      {loading ? (
        <PendingOrError retry={refreshModels} />
      ) : (
        <>
          {section === "overview" &&
            (active ? (
              <ValuationSummary
                descriptor={active}
                onOpenNarrative={openNarrative}
                inputHref={(scenario) =>
                  assumptionHref(scenario, 1, "revenue_growth")
                }
              />
            ) : (
              <EmptyState
                title={
                  available.length > 1 || requestedModel
                    ? "Select an accepted model"
                    : "No valuation is available"
                }
                description={
                  available.length > 1
                    ? "Choose a model to see its assumptions, listing and valuation."
                    : requestedModel
                      ? "The requested model is unavailable for this listing."
                      : "No accepted valuation is mapped to this listing."
                }
              />
            ))}
          {section === "market-expectations" &&
            (active?.native &&
            active.modelId &&
            active.listingId &&
            active.revisionId ? (
              <MarketExpectations
                key={active.key + active.revisionId}
                modelId={active.modelId}
                companyId={companyId}
                listingId={active.listingId}
                revisionId={active.revisionId}
              />
            ) : (
              <EmptyState
                title={
                  active
                    ? "Price analysis unavailable"
                    : "Select an accepted model"
                }
                description={
                  active
                    ? "This analysis needs an accepted model revision tied to the selected listing."
                    : "Choose a model and listing to investigate the assumptions behind its price."
                }
              />
            ))}
          {section === "narrative" &&
            (active?.native &&
            active.modelId &&
            active.listingId &&
            active.revisionId ? (
              <div key={active.key + active.revisionId} className="space-y-5">
                <ModelNarrativeWorkspace
                  companyName={companyName}
                  scope={{
                    companyId,
                    modelId: active.modelId,
                    listingId: active.listingId,
                    revisionId: active.revisionId,
                  }}
                  openAssumptions={() => updateDesk("assumptions")}
                  openValuation={() => updateDesk("overview")}
                  assumptionHref={assumptionHref}
                >
                  {reasoningRevision && (
                    <ModelRevisionReasoning
                      revision={reasoningRevision}
                      listing={
                        active.venue && active.ticker
                          ? `${active.venue}:${active.ticker}`
                          : "Selected listing"
                      }
                      openMarketExpectations={
                        active.method === "UFCF_DCF_10Y_FADE" ||
                        active.method === "OWNER_CASH_FLOW_10Y"
                          ? () => updateDesk("market-expectations")
                          : undefined
                      }
                      openReviews={() => updateDesk("reviews")}
                      openWhatIf={
                        dcfModel ? () => updateDesk("what-if") : undefined
                      }
                    >
                      {dcfModel && detailedReasoningModel === dcfModel && (
                        <DcfModelReasoning
                          model={dcfModel}
                          assumptionHref={assumptionHref}
                        />
                      )}
                    </ModelRevisionReasoning>
                  )}
                </ModelNarrativeWorkspace>
              </div>
            ) : (
              <EmptyState
                title="Select an accepted model"
                description="A narrative links sourced conditions to a specific listing and model revision."
              />
            ))}
          {section === "assumptions" && (
            <div className="space-y-4">
              <PageSection title="Model family" id="canonical-model-selector">
                <MethodSelector
                  descriptors={descriptors}
                  selected={method}
                  selectedModelKey={active?.key ?? ""}
                  onSelect={chooseMethod}
                  disabled={editorOpen}
                />
              </PageSection>
              {editable && method && (
                <Card className="min-w-0">
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">
                        {creating
                          ? `New ${methodLabels[method]} assumptions`
                          : "Accepted assumptions"}
                      </CardTitle>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {active?.name ??
                          listing?.ticker ??
                          methodLabels[method]}
                        {active?.revisionNumber
                          ? ` · Revision ${active.revisionNumber}`
                          : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      disabled={draftStatus.busy}
                      variant={editorOpen ? "outline" : "default"}
                      onClick={() =>
                        editorOpen ? guardDraft() : setEditorOpen(true)
                      }
                    >
                      {editorOpen
                        ? "Close editor"
                        : creating
                          ? `Start ${methodLabels[method]} model`
                          : "Edit accepted assumptions"}
                    </Button>
                  </CardHeader>
                  <CardContent>
                    {editorOpen ? (
                      explorer(true)
                    ) : active ? (
                      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
                        {active.driverSets.BASE.map((driver) => (
                          <div key={driver.label}>
                            <dt className="text-xs text-muted-foreground">
                              {driver.label}
                            </dt>
                            <dd className="mt-1 font-semibold tabular-nums">
                              {driver.kind === "ratio"
                                ? formatRatioValue(driver.value)
                                : quantity(driver.value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Start a draft to enter assumptions and preview its
                        valuation.
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}
              {openNarrative && !editorOpen && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openNarrative}
                >
                  Review the conditions behind these inputs
                </Button>
              )}
              {actualModel && !editorOpen && (
                <AcceptedModelProjections model={actualModel} />
              )}
              {active?.method === "SOURCE_SCENARIO_V1" && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Source assumptions
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {active.name} · Revision {active.revisionNumber}
                      {source?.profile === "P-MORN" && " · read-only"}
                    </p>
                    {!publication &&
                      source &&
                      source.profile !== "P-MORN" &&
                      active.modelId &&
                      active.revisionId && (
                        <Button
                          type="button"
                          className="w-fit"
                          disabled={draftStatus.busy}
                          variant={editorOpen ? "outline" : "default"}
                          onClick={() =>
                            editorOpen ? guardDraft() : setEditorOpen(true)
                          }
                        >
                          {editorOpen
                            ? "Close editor"
                            : "Edit accepted assumptions"}
                        </Button>
                      )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {source?.profile === "P-MORN" && (
                      <p className="text-sm">
                        The September 2, 2026 review fixes the scenario marks
                        and reviewed return. A new return requires another
                        review.
                      </p>
                    )}
                    {source?.profile === "W-TSM" && (
                      <p className="text-sm">
                        USD per NYSE ADR · {source.ordinary_per_receipt}{" "}
                        ordinary shares per ADR ·{" "}
                        {source.source_currency_per_usd} TWD per USD on{" "}
                        {source.conversion_date ?? "an unavailable date"}.
                      </p>
                    )}
                    {editorOpen &&
                      !publication &&
                      source &&
                      source.profile !== "P-MORN" &&
                      active.modelId &&
                      active.revisionId && (
                        <SourceRevisionEditor
                          key={active.revisionId}
                          model={active.modelId}
                          revision={active.revisionId}
                          onDone={onEditorDone}
                          status={setDraftStatus}
                        />
                      )}
                    {!editorOpen && source && source.profile !== "P-MORN" && (
                      <ScenarioComparison
                        key={active.key}
                        descriptor={active}
                      />
                    )}
                    {source && (
                      <details className="rounded-lg border p-3">
                        <summary className="cursor-pointer text-sm font-medium">
                          Accepted inputs by source cell
                        </summary>
                        <div className="mt-2 max-h-72 overflow-auto">
                          <table className="w-full text-left text-sm [&_th]:bg-muted [&_th]:p-2 [&_td]:border-t [&_td]:p-2 [&_td:last-child]:text-right [&_td:last-child]:tabular-nums">
                            <thead>
                              <tr>
                                <th>Source cell</th>
                                <th>Assumption</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(source.cells).map(
                                ([cell, value]) => (
                                  <tr key={cell}>
                                    <td>{cell}</td>
                                    <td>{value}</td>
                                  </tr>
                                ),
                              )}
                              {Object.entries(source.component_cells).map(
                                ([cell, value]) => (
                                  <tr key={"component" + cell}>
                                    <td>Capital IQ Pro · {cell}</td>
                                    <td>{value}</td>
                                  </tr>
                                ),
                              )}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
          {section === "what-if" && (
            <div className="space-y-4">
              {assumptionRequested && (
                <div className="space-y-3">
                  {exactAssumption && dcfModel ? (
                    <DcfAssumptionWhatIf
                      key={JSON.stringify(exactAssumption)}
                      companyId={companyId}
                      model={dcfModel}
                      assumption={exactAssumption}
                    />
                  ) : (
                    <EmptyState
                      title="Accepted input unavailable"
                      description={
                        reasoningReturnHref
                          ? "The linked input could not be verified for the accepted model. Reopen Narrative to select a current input."
                          : "The linked listing, scenario, year or accepted model revision could not be verified. Reopen Financials to select a current model input."
                      }
                    />
                  )}
                  <div className="flex flex-wrap gap-3 text-sm font-medium text-primary">
                    <Link
                      href={
                        reasoningReturnHref ??
                        evidenceReturnHref(companyId, query)
                      }
                    >
                      {reasoningReturnHref
                        ? "Back to model reasoning"
                        : "Back to Financials"}
                    </Link>
                    {portfolioDecisionHref && (
                      <Link href={portfolioDecisionHref}>
                        Return to portfolio decision
                      </Link>
                    )}
                  </div>
                </div>
              )}
              {active?.modelId &&
              active.revisionId &&
              active.listingId &&
              active.currency &&
              active.method &&
              active.method !== "SOURCE_SCENARIO_V1" ? (
                <ReturnHurdleExplorer
                  key={`return:${active.key}:${active.revisionId}`}
                  companyId={companyId}
                  modelId={active.modelId}
                  revisionId={active.revisionId}
                  listingId={active.listingId}
                  currency={active.currency}
                />
              ) : (
                <EmptyState
                  title={
                    source?.profile === "P-MORN"
                      ? "Fixed reviewed return"
                      : "No return simulation available"
                  }
                  description={
                    source?.profile === "P-MORN"
                      ? "The published marks do not contain a cash-flow stream for repricing. View the dated reviewed equity return in Overview."
                      : "Select an accepted model with an exact listing and a supported return method."
                  }
                />
              )}
              {active?.method === "UFCF_DCF_10Y_FADE" &&
                active.modelId &&
                active.revisionId && (
                  <DcfSensitivityPanel
                    key={`sensitivity:${active.key}:${active.revisionId}`}
                    modelId={active.modelId}
                    revisionId={active.revisionId}
                  />
                )}
            </div>
          )}
          {section === "reviews" && (
            <div className="space-y-4">
              {(linkedEvidence || malformedEvidence) && (
                <div className="space-y-2 rounded-xl border bg-card p-4">
                  <h3 className="font-semibold">Selected financial evidence</h3>
                  {targetEvidence ? (
                    <div className="space-y-1 text-sm">
                      <p>
                        <strong>
                          {targetEvidence.metric.replaceAll("_", " ")}
                        </strong>
                        {" · "}
                        {quantity(targetEvidence.value)} {targetEvidence.unit}
                        {" · "}
                        {targetEvidence.fiscal_period}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Period ended {dateOnly(targetEvidence.period_end)} ·
                        Published {dateOnly(targetEvidence.as_of)}
                        {" · "}
                        {targetEvidence.basis}
                      </p>
                      <a
                        className="font-medium text-primary underline"
                        href={targetEvidence.source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {targetEvidence.publisher} · {targetEvidence.locator}
                      </a>
                    </div>
                  ) : !evidenceRead.data && linkedEvidence ? (
                    <PendingOrError {...evidenceRead} />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      The reported observation could not be matched to the
                      current accepted revision.
                    </p>
                  )}
                  {targetEvidence &&
                    active?.revisionId !== targetEvidence.revision_id && (
                      <p className="text-sm text-muted-foreground">
                        No accepted model for the selected listing matches this
                        observation.
                      </p>
                    )}
                  <Link
                    href={evidenceReturnHref(companyId, query)}
                    className="inline-block text-sm font-medium text-primary underline"
                  >
                    Back to Financials
                  </Link>
                </div>
              )}
              {active?.native &&
                (active.method === "UFCF_DCF_10Y_FADE" ||
                  active.method === "OWNER_CASH_FLOW_10Y") &&
                active.listingId &&
                active.modelId &&
                active.revisionId &&
                (!linkedEvidence ||
                  (targetEvidence &&
                    active.revisionId === targetEvidence.revision_id)) &&
                !malformedEvidence && (
                  <EarningsExpectations
                    key={
                      active.key +
                      active.revisionId +
                      (targetEvidence?.id ?? "")
                    }
                    scope={{
                      companyId,
                      listingId: active.listingId,
                      modelId: active.modelId,
                      revisionId: active.revisionId,
                    }}
                    targetEvidence={targetEvidence}
                    dcfModel={targetEvidence ? dcfModel : undefined}
                    portfolioDecisionHref={portfolioDecisionHref}
                  />
                )}
              {active && (
                <SelectedModelEvidence
                  key={active.key}
                  companyId={companyId}
                  model={active}
                />
              )}
              {(active?.native || requestedProposal || !descriptors.length) && (
                <ModelRevisionProposalReview
                  key={JSON.stringify([active?.key, requestedProposal])}
                  companyId={companyId}
                  modelId={active?.modelId ?? undefined}
                  listingId={
                    active?.listingId ?? (requestedListing || undefined)
                  }
                />
              )}
              {!active && !requestedProposal && descriptors.length > 0 && (
                <EmptyState
                  title="Select a model to review"
                  description="Evidence and revision proposals are specific to a model and listing."
                />
              )}
            </div>
          )}
          {section === "history" && (
            <div className="space-y-4">
              {active && (
                <Card>
                  <CardContent className="pt-5">
                    <AcceptedRevisionHistory
                      descriptor={active}
                      onCompare={() => setInspectOpen(true)}
                    />
                  </CardContent>
                </Card>
              )}
              {active && (
                <CompanyDisclosure
                  title="Method & evidence"
                  description={
                    active.output?.methodology?.title ??
                    methodDisplay(active.method)
                  }
                >
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    {[
                      [
                        "Methodology",
                        active.output?.methodology?.title ??
                          methodDisplay(active.method),
                      ],
                      ["Source", active.source ?? "Not recorded"],
                      [
                        "Effective",
                        active.effectiveAt
                          ? dateTime(active.effectiveAt)
                          : "Unavailable",
                      ],
                      [
                        "Recorded",
                        active.recordedAt
                          ? dateTime(active.recordedAt)
                          : "Unavailable",
                      ],
                      [
                        "Quote observed",
                        active.quoteObservedAt
                          ? dateTime(active.quoteObservedAt)
                          : "Not recorded",
                      ],
                      [
                        "Calculated as of",
                        active.calculatedAsOf
                          ? dateTime(active.calculatedAsOf)
                          : "Not recorded",
                      ],
                      [
                        "Calculation known at",
                        active.calculationKnownAt
                          ? dateTime(active.calculationKnownAt)
                          : "Not recorded",
                      ],
                      [
                        "Accepted hurdle",
                        formatRatioValue(active.output?.hurdle ?? null),
                      ],
                      [
                        "Accepted excess return",
                        formatRatioValue(active.output?.expectedExcess ?? null),
                      ],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">
                          {label}
                        </dt>
                        <dd className="mt-1 break-words font-medium">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {active.output?.methodology?.limitation && (
                    <p className="text-xs text-muted-foreground">
                      {active.output.methodology.limitation}
                    </p>
                  )}
                  {active.rationale && (
                    <p className="text-sm">{active.rationale}</p>
                  )}
                </CompanyDisclosure>
              )}
              {editable && active && (
                <div className="rounded-xl border bg-card">
                  <button
                    type="button"
                    aria-expanded={inspectOpen}
                    className="w-full px-4 py-3 text-left text-sm font-semibold"
                    onClick={() => setInspectOpen(!inspectOpen)}
                  >
                    Inspect revisions &amp; workbook
                  </button>
                  {inspectOpen && (
                    <div className="border-t p-3">{explorer(false)}</div>
                  )}
                </div>
              )}
              <div className="rounded-xl border bg-card">
                <button
                  type="button"
                  aria-expanded={diagnostics || auditLinked}
                  className="w-full px-4 py-3 text-left text-sm font-semibold"
                  onClick={() => {
                    if (auditLinked) {
                      updateDesk("history");
                      setDiagnostics(false);
                    } else setDiagnostics(!diagnostics);
                  }}
                >
                  Imported outputs and migration diagnostics
                </button>
                {(diagnostics || auditLinked) && (
                  <div className="space-y-5 border-t p-3">
                    <ModelMigrationStatus companyId={companyId} />
                    <CompanyModelOutputHistory companyId={companyId} />
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </ValuationDesk>
  );
}

const deskSections = [
  { id: "overview", label: "Overview" },
  { id: "market-expectations", label: "What’s priced in?" },
  { id: "narrative", label: "Narrative" },
  { id: "assumptions", label: "Assumptions" },
  { id: "what-if", label: "What-if" },
  { id: "reviews", label: "Reviews" },
  { id: "history", label: "History" },
] as const;

export function sectionFromLink(hash: string, proposal: string) {
  if (["model-migration-status", "model-output-history"].includes(hash))
    return "history";
  if (
    [
      "canonical-models",
      "canonical-model-archetypes",
      "canonical-model-selector",
    ].includes(hash)
  )
    return "assumptions";
  if (proposal || hash === "model-proposals-title") return "reviews";
  return "overview";
}

export type ModelSection = (typeof deskSections)[number]["id"];
type DeskModel = Pick<
  ModelDescriptor,
  "key" | "method" | "name" | "listingId" | "ticker" | "venue" | "currency"
> & { methodLabel?: string };
export function ValuationDesk({
  active,
  creating,
  descriptors,
  editorOpen,
  requestedKey,
  section,
  updateDesk,
  available,
  children,
}: {
  active?: DeskModel | null;
  creating?: ModelMethod | null;
  descriptors: DeskModel[];
  editorOpen?: boolean;
  requestedKey?: string;
  section: ModelSection;
  updateDesk: (
    section: ModelSection,
    key?: string,
    listing?: string | null,
  ) => void;
  available?: readonly ModelSection[];
  children: React.ReactNode;
}) {
  return (
    <section
      id="valuation-workspace"
      aria-labelledby="valuation-workspace-title"
      className="min-w-0 space-y-4"
    >
      <PageSection title="Valuation workspace" id="valuation-workspace-title">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h3 className="break-words text-xl font-semibold tracking-tight">
              {active?.name ??
                (creating
                  ? `New ${methodLabels[creating]} model`
                  : "Company models")}
            </h3>
            {active && (
              <p className="mt-1 text-sm text-muted-foreground">
                {active.methodLabel ?? methodDisplay(active.method)} ·{" "}
                {active.ticker && active.venue
                  ? `${active.ticker} · ${active.venue}`
                  : "Listing unavailable"}{" "}
                · {active.currency ?? "Currency unavailable"}
              </p>
            )}
          </div>
          {descriptors.length > 0 && (
            <label
              htmlFor="valuation-model"
              className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground sm:max-w-[54%]"
            >
              Accepted model / listing
              <select
                id="valuation-model"
                className="min-h-10 w-full min-w-0 rounded-md border bg-card px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                value={active?.key ?? (creating ? requestedKey : "")}
                disabled={editorOpen}
                onChange={(event) => {
                  const chosen = descriptors.find(
                    (item) => item.key === event.target.value,
                  );
                  if (chosen) updateDesk(section, chosen.key, chosen.listingId);
                }}
              >
                <option value="" disabled>
                  Select an accepted model
                </option>
                {creating && (
                  <option value={requestedKey}>
                    New {methodLabels[creating]} model
                  </option>
                )}
                {descriptors.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.name} ·{" "}
                    {item.methodLabel ?? methodDisplay(item.method)} ·{" "}
                    {item.ticker ?? "Unmapped"} {item.venue ?? ""} ·{" "}
                    {item.currency ?? "Currency unavailable"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <nav
          aria-label="Model workspace sections"
          className="mt-4 flex flex-wrap gap-1 border-t pt-2"
        >
          {deskSections.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={section === item.id ? "page" : undefined}
              disabled={available !== undefined && !available.includes(item.id)}
              onClick={() => {
                if (section !== item.id) updateDesk(item.id);
              }}
              className={`min-h-10 rounded-md px-3 text-sm font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${section === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </PageSection>
      {children}
    </section>
  );
}
