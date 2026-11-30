"use client";

import { useId, useRef, useState } from "react";
import {
  DraftScenarioSwitch,
  ForecastYear,
  RatioField,
  useDraftProtection,
  type EditorIntegration,
} from "@/components/features/modeling/assumption-editor-controls";
import { dateTime } from "@/lib/display";
import { PendingOrError } from "@/components/app/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import { FinancialOutputComparison } from "@/components/features/modeling/financial-output-comparison";
import {
  isAdditionalModelContractImport,
  isAdditionalModelContractPreview,
  isAdditionalModelPortableContractResponse,
  isExtendedFinancialModels,
  isExtendedFinancialModel,
  isExtendedFinancialModelRevision,
  isOwnerCashFlowCalculationPreview,
  isResidualIncomeCalculationPreview,
  type AdditionalModelPortableContract,
  type AdditionalModelContractPreview,
  type ExtendedFinancialModel,
  type OwnerCashFlowInput,
  type OwnerCashFlowCalculationPreview,
  type OwnerCashFlowRevisionRead,
  type ResidualIncomeInput,
  type ResidualIncomeCalculationPreview,
  type ResidualIncomeRevisionRead,
} from "@/lib/domain-contracts";

type Kind = "owner-cash-flow" | "residual-income";
type Input = OwnerCashFlowInput | ResidualIncomeInput;
type Listing = {
  id: string;
  ticker: string;
  venue: string;
  currency?: string | null;
};
type Draft = {
  model: ExtendedFinancialModel | null;
  kind: Kind;
  input: Input;
  listing: string;
  currency: string;
  name: string;
  rationale: string;
  source: string;
  preview:
    OwnerCashFlowCalculationPreview | ResidualIncomeCalculationPreview | null;
};
type ContractDraft = { id: string; value: AdditionalModelPortableContract };
const cases = ["BEAR", "BASE", "BULL"] as const;

const emptyOwner = (): OwnerCashFlowInput => ({
  base: { base_revenue: "", net_cash: "", diluted_shares: "" },
  scenarios: cases.map((scenario, i) => ({
    scenario,
    probability: ["0.2", "0.6", "0.2"][i],
    required_return: "",
    terminal_growth: "",
    rationale: "",
    years: Array.from({ length: 10 }, (_, year) => ({
      forecast_year: year + 1,
      revenue_growth: "",
      owner_cash_flow_margin: "",
    })),
  })),
});
const emptyResidual = (): ResidualIncomeInput => ({
  base: { current_book_value_per_share: "", payout_ratio: "" },
  scenarios: cases.map((scenario, i) => ({
    scenario,
    probability: ["0.28", "0.56", "0.16"][i],
    starting_roe: "",
    cost_of_equity: "",
    terminal_growth: "",
    mature_roe: "",
    rationale: "",
  })),
});

function InputField({
  fieldId,
  numeric = true,
  label,
  value,
  onChange,
}: {
  fieldId?: string;
  numeric?: boolean;
  label: string;
  value: string | number;
  onChange: (value: string) => void;
}) {
  const generatedId = useId().replaceAll(":", "");
  const id =
    fieldId ??
    `${generatedId}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode={numeric ? "decimal" : "text"}
        className="flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 tabular-nums"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function ModelOutputs({ model }: { model: ExtendedFinancialModel }) {
  return (
    <FinancialOutputComparison
      output={model.current_revision.outputs}
      currency={model.model_currency}
    />
  );
}

function DraftProjection({
  kind,
  preview,
}: {
  kind: Kind;
  preview: Draft["preview"];
}) {
  if (!preview) return null;
  const rows = preview.projections.filter((row) => row.scenario === "BASE");
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full min-w-[38rem] text-left text-xs tabular-nums">
        <caption className="px-3 py-2 text-left font-medium">
          Base-case projection · {preview.model_currency}
        </caption>
        <thead className="border-y bg-muted/50 text-muted-foreground">
          {kind === "owner-cash-flow" ? (
            <tr>
              <th className="p-2">Year</th>
              <th className="p-2">Revenue (billions)</th>
              <th className="p-2">Owner CF/share</th>
              <th className="p-2">PV/share</th>
            </tr>
          ) : (
            <tr>
              <th className="p-2">Year</th>
              <th className="p-2">ROE</th>
              <th className="p-2">Earnings/share</th>
              <th className="p-2">Dividend/share</th>
              <th className="p-2">Ending BV/share</th>
              <th className="p-2">Residual income/share</th>
            </tr>
          )}
        </thead>
        <tbody>
          {rows.map((row) =>
            kind === "owner-cash-flow" ? (
              <tr key={row.forecast_year} className="border-b last:border-0">
                <td className="p-2">{row.forecast_year}</td>
                <td className="p-2">
                  {"revenue" in row ? Number(row.revenue).toFixed(2) : "—"}
                </td>
                <td className="p-2">
                  {"owner_cash_flow_per_share" in row
                    ? Number(row.owner_cash_flow_per_share).toFixed(2)
                    : "—"}
                </td>
                <td className="p-2">
                  {"present_value_per_share" in row
                    ? Number(row.present_value_per_share).toFixed(2)
                    : "—"}
                </td>
              </tr>
            ) : (
              <tr key={row.forecast_year} className="border-b last:border-0">
                <td className="p-2">{row.forecast_year}</td>
                <td className="p-2">
                  {"return_on_equity" in row
                    ? (Number(row.return_on_equity) * 100).toFixed(1) + "%"
                    : "—"}
                </td>
                <td className="p-2">
                  {"net_income_per_share" in row
                    ? Number(row.net_income_per_share).toFixed(2)
                    : "—"}
                </td>
                <td className="p-2">
                  {"dividend_per_share" in row
                    ? Number(row.dividend_per_share).toFixed(2)
                    : "—"}
                </td>
                <td className="p-2">
                  {"ending_book_value_per_share" in row
                    ? Number(row.ending_book_value_per_share).toFixed(2)
                    : "—"}
                </td>
                <td className="p-2">
                  {"residual_income_per_share" in row
                    ? Number(row.residual_income_per_share).toFixed(2)
                    : "—"}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

function currentInput(model: ExtendedFinancialModel): Input {
  if (model.model_type === "OWNER_CASH_FLOW_10Y") {
    const value = model.current_revision as OwnerCashFlowRevisionRead;
    return { base: value.base, scenarios: value.scenarios };
  }
  const value = model.current_revision as ResidualIncomeRevisionRead;
  return { base: value.base, scenarios: value.scenarios };
}

type ExplorerProps = EditorIntegration & {
  companyId: string;
  listings: Listing[];
  focusedKind?: Kind;
  focusedModelId?: string;
  embedded?: boolean;
  inspectionOnly?: boolean;
};

function makeDraft(
  kind: Kind,
  model: ExtendedFinancialModel | null,
  listings: Listing[],
): Draft {
  return {
    kind,
    model,
    input: model
      ? currentInput(model)
      : kind === "owner-cash-flow"
        ? emptyOwner()
        : emptyResidual(),
    listing: model?.valuation_listing.id ?? listings[0]?.id ?? "",
    currency: model?.model_currency ?? "",
    name:
      model?.model_name ??
      (kind === "owner-cash-flow"
        ? "Owner cash-flow model"
        : "Residual-income model"),
    rationale: "",
    source: "Company Explorer",
    preview: null,
  };
}

export function CanonicalArchetypeExplorer(props: ExplorerProps) {
  return (
    <ArchetypeLoader
      key={[
        props.companyId,
        props.focusedKind,
        props.focusedModelId,
        props.directEdit,
        props.inspectionOnly,
      ].join("/")}
      {...props}
    />
  );
}

function ArchetypeLoader(props: ExplorerProps) {
  const state = useResearch(
    "companies/" +
      encodeURIComponent(props.companyId) +
      "/canonical-financial-models",
    isExtendedFinancialModels,
  );
  // A refresh may fail while a draft is open. Keep its original model mounted.
  const [lastRead, setLastRead] = useState(state.data);
  if (state.data && state.data !== lastRead) setLastRead(state.data);
  const records = state.data ?? lastRead;
  if (!records || (state.error && !props.directEdit))
    return <PendingOrError error={state.error} retry={state.retry} />;
  const models = records.filter(
    (model) =>
      model.company_id === props.companyId &&
      model.current_revision.model_id === model.id &&
      (!props.focusedModelId || model.id === props.focusedModelId) &&
      (!props.focusedKind ||
        model.model_type ===
          (props.focusedKind === "owner-cash-flow"
            ? "OWNER_CASH_FLOW_10Y"
            : "RESIDUAL_INCOME_10Y_FADE")),
  );
  if (props.directEdit && (props.inspectionOnly || !props.focusedKind)) {
    return (
      <p role="status">
        The selected model is unavailable. Return to the model selector to
        choose a current revision.
      </p>
    );
  }
  return (
    <>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          Could not refresh the accepted model.{" "}
          <button type="button" onClick={state.retry} className="underline">
            Retry
          </button>
        </p>
      )}
      <ArchetypeWorkspace
        {...props}
        models={models}
        reload={state.retry}
        refreshFailed={Boolean(state.error)}
      />
    </>
  );
}

function ArchetypeWorkspace({
  companyId,
  listings,
  focusedKind,
  focusedModelId,
  embedded = false,
  directEdit = false,
  inspectionOnly = false,
  onDone,
  onDraftStateChange,
  models,
  reload,
  refreshFailed,
}: ExplorerProps & {
  models: ExtendedFinancialModel[];
  reload: () => void;
  refreshFailed: boolean;
}) {
  const [draft, setDraft] = useState<Draft | null>(() =>
    directEdit && focusedKind && (!focusedModelId || models.length > 0)
      ? makeDraft(focusedKind, focusedModelId ? models[0] : null, listings)
      : null,
  );
  const [initialDraft, setInitialDraft] = useState<Draft | null>(draft);
  const [contract, setContract] = useState<ContractDraft | null>(null);
  const [contractPreview, setContractPreview] =
    useState<AdditionalModelContractPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [stale, setStale] = useState(false);
  const [shownScenario, setShownScenario] =
    useState<(typeof cases)[number]>("BASE");
  const [yearNumber, setYearNumber] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const dirty =
    !!draft &&
    !!initialDraft &&
    JSON.stringify({ ...draft, model: null, preview: null }) !==
      JSON.stringify({ ...initialDraft, model: null, preview: null });
  useDraftProtection(dirty, busy, onDraftStateChange);
  const modelAdvanced =
    stale ||
    !!(
      draft?.model &&
      models.find((m) => m.id === draft.model?.id)?.current_revision_id !==
        draft.model.current_revision_id
    );
  const canDiscard = () =>
    !busy && (!dirty || window.confirm("Discard your unsaved model changes?"));

  const begin = (kind: Kind, model: ExtendedFinancialModel | null = null) => {
    if (!canDiscard()) return;
    const next = makeDraft(kind, model, listings);
    generation.current++;
    setDraft(next);
    setInitialDraft(next);
    setReviewing(false);
    setStale(false);
    setError(null);
    setMessage(null);
    setShownScenario("BASE");
    setYearNumber(1);
  };

  const changeDraft = (update: Partial<Draft>, recalculates = true) => {
    if (recalculates) {
      generation.current++;
      setReviewing(false);
    }
    setError(null);
    setDraft((old) =>
      old
        ? { ...old, ...update, ...(recalculates ? { preview: null } : {}) }
        : null,
    );
  };

  const base = (field: string, value: string) => {
    generation.current++;
    setReviewing(false);
    setError(null);
    setDraft((old) => {
      if (!old) return old;
      const next = { ...old.input.base, [field]: value };
      return {
        ...old,
        input: { ...old.input, base: next } as Input,
        preview: null,
      };
    });
  };
  const scenario = (i: number, field: string, value: string, year?: number) => {
    generation.current++;
    setReviewing(false);
    setError(null);
    setDraft((old) => {
      if (!old) return old;
      const input = old.input;
      const items = [...input.scenarios];
      if (old.kind === "owner-cash-flow") {
        const owner = input as OwnerCashFlowInput;
        const item = { ...owner.scenarios[i] };
        if (year === undefined) Object.assign(item, { [field]: value });
        else {
          const years = [...item.years];
          years[year] = {
            ...years[year],
            [field]: field === "diluted_shares" && !value ? null : value,
          };
          item.years = years;
        }
        items[i] = item;
      } else {
        const residual = input as ResidualIncomeInput;
        items[i] = { ...residual.scenarios[i], [field]: value };
      }
      return {
        ...old,
        input: { ...input, scenarios: items } as Input,
        preview: null,
      };
    });
  };

  const preview = async () => {
    if (!draft || busy || modelAdvanced || refreshFailed) return;
    const request = ++generation.current;
    setReviewing(false);
    setDraft({ ...draft, preview: null });
    const path = draft.model
      ? "canonical-financial-models/" +
        draft.model.id +
        "/" +
        draft.kind +
        "/revisions/preview"
      : "companies/" +
        encodeURIComponent(companyId) +
        "/canonical-financial-models/" +
        draft.kind +
        "/preview";
    const body = draft.model
      ? { base_revision_id: draft.model.current_revision_id, ...draft.input }
      : {
          valuation_listing_id: draft.listing,
          model_currency: draft.currency,
          ...draft.input,
        };
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/research/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: unknown = await response.json();
      const valid =
        draft.kind === "owner-cash-flow"
          ? isOwnerCashFlowCalculationPreview(result)
          : isResidualIncomeCalculationPreview(result);
      if (request !== generation.current) return;
      const candidate = valid
        ? (result as NonNullable<Draft["preview"]>)
        : null;
      if (
        !response.ok ||
        !candidate ||
        candidate.model_id !== (draft.model?.id ?? null) ||
        candidate.base_revision_id !==
          (draft.model?.current_revision_id ?? null) ||
        candidate.current_revision_id !==
          (draft.model?.current_revision_id ?? null) ||
        candidate.current_revision_number !==
          (draft.model?.current_revision.revision_number ?? null) ||
        candidate.model_currency !== draft.currency ||
        candidate.outputs.model_currency !== draft.currency
      ) {
        if (response.status === 409) setStale(true);
        setError(
          response.status === 409
            ? "The model base changed. Reload the latest revision."
            : "Check required assumptions and terminal spread, then preview again.",
        );
      } else {
        setDraft((old) =>
          old && request === generation.current
            ? { ...old, preview: candidate }
            : old,
        );
      }
    } catch {
      if (request === generation.current)
        setError("Research services are unavailable. Check the API and retry.");
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    if (
      !draft ||
      !draft.preview ||
      !reviewing ||
      !draft.rationale.trim() ||
      !draft.name.trim() ||
      modelAdvanced ||
      refreshFailed ||
      busy
    )
      return;
    const revision = {
      ...draft.input,
      base_revision_id: draft.model?.current_revision_id ?? null,
      source_revision_id: null,
      actor: "LOCAL_USER",
      source: draft.source.trim() || "Company Explorer",
      rationale: draft.rationale.trim(),
      effective_at: new Date().toISOString(),
    };
    const path = draft.model
      ? "canonical-financial-models/" +
        draft.model.id +
        "/" +
        draft.kind +
        "/revisions"
      : "companies/" +
        encodeURIComponent(companyId) +
        "/canonical-financial-models/" +
        draft.kind;
    const body = draft.model
      ? revision
      : {
          model_name: draft.name,
          valuation_listing_id: draft.listing,
          model_currency: draft.currency,
          source_model_key: null,
          initial_revision: revision,
        };
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/research/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: unknown = await response.json();
      const confirmed = draft.model
        ? isExtendedFinancialModelRevision(result) &&
          result.model_id === draft.model.id &&
          result.base_revision_id === draft.model.current_revision_id &&
          result.revision_number ===
            draft.model.current_revision.revision_number + 1
        : isExtendedFinancialModel(result) &&
          result.company_id === companyId &&
          result.valuation_listing.id === draft.listing &&
          result.model_currency === draft.currency &&
          result.model_type ===
            (draft.kind === "owner-cash-flow"
              ? "OWNER_CASH_FLOW_10Y"
              : "RESIDUAL_INCOME_10Y_FADE");
      if (!response.ok || !confirmed) {
        setReviewing(false);
        if (response.status === 409) {
          setStale(true);
          setDraft({ ...draft, preview: null });
        }
        setError(
          response.status === 409
            ? "The model advanced while you edited. Reload before accepting."
            : "The revision could not be accepted. Check assumptions and provenance.",
        );
      } else {
        setDraft(null);
        setMessage("Accepted as a new immutable model revision.");
        onDone?.(true);
        reload();
      }
    } catch {
      setError("Research services are unavailable. Retry the acceptance.");
    } finally {
      setBusy(false);
    }
  };

  const exportContract = async (model: ExtendedFinancialModel) => {
    try {
      const response = await fetch(
        "/api/research/canonical-financial-models/" + model.id + "/contract",
      );
      const value: unknown = await response.json();
      if (!response.ok || !isAdditionalModelPortableContractResponse(value)) {
        setError("Could not export the v2 Sheets contract.");
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(value, null, 2)], {
          type: "application/json",
        }),
      );
      link.download =
        (model.source_model_key ?? model.id) + "-model-contract-v2.json";
      link.click();
      URL.revokeObjectURL(link.href);
      setContract({ id: model.id, value });
      setContractPreview(null);
    } catch {
      setError("Could not export the portable model contract.");
    }
  };

  const readContract = async (model: ExtendedFinancialModel, file?: File) => {
    if (!file) return;
    try {
      const value: unknown = JSON.parse(await file.text());
      if (
        !isAdditionalModelPortableContractResponse(value) ||
        value.model_id !== model.id
      ) {
        setError("Choose a v2 contract exported from this model.");
        return;
      }
      setContract({ id: model.id, value });
      setContractPreview(null);
    } catch {
      setError("The selected contract is not valid JSON.");
    }
  };

  const previewContract = async () => {
    if (!contract) return;
    setBusy(true);
    try {
      const response = await fetch(
        "/api/research/canonical-financial-models/" +
          contract.id +
          "/contract/preview",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(contract.value),
        },
      );
      const data: unknown = await response.json();
      if (!response.ok || !isAdditionalModelContractPreview(data)) {
        setError("The external revision could not be previewed.");
      } else setContractPreview(data);
    } catch {
      setError("Could not preview the external model update.");
    } finally {
      setBusy(false);
    }
  };

  const importContract = async () => {
    if (!contract || contractPreview?.status !== "READY") return;
    if (!contract.value.candidate_revision.rationale?.trim()) {
      setError("Add a rationale to the contract before acceptance.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(
        "/api/research/canonical-financial-models/" +
          contract.id +
          "/contract/import",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(contract.value),
        },
      );
      const data: unknown = await response.json();
      if (!response.ok || !isAdditionalModelContractImport(data)) {
        setError(
          "The external revision conflicted with current state. Export again and reconcile.",
        );
      } else {
        setContract(null);
        setContractPreview(null);
        setMessage(
          "Sheets-originated state was accepted into canonical revision history.",
        );
        reload();
      }
    } catch {
      setError("Could not import the external revision.");
    } finally {
      setBusy(false);
    }
  };

  const selectedScenario =
    draft?.input.scenarios.findIndex(
      (item) => item.scenario === shownScenario,
    ) ?? -1;
  const ownerCase =
    draft?.kind === "owner-cash-flow"
      ? (draft.input as OwnerCashFlowInput).scenarios[selectedScenario]
      : undefined;
  const residualCase =
    draft?.kind === "residual-income"
      ? (draft.input as ResidualIncomeInput).scenarios[selectedScenario]
      : undefined;
  const activeCase = ownerCase ?? residualCase;
  const yearIndex =
    ownerCase?.years.findIndex((year) => year.forecast_year === yearNumber) ??
    -1;
  const ownerYear = ownerCase?.years[yearIndex];
  const visibleModels = directEdit ? [] : models;
  const cancel = () => {
    if (!canDiscard()) return;
    generation.current++;
    setDraft(null);
    setReviewing(false);
    setError(null);
    onDone?.(false);
  };

  return (
    <section id="canonical-model-archetypes" className="space-y-4">
      {directEdit && focusedModelId && !draft && !message && (
        <p role="status">
          The selected model is unavailable. Return to the model selector to
          choose a current revision.
        </p>
      )}
      {!embedded && (
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">
              Owner cash flow and residual income
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Review fair values, assumptions and past revisions for each
              method.
            </p>
          </div>
          {!inspectionOnly && (
            <div className="flex flex-wrap gap-2">
              {(!focusedKind || focusedKind === "owner-cash-flow") && (
                <Button
                  variant="outline"
                  onClick={() => begin("owner-cash-flow")}
                >
                  New owner cash-flow model
                </Button>
              )}
              {(!focusedKind || focusedKind === "residual-income") && (
                <Button
                  variant="outline"
                  onClick={() => begin("residual-income")}
                >
                  New residual-income model
                </Button>
              )}
            </div>
          )}
        </header>
      )}
      {message && (
        <p
          role="status"
          className="rounded-md border border-primary/40 p-3 text-sm"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 p-3 text-sm"
        >
          {error}
        </p>
      )}
      {!directEdit && visibleModels.length === 0 && (
        <Card>
          <CardContent className="py-5 text-sm text-muted-foreground">
            {focusedKind
              ? `No accepted ${focusedKind === "owner-cash-flow" ? "owner cash-flow" : "residual-income"} model is available for this company.`
              : "No additional-method model is accepted for this company."}
          </CardContent>
        </Card>
      )}
      {visibleModels.map((model) => (
        <Card key={model.id}>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{model.model_name}</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  {model.model_type === "OWNER_CASH_FLOW_10Y"
                    ? "Owner cash flow"
                    : "Residual income"}{" "}
                  · {model.valuation_listing.ticker} · {model.model_currency}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!inspectionOnly && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      begin(
                        model.model_type === "OWNER_CASH_FLOW_10Y"
                          ? "owner-cash-flow"
                          : "residual-income",
                        model,
                      )
                    }
                  >
                    Edit assumptions
                  </Button>
                )}
                <Button
                  variant="ghost"
                  onClick={() => void exportContract(model)}
                >
                  Export Sheets contract
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                Revision {model.current_revision.revision_number}
              </Badge>
              <Badge
                variant={
                  model.current_revision.outputs.status === "COMPLETE"
                    ? "default"
                    : "secondary"
                }
              >
                {model.current_revision.outputs.status}
              </Badge>
              <span className="text-xs text-muted-foreground">
                Recorded {dateTime(model.current_revision.recorded_at)} ·{" "}
                {model.current_revision.actor}
              </span>
            </div>
            <ModelOutputs model={model} />
            {model.current_revision.outputs.status === "PARTIAL" && (
              <p className="text-xs text-muted-foreground">
                Price-dependent results are explicitly unavailable:{" "}
                {model.current_revision.outputs.price_unavailable_reason ??
                  model.current_revision.outputs.irr_unavailable_reason}
              </p>
            )}
            <p className="text-sm">{model.current_revision.rationale}</p>
            <details className="rounded-md border px-3">
              <summary className="cursor-pointer py-3 text-sm font-medium">
                Revision history ({model.history.length})
              </summary>
              <ul className="space-y-3 pb-3">
                {model.history.map((revision) => (
                  <li key={revision.id} className="border-t pt-3">
                    <p className="text-sm font-medium">
                      Revision {revision.revision_number} ·{" "}
                      {dateTime(revision.recorded_at)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {revision.rationale}
                    </p>
                    <div className="mt-3">
                      <FinancialOutputComparison
                        output={revision.outputs}
                        currency={model.model_currency}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </details>
            <details className="rounded-md border px-3">
              <summary className="cursor-pointer py-3 text-sm font-medium">
                Sheets and external authoring
              </summary>
              <div className="space-y-3 pb-4">
                <p className="text-xs text-muted-foreground">
                  Portable contract v2 exports method-specific assumptions.
                  Preview shows input and output differences; stale bases are
                  rejected.
                </p>
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium">Candidate contract JSON</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="block w-full text-sm"
                    onChange={(event) =>
                      void readContract(model, event.target.files?.[0])
                    }
                  />
                </label>
                {contract?.id === model.id && (
                  <>
                    <label className="block space-y-1.5 text-sm">
                      <span className="font-medium">
                        External revision rationale
                      </span>
                      <textarea
                        className="min-h-20 w-full rounded-md border bg-background p-3 text-sm"
                        value={
                          contract.value.candidate_revision.rationale ?? ""
                        }
                        onChange={(event) => {
                          setContract({
                            ...contract,
                            value: {
                              ...contract.value,
                              candidate_revision: {
                                ...contract.value.candidate_revision,
                                rationale: event.target.value,
                              },
                            },
                          });
                          setContractPreview(null);
                        }}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => void previewContract()}
                      >
                        Preview external update
                      </Button>
                      <Button
                        disabled={busy || contractPreview?.status !== "READY"}
                        onClick={() => void importContract()}
                      >
                        Accept imported revision
                      </Button>
                    </div>
                    {contractPreview && (
                      <div className="rounded-md border p-3 text-sm">
                        <Badge
                          variant={
                            contractPreview.status === "READY"
                              ? "default"
                              : "secondary"
                          }
                        >
                          {contractPreview.status}
                        </Badge>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {contractPreview.reason ??
                            "Review the input and output changes before acceptance."}
                        </p>
                        <p className="mt-2">
                          {contractPreview.changes.length} assumption field(s)
                          changed and {contractPreview.output_changes.length}{" "}
                          normalized output(s) changed.
                        </p>
                        {contractPreview.changes.length > 0 && (
                          <ul className="mt-2 max-h-40 space-y-1 overflow-auto font-mono text-xs">
                            {contractPreview.changes.map((change) => (
                              <li key={change.path}>
                                {change.path}: {change.previous ?? "missing"} →{" "}
                                {change.proposed ?? "missing"}
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-3">
                          <FinancialOutputComparison
                            output={contractPreview.current_outputs}
                            currency={model.model_currency}
                          />
                        </div>
                        {contractPreview.calculated_outputs && (
                          <div className="mt-3">
                            <p className="mb-2 text-xs font-medium">
                              Recalculated candidate outputs
                            </p>
                            <FinancialOutputComparison
                              output={contractPreview.calculated_outputs}
                              currency={model.model_currency}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </details>
          </CardContent>
        </Card>
      ))}

      {draft && (
        <Card>
          <CardHeader>
            <CardTitle>
              {reviewing
                ? "Review model revision"
                : draft.model
                  ? "Revise assumptions"
                  : draft.kind === "owner-cash-flow"
                    ? "Create owner-cash-flow model"
                    : "Create residual-income model"}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {draft.model?.model_name ??
                (draft.kind === "owner-cash-flow"
                  ? "Owner cash flow"
                  : "Residual income")}
              {draft.model &&
                ` · ${draft.model.valuation_listing.venue}:${draft.model.valuation_listing.ticker} · ${draft.currency} · Revision ${draft.model.current_revision.revision_number}`}
            </p>
          </CardHeader>
          <CardContent className="space-y-5">
            {modelAdvanced && (
              <p
                role="alert"
                className="rounded-md border border-warning/50 p-3 text-sm"
              >
                The accepted model has changed. Close this draft and reopen the
                current revision before editing.
              </p>
            )}
            {!reviewing && (
              <>
                <fieldset disabled={busy} className="min-w-0 space-y-4">
                  {!draft.model && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <InputField
                        numeric={false}
                        label="Model name"
                        value={draft.name}
                        onChange={(name) => changeDraft({ name }, false)}
                      />
                      <label className="block min-w-0 space-y-1.5 text-sm font-medium">
                        Valuation listing
                        <select
                          className="block min-h-10 w-full rounded-md border bg-background px-3 text-sm"
                          value={draft.listing}
                          onChange={(e) =>
                            changeDraft({ listing: e.target.value })
                          }
                        >
                          <option value="">Choose a listing</option>
                          {listings.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.venue}:{l.ticker} ·{" "}
                              {l.currency ?? "currency unavailable"}
                            </option>
                          ))}
                        </select>
                      </label>
                      <InputField
                        numeric={false}
                        label="Model currency (ISO)"
                        value={draft.currency}
                        onChange={(currency) =>
                          changeDraft({ currency: currency.toUpperCase() })
                        }
                      />
                    </div>
                  )}
                  <details
                    className="rounded-lg border px-3"
                    open={!draft.model || undefined}
                  >
                    <summary className="cursor-pointer py-3 text-sm font-medium">
                      Starting assumptions
                    </summary>
                    {draft.kind === "owner-cash-flow" ? (
                      <div className="grid gap-3 pb-3 sm:grid-cols-3">
                        {(
                          [
                            ["base_revenue", "Base revenue (billions)"],
                            ["net_cash", "Net cash (billions)"],
                            ["diluted_shares", "Diluted shares (billions)"],
                          ] as const
                        ).map(([field, label]) => (
                          <InputField
                            key={field}
                            label={label}
                            value={
                              (draft.input as OwnerCashFlowInput).base[field]
                            }
                            onChange={(v) => base(field, v)}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="grid gap-3 pb-3 sm:grid-cols-2">
                        <InputField
                          label="Current book value per share"
                          value={
                            (draft.input as ResidualIncomeInput).base
                              .current_book_value_per_share
                          }
                          onChange={(v) =>
                            base("current_book_value_per_share", v)
                          }
                        />
                        <RatioField
                          label="Payout ratio"
                          value={
                            (draft.input as ResidualIncomeInput).base
                              .payout_ratio
                          }
                          onChange={(v) => base("payout_ratio", v)}
                        />
                      </div>
                    )}
                  </details>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <DraftScenarioSwitch
                      value={shownScenario}
                      onChange={setShownScenario}
                    />
                    {ownerCase && (
                      <ForecastYear
                        value={yearNumber}
                        years={ownerCase.years
                          .map((y) => y.forecast_year)
                          .sort((a, b) => a - b)}
                        onChange={setYearNumber}
                      />
                    )}
                  </div>
                  {ownerCase && ownerYear && (
                    <div
                      key={shownScenario + "-" + yearNumber}
                      className="grid gap-3 sm:grid-cols-3"
                    >
                      <RatioField
                        label="Revenue growth"
                        value={ownerYear.revenue_growth}
                        onChange={(v) =>
                          scenario(
                            selectedScenario,
                            "revenue_growth",
                            v,
                            yearIndex,
                          )
                        }
                      />
                      <RatioField
                        label="Owner cash flow margin"
                        value={ownerYear.owner_cash_flow_margin}
                        onChange={(v) =>
                          scenario(
                            selectedScenario,
                            "owner_cash_flow_margin",
                            v,
                            yearIndex,
                          )
                        }
                      />
                      <div>
                        <InputField
                          label="Diluted shares (billions)"
                          value={ownerYear.diluted_shares ?? ""}
                          onChange={(v) =>
                            scenario(
                              selectedScenario,
                              "diluted_shares",
                              v,
                              yearIndex,
                            )
                          }
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          Blank uses the starting share count.
                        </p>
                      </div>
                    </div>
                  )}
                  {residualCase && (
                    <div
                      key={shownScenario}
                      className="grid gap-3 sm:grid-cols-3"
                    >
                      <RatioField
                        label="Starting return on equity"
                        value={residualCase.starting_roe}
                        onChange={(v) =>
                          scenario(selectedScenario, "starting_roe", v)
                        }
                      />
                      <RatioField
                        label="Mature return on equity"
                        value={residualCase.mature_roe}
                        onChange={(v) =>
                          scenario(selectedScenario, "mature_roe", v)
                        }
                      />
                      <RatioField
                        label="Cost of equity"
                        value={residualCase.cost_of_equity}
                        onChange={(v) =>
                          scenario(selectedScenario, "cost_of_equity", v)
                        }
                      />
                      <p className="text-xs text-muted-foreground sm:col-span-3">
                        Starting ROE holds for five years and reaches mature ROE
                        in Year 10.
                      </p>
                    </div>
                  )}
                  <details
                    key={shownScenario}
                    className="rounded-lg border px-3"
                    open={!draft.model || undefined}
                  >
                    <summary className="cursor-pointer py-3 text-sm font-medium">
                      Scenario assumptions
                    </summary>
                    <div className="grid gap-3 pb-3 sm:grid-cols-3">
                      {ownerCase && (
                        <RatioField
                          label="Required return"
                          value={ownerCase.required_return}
                          onChange={(v) =>
                            scenario(selectedScenario, "required_return", v)
                          }
                        />
                      )}
                      {activeCase && (
                        <>
                          <RatioField
                            label="Scenario probability"
                            value={activeCase.probability}
                            onChange={(v) =>
                              scenario(selectedScenario, "probability", v)
                            }
                          />
                          <RatioField
                            label="Terminal growth"
                            value={activeCase.terminal_growth}
                            onChange={(v) =>
                              scenario(selectedScenario, "terminal_growth", v)
                            }
                          />
                          <div className="sm:col-span-3">
                            <InputField
                              numeric={false}
                              label={`${shownScenario} scenario rationale`}
                              value={activeCase.rationale}
                              onChange={(v) =>
                                scenario(selectedScenario, "rationale", v)
                              }
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </details>
                </fieldset>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={draft.preview ? "outline" : "default"}
                    disabled={
                      busy ||
                      modelAdvanced ||
                      refreshFailed ||
                      !draft.listing ||
                      !draft.currency ||
                      !draft.name.trim()
                    }
                    onClick={() => void preview()}
                  >
                    {busy ? "Working…" : "Preview changes"}
                  </Button>
                  {draft.preview && (
                    <Button
                      disabled={
                        busy ||
                        modelAdvanced ||
                        refreshFailed ||
                        !draft.name.trim()
                      }
                      onClick={() => setReviewing(true)}
                    >
                      Review revision
                    </Button>
                  )}
                  <Button variant="ghost" disabled={busy} onClick={cancel}>
                    Cancel
                  </Button>
                </div>
              </>
            )}
            {reviewing && (
              <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
                <InputField
                  numeric={false}
                  label="Revision rationale"
                  value={draft.rationale}
                  onChange={(rationale) => changeDraft({ rationale }, false)}
                />
                <InputField
                  numeric={false}
                  label="Source URL or reference (optional)"
                  value={draft.source}
                  onChange={(source) => changeDraft({ source }, false)}
                />
              </fieldset>
            )}
            {draft.preview && (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold">
                  {draft.model
                    ? `Accepted revision ${draft.model.current_revision.revision_number} → draft`
                    : "Proposed model outputs"}
                </h3>
                {draft.model &&
                  draft.preview.outputs.price_observation_id !==
                    draft.model.current_revision.outputs
                      .price_observation_id && (
                    <p className="text-xs text-muted-foreground">
                      The preview uses a different price observation from the
                      accepted revision. Price-dependent changes also reflect
                      the quote.
                    </p>
                  )}
                <FinancialOutputComparison
                  previous={draft.model?.current_revision.outputs ?? null}
                  output={draft.preview.outputs}
                  currency={draft.currency}
                />
                {draft.preview.outputs.status === "PARTIAL" && (
                  <p className="text-xs text-muted-foreground">
                    {draft.preview.outputs.price_unavailable_reason ??
                      draft.preview.outputs.irr_unavailable_reason ??
                      "A price-dependent output is unavailable."}
                  </p>
                )}
                <details className="rounded-lg border px-3">
                  <summary className="cursor-pointer py-3 text-sm font-medium">
                    Base-case projections · 10 years
                  </summary>
                  <div className="pb-3">
                    <DraftProjection
                      kind={draft.kind}
                      preview={draft.preview}
                    />
                  </div>
                </details>
              </div>
            )}
            {reviewing && (
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={
                    busy ||
                    modelAdvanced ||
                    refreshFailed ||
                    !draft.rationale.trim() ||
                    !draft.name.trim()
                  }
                  onClick={() => void accept()}
                >
                  Accept model revision
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setReviewing(false)}
                >
                  Back to assumptions
                </Button>
                <Button variant="ghost" disabled={busy} onClick={cancel}>
                  Cancel
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  );
}
