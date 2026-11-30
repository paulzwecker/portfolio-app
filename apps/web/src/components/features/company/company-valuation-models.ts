import { sameDecimal } from "@/lib/model-decimal";
import {
  isRecord,
  type CompanyAgentContext,
  type CompanyExpectedReturnHistory,
  type CompanyModelOutputsCurrent,
  type ExtendedFinancialModel,
  type FinancialModel,
  type ReturnMethodology,
} from "@/lib/domain-contracts";

export type ModelMethod =
  | "UFCF_DCF_10Y_FADE"
  | "OWNER_CASH_FLOW_10Y"
  | "RESIDUAL_INCOME_10Y_FADE"
  | "SOURCE_SCENARIO_V1";
type SourceInputs = NonNullable<
  CompanyAgentContext["native_models"][number]["source_scenario"]
>;

type OutputView = {
  status: string | null;
  modelCurrency: string | null;
  bearFv: string | null;
  baseFv: string | null;
  bullFv: string | null;
  bearProbability: string | null;
  baseProbability: string | null;
  bullProbability: string | null;
  weightedFv: string | null;
  weightedUpside: string | null;
  expectedIrr: string | null;
  hurdle: string | null;
  expectedExcess: string | null;
  forwardCagr: string | null;
  currentPrice: string | null;
  priceStatus: string | null;
  priceEffectiveAt: string | null;
  priceObservationId: string | null;
  priceReason: string | null;
  irrReason: string | null;
  methodology: ReturnMethodology | null;
};

type Driver = {
  label: string;
  value: string | null;
  kind?: "ratio" | "amount";
};

export type ModelDescriptor = {
  key: string;
  native: boolean;
  method: ModelMethod | null;
  name: string;
  modelId: string | null;
  revisionId: string | null;
  listingId: string | null;
  ticker: string | null;
  venue: string | null;
  listingCurrency: string | null;
  currency: string | null;
  revisionNumber: number | null;
  effectiveAt: string | null;
  recordedAt: string | null;
  calculatedAsOf: string | null;
  calculationKnownAt: string | null;
  quoteObservedAt: string | null;
  actor: string | null;
  source: string | null;
  rationale: string | null;
  output: OutputView | null;
  currentOutput: OutputView | null;
  sourceInputs: SourceInputs | null;
  acceptedReference?: { value: string; marketAt: string };
  revisionHistory: ModelRevisionSummary[];
  driverSets: Record<ScenarioName, Driver[]>;
};

type ModelRevisionSummary = {
  id: string;
  revisionNumber: number | null;
  methodologyVersion: string | null;
  effectiveAt: string | null;
  recordedAt: string | null;
  source: string | null;
  rationale: string | null;
  weightedFairValue: string | null;
  expectedReturn: string | null;
};

export const methodLabels: Record<ModelMethod, string> = {
  UFCF_DCF_10Y_FADE: "UFCF DCF",
  OWNER_CASH_FLOW_10Y: "Owner cash flow",
  RESIDUAL_INCOME_10Y_FADE: "Residual income",
  SOURCE_SCENARIO_V1: "Source scenarios",
};

export const methodDescriptions: Record<ModelMethod, string> = {
  UFCF_DCF_10Y_FADE: "Enterprise UFCF with a ten-year fade",
  OWNER_CASH_FLOW_10Y: "Shareholder owner-cash-flow model",
  RESIDUAL_INCOME_10Y_FADE: "Equity residual-income model",
  SOURCE_SCENARIO_V1: "Accepted source-model assumptions",
};

export const methodOrder: ModelMethod[] = [
  "UFCF_DCF_10Y_FADE",
  "OWNER_CASH_FLOW_10Y",
  "RESIDUAL_INCOME_10Y_FADE",
  "SOURCE_SCENARIO_V1",
];

export const scenarioNames = ["BEAR", "BASE", "BULL"] as const;
export type ScenarioName = (typeof scenarioNames)[number];

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

function readArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => isRecord(item))
    : [];
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function revisionSummaries(value: unknown): ModelRevisionSummary[] {
  return readArray(value).flatMap((item) => {
    const outputs = readRecord(item.outputs);
    const revisionId = readString(item.id);
    if (!revisionId) return [];
    return [
      {
        id: revisionId,
        revisionNumber: readNumber(item.revision_number),
        methodologyVersion: readString(item.methodology_version),
        effectiveAt: readString(item.effective_at),
        recordedAt: readString(item.recorded_at),
        source: readString(item.source),
        rationale: readString(item.rationale),
        weightedFairValue: readString(outputs?.weighted_fv),
        expectedReturn: readString(outputs?.expected_cash_flow_irr),
      },
    ];
  });
}

function outputView(value: unknown): OutputView | null {
  const item = readRecord(value);
  if (!item) return null;
  const method = readRecord(item.return_methodology);
  return {
    status: readString(item.status),
    modelCurrency: readString(item.model_currency),
    bearFv: readString(item.bear_fv),
    baseFv: readString(item.base_fv),
    bullFv: readString(item.bull_fv),
    bearProbability: readString(item.bear_probability),
    baseProbability: readString(item.base_probability),
    bullProbability: readString(item.bull_probability),
    weightedFv: readString(item.weighted_fv),
    weightedUpside: readString(item.weighted_upside),
    expectedIrr: readString(item.expected_cash_flow_irr),
    hurdle: readString(item.hurdle),
    expectedExcess: readString(item.expected_excess),
    forwardCagr: readString(item.forward_fundamental_cagr),
    currentPrice: readString(item.current_price),
    priceStatus: readString(item.price_status),
    priceEffectiveAt: readString(item.price_effective_at),
    priceObservationId: readString(item.price_observation_id),
    priceReason: readString(item.price_unavailable_reason),
    irrReason: readString(item.irr_unavailable_reason),
    methodology: method as ReturnMethodology | null,
  };
}

export function methodFor(value: unknown): ModelMethod | null {
  if (value === "UFCF_DCF_10Y_FADE") return value;
  if (value === "OWNER_CASH_FLOW_10Y") return value;
  if (value === "RESIDUAL_INCOME_10Y_FADE" || value === "SOURCE_SCENARIO_V1")
    return value;
  return null;
}

function driverValue(
  label: string,
  value: unknown,
  kind: Driver["kind"] = "amount",
): Driver {
  return { label, value: readString(value), kind };
}

function driversFor(
  method: ModelMethod,
  revision: unknown,
  scenarioName: ScenarioName = "BASE",
): Driver[] {
  const revisionRecord = readRecord(revision);
  if (!revisionRecord || method === "SOURCE_SCENARIO_V1") return [];
  const base = readRecord(revisionRecord.base);
  const scenario = readArray(revisionRecord.scenarios).find(
    (item) => item.scenario === scenarioName,
  );
  const years = readArray(scenario?.years);
  const firstYear = years[0];
  if (method === "UFCF_DCF_10Y_FADE") {
    return [
      driverValue("Base revenue · bn", base?.base_revenue),
      driverValue("Base EBIT margin", base?.base_ebit_margin, "ratio"),
      driverValue("Net cash / (debt) · bn", base?.net_cash_debt),
      driverValue("Diluted shares · bn", base?.diluted_shares),
      driverValue(
        `${scenarioName} terminal growth`,
        scenario?.terminal_growth,
        "ratio",
      ),
      driverValue(
        `${scenarioName} Year 1 growth`,
        firstYear?.revenue_growth,
        "ratio",
      ),
      driverValue(
        `${scenarioName} discount rate`,
        firstYear?.discount_rate,
        "ratio",
      ),
    ];
  }
  if (method === "OWNER_CASH_FLOW_10Y") {
    return [
      driverValue("Base revenue · bn", base?.base_revenue),
      driverValue("Net cash · bn", base?.net_cash),
      driverValue("Diluted shares · bn", base?.diluted_shares),
      driverValue(
        `${scenarioName} required return`,
        scenario?.required_return,
        "ratio",
      ),
      driverValue(
        `${scenarioName} terminal growth`,
        scenario?.terminal_growth,
        "ratio",
      ),
      driverValue(
        `${scenarioName} Year 1 revenue growth`,
        firstYear?.revenue_growth,
        "ratio",
      ),
      driverValue(
        `${scenarioName} Year 1 owner CF margin`,
        firstYear?.owner_cash_flow_margin,
        "ratio",
      ),
    ];
  }
  return [
    driverValue("Book value / share", base?.current_book_value_per_share),
    driverValue("Payout ratio", base?.payout_ratio, "ratio"),
    driverValue(
      `${scenarioName} starting ROE`,
      scenario?.starting_roe,
      "ratio",
    ),
    driverValue(
      `${scenarioName} cost of equity`,
      scenario?.cost_of_equity,
      "ratio",
    ),
    driverValue(
      `${scenarioName} terminal growth`,
      scenario?.terminal_growth,
      "ratio",
    ),
    driverValue(`${scenarioName} mature ROE`, scenario?.mature_roe, "ratio"),
  ];
}

function nativeDescriptor(
  model: FinancialModel | ExtendedFinancialModel | Record<string, unknown>,
  calculation: Record<string, unknown> | undefined,
  sourceInputs: SourceInputs | null = null,
): ModelDescriptor {
  const modelRecord = model as unknown as Record<string, unknown>;
  const revision = readRecord(modelRecord.current_revision);
  const listing = readRecord(modelRecord.valuation_listing);
  const method = methodFor(modelRecord.model_type);
  const quote = readRecord(calculation?.market_price);
  const current =
    revision &&
    listing &&
    calculation?.revision_id === revision.id &&
    calculation?.model_id === modelRecord.id &&
    quote?.listing_id === listing.id &&
    calculation?.model_type === method &&
    readRecord(calculation?.outputs)?.model_currency ===
      modelRecord.model_currency
      ? calculation
      : undefined;
  const currentOutput = outputView(current?.outputs);
  const acceptedOutput = outputView(revision?.outputs);

  return {
    key: `native:${modelRecord.id as string}`,
    native: true,
    method,
    modelId: readString(modelRecord.id),
    revisionId: readString(revision?.id),
    listingId: readString(listing?.id),
    name: readString(modelRecord.model_name) ?? "Accepted model",
    ticker: readString(listing?.ticker),
    venue: readString(listing?.venue),
    listingCurrency: readString(listing?.currency),
    currency: readString(modelRecord.model_currency),
    revisionNumber: readNumber(revision?.revision_number),
    effectiveAt: readString(revision?.effective_at),
    recordedAt: readString(revision?.recorded_at),
    calculatedAsOf: readString(current?.calculated_as_of),
    calculationKnownAt: readString(current?.known_at),
    quoteObservedAt: readString(readRecord(current?.market_price)?.observed_at),
    actor: readString(revision?.actor),
    source: readString(revision?.source),
    rationale: readString(revision?.rationale),
    output: acceptedOutput,
    currentOutput,
    sourceInputs,
    revisionHistory: revisionSummaries(modelRecord.history),
    driverSets: method
      ? {
          BEAR: driversFor(method, revision, "BEAR"),
          BASE: driversFor(method, revision, "BASE"),
          BULL: driversFor(method, revision, "BULL"),
        }
      : { BEAR: [], BASE: [], BULL: [] },
  };
}

function importedDescriptor(snapshot: unknown): ModelDescriptor | null {
  const item = readRecord(snapshot);
  if (!item) return null;
  const modelKey = readString(item.model_key);
  if (!modelKey) return null;
  return {
    key: `imported:${readString(item.id) ?? modelKey}`,
    native: false,
    method: null,
    modelId: null,
    revisionId: null,
    listingId: null,
    name: `Imported output · ${modelKey}`,
    ticker: null,
    venue: null,
    listingCurrency: null,
    currency: readString(item.model_currency),
    revisionNumber: null,
    effectiveAt: readString(item.effective_at),
    recordedAt: readString(item.recorded_at),
    calculatedAsOf: null,
    calculationKnownAt: null,
    quoteObservedAt: null,
    actor: readString(item.actor),
    source: readString(item.source),
    rationale: readString(item.rationale),
    output: outputView(item),
    currentOutput: null,
    sourceInputs: null,
    revisionHistory: [],
    driverSets: { BEAR: [], BASE: [], BULL: [] },
  };
}

export function methodDisplay(method: ModelMethod | null) {
  return method ? methodLabels[method] : "Imported output snapshot";
}

export function scenarioOutput(
  output: OutputView,
  scenario: ScenarioName,
): { value: string | null; probability: string | null } {
  if (scenario === "BEAR")
    return { value: output.bearFv, probability: output.bearProbability };
  if (scenario === "BULL")
    return { value: output.bullFv, probability: output.bullProbability };
  return { value: output.baseFv, probability: output.baseProbability };
}

export function sourceDrivers(
  inputs: SourceInputs | null,
  scenario: ScenarioName,
): Driver[] {
  if (!inputs || inputs.profile === "P-MORN") return [];
  const index = scenarioNames.indexOf(scenario);
  const address = (a: string, b: string, c: string) =>
    inputs.cells[[a, b, c][index]];
  const operating = inputs.profile === "P-AMD" || inputs.profile === "P-SPGI";
  const growth = operating
    ? address("E16", "J16", "O16")
    : inputs.profile === "W-TSM"
      ? address("B32", "B33", "B34")
      : address("B332", "B362", "B392");
  const margin = operating
    ? address("E17", "J17", "O17")
    : inputs.profile === "W-TSM"
      ? address("B35", "B36", "B37")
      : address("B334", "B364", "B394");
  const segment = inputs.profile === "P-SPGI" ? "RemainCo · " : "";
  const assumptions = [
    driverValue(segment + "Year 1 revenue growth", growth, "ratio"),
    driverValue(segment + "Year 1 EBIT margin", margin, "ratio"),
  ];
  if (inputs.profile === "P-SPGI") {
    const column = ["B", "C", "D"][index];
    assumptions.push(
      driverValue(
        "Capital IQ Pro · Year 1 revenue growth",
        inputs.component_cells[column + "30"],
        "ratio",
      ),
      driverValue(
        "Capital IQ Pro · Year 1 EBIT margin",
        inputs.component_cells[column + "35"],
        "ratio",
      ),
    );
  }
  if (inputs.profile === "P-MELI") {
    assumptions.push(
      driverValue(
        "Year 1 loan growth",
        address("B344", "B374", "B404"),
        "ratio",
      ),
      driverValue(
        "Year 1 capital per unit of new loans",
        address("B346", "B376", "B406"),
        "ratio",
      ),
    );
  }
  return assumptions.filter((driver) => driver.value != null);
}

// The scenarios and marker must come from the same immutable acceptance.
function acceptedScenarioReference(
  model: ModelDescriptor,
  history: CompanyExpectedReturnHistory["history"],
) {
  const output = model.output;
  if (
    !model.native ||
    !model.listingId ||
    !model.currency ||
    !output?.currentPrice ||
    !output.priceEffectiveAt ||
    !output.priceObservationId ||
    output.modelCurrency !== model.currency ||
    model.listingCurrency !== model.currency
  )
    return undefined;
  const record = history.find(
    (point) =>
      point.source_kind === "NATIVE_MODEL_REVISION" &&
      point.is_current_at_cutoff &&
      point.model_id === model.modelId &&
      point.revision_id === model.revisionId &&
      point.valuation_listing_id === model.listingId,
  );
  const quote = record?.market_price;
  if (
    !record ||
    record.share_price_basis_status !== "CAPTURED" ||
    record.currency_status !== "DOCUMENTED" ||
    record.model_currency !== model.currency ||
    !quote ||
    (quote.status !== "AVAILABLE" && quote.status !== "STALE") ||
    quote.listing_id !== model.listingId ||
    quote.quote_currency !== model.currency ||
    quote.listing_currency !== model.currency ||
    quote.model_currency !== model.currency ||
    quote.observation_id !== output.priceObservationId ||
    !quote.effective_at ||
    !quote.recorded_at ||
    !quote.observed_at ||
    !model.recordedAt ||
    Date.parse(quote.effective_at) !== Date.parse(output.priceEffectiveAt) ||
    [quote.effective_at, quote.recorded_at, quote.observed_at].some(
      (date) => !(Date.parse(date) <= Date.parse(model.recordedAt!)),
    ) ||
    !sameDecimal(output.currentPrice, quote.model_reference_price) ||
    !sameDecimal(quote.quote, quote.model_reference_price) ||
    !(Number(output.currentPrice) > 0)
  )
    return undefined;
  return { value: output.currentPrice, marketAt: output.priceEffectiveAt };
}

export function modelDescriptors(
  dcfModels: FinancialModel[] | undefined,
  archetypeModels: ExtendedFinancialModel[] | undefined,
  currentCalculations: Record<string, unknown>[],
  imported: CompanyModelOutputsCurrent | undefined,
  context: CompanyAgentContext | undefined,
  history: CompanyExpectedReturnHistory["history"] = [],
): ModelDescriptor[] {
  const calculations = new Map(
    currentCalculations
      .map((item) => [readString(item.model_id), item] as const)
      .filter(
        (item): item is readonly [string, Record<string, unknown>] =>
          item[0] !== null,
      ),
  );
  const fullModels = [...(dcfModels ?? []), ...(archetypeModels ?? [])];
  const detailedIds = new Set(fullModels.map((model) => model.id));
  const native = [
    ...(context?.native_models ?? [])
      .filter(
        (m) =>
          methodFor(m.model_type) !== null &&
          !detailedIds.has(m.model_id) &&
          m.accepted_revision?.model_id === m.model_id &&
          context?.listings?.some(
            (listing) => listing.id === m.valuation_listing_id,
          ),
      )
      .map((m) =>
        nativeDescriptor(
          {
            id: m.model_id,
            model_name: m.model_name,
            model_type: m.model_type,
            model_currency: m.model_currency,
            valuation_listing: context?.listings.find(
              (l) => l.id === m.valuation_listing_id,
            ),
            current_revision: m.accepted_revision,
            history: [
              m.accepted_revision,
              ...history
                .filter(
                  (point) =>
                    point.source_kind === "NATIVE_MODEL_REVISION" &&
                    point.model_id === m.model_id &&
                    point.valuation_listing_id === m.valuation_listing_id &&
                    point.revision_id &&
                    point.revision_id !== m.accepted_revision.id,
                )
                .map((point) => ({
                  id: point.revision_id,
                  revision_number: point.revision_number,
                  methodology_version: point.methodology_version,
                  effective_at: point.effective_at,
                  recorded_at: point.recorded_at,
                  source: point.source,
                  rationale: point.rationale,
                  outputs: {
                    weighted_fv: point.weighted_fv,
                    expected_cash_flow_irr: point.expected_cash_flow_irr,
                  },
                })),
            ],
          },
          calculations.get(m.model_id),
          m.source_scenario &&
            ["P-AMD", "P-MELI", "P-SPGI", "P-MORN", "W-TSM"].includes(
              m.source_scenario.profile,
            ) &&
            isRecord(m.source_scenario.cells) &&
            isRecord(m.source_scenario.component_cells)
            ? m.source_scenario
            : null,
        ),
      ),

    ...fullModels.map((model) =>
      nativeDescriptor(model, calculations.get(model.id)),
    ),
  ];
  if (native.length > 0)
    return native.map((model) => ({
      ...model,
      acceptedReference: acceptedScenarioReference(model, history),
    }));
  return (imported?.models ?? [])
    .map((model) => importedDescriptor(model.snapshot))
    .filter((model): model is ModelDescriptor => model !== null);
}
