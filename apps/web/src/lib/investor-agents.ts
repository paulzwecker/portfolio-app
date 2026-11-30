import type { components } from "@portfolio/contracts";
import {
  isExpectedReturnMarketPrice,
  isModelInputEvidenceList,
} from "./domain-contracts";
import { record, sourceUrl } from "./earnings-expectations";

type Schema = components["schemas"];
export type MarketAnalysis = Schema["MarketExpectationsResult"];
export type ExposureAnalysis = Schema["SharedExposuresResult"];
export type Analyst = "MARKET_EXPECTATIONS" | "SHARED_EXPOSURES";
export type RunSummary = {
  id: string;
  trigger: "MANUAL" | "INPUT_CHANGE";
  completed_at: string;
  input_fingerprint: string;
};
export type AnalysisRun<R> = RunSummary & { result: R };
export type AnalysisHistory<R> = {
  agent: Analyst;
  disposition: "CREATED" | "UNCHANGED" | null;
  subject_id: string;
  latest: AnalysisRun<R> | null;
  previous: AnalysisRun<R> | null;
  history: RunSummary[];
};

const uuidPattern = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const uuid = new RegExp("^" + uuidPattern + "$", "i");
export const investorAgentPath = new RegExp(
  "^(financial-models/" +
    uuidPattern +
    "/agents/market-expectations|portfolios/" +
    uuidPattern +
    "/agents/shared-exposures)$",
  "i",
);
const string = (v: unknown): v is string => typeof v === "string";
const id = (v: unknown): v is string => string(v) && uuid.test(v);
const decimal = (v: unknown): v is string =>
  string(v) &&
  /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v) &&
  Number.isFinite(Number(v));
const integer = (v: unknown): boolean =>
  Number.isSafeInteger(v) && Number(v) >= 0;
const time = (v: unknown): v is string =>
  string(v) && Number.isFinite(Date.parse(v));
const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(string);
const oneOf = (v: unknown, values: readonly string[]): boolean =>
  string(v) && values.includes(v);

function marketResult(v: unknown, subject: string) {
  return (
    record(v) &&
    v.model_id === subject &&
    id(v.company_id) &&
    (v.revision_id === null || id(v.revision_id)) &&
    id(v.listing_id) &&
    string(v.model_name) &&
    string(v.model_type) &&
    string(v.currency) &&
    (v.methodology === null || string(v.methodology)) &&
    (v.return_basis === null ||
      oneOf(v.return_basis, ["ENTERPRISE", "SHAREHOLDER"])) &&
    (v.required_return === null || decimal(v.required_return)) &&
    (v.accepted_return === null || decimal(v.accepted_return)) &&
    (v.market_price === null ||
      (isExpectedReturnMarketPrice(v.market_price) &&
        (v.market_price.listing_id === null ||
          v.market_price.listing_id === v.listing_id))) &&
    oneOf(v.status, ["AVAILABLE", "PARTIAL", "UNAVAILABLE"]) &&
    (v.reason === null || string(v.reason)) &&
    Array.isArray(v.drivers) &&
    v.drivers.every(
      (row) =>
        record(row) &&
        oneOf(row.field, [
          "revenue_growth",
          "ebit_margin",
          "owner_cash_flow_margin",
        ]) &&
        string(row.label) &&
        integer(row.years) &&
        decimal(row.accepted) &&
        decimal(row.lower) &&
        decimal(row.upper) &&
        (row.status === "SOLVED"
          ? decimal(row.required)
          : oneOf(row.status, ["NO_SOLUTION", "UNAVAILABLE"]) &&
            row.required === null) &&
        (row.reason === null || string(row.reason)),
    ) &&
    isModelInputEvidenceList(v.evidence) &&
    v.evidence.every(
      (row: unknown) =>
        record(row) &&
        id(row.revision_id) &&
        time(row.period_end) &&
        time(row.as_of) &&
        sourceUrl(row.source_url) &&
        time(row.retrieved_at) &&
        string(row.comparison) &&
        (row.difference_from_required === null ||
          (row.revision_id === v.revision_id &&
            decimal(row.difference_from_required))),
    )
  );
}
function exposureCitation(v: unknown) {
  return (
    record(v) &&
    oneOf(v.kind, ["ACCEPTED_CONDITION", "ISSUER_DISCLOSURE"]) &&
    string(v.title) &&
    string(v.excerpt) &&
    string(v.locator) &&
    sourceUrl(v.url) &&
    (v.published_on === null || time(v.published_on)) &&
    (v.model_id === null || id(v.model_id)) &&
    (v.model_revision_id === null || id(v.model_revision_id)) &&
    (v.claim_key === null || string(v.claim_key)) &&
    oneOf(v.relationship, ["SUPPORTS", "CONTRADICTS", "CONTEXT"])
  );
}
function exposureResult(v: unknown, subject: string) {
  return (
    record(v) &&
    v.portfolio_id === subject &&
    (v.snapshot_id === null || id(v.snapshot_id)) &&
    (v.holdings_as_of === null || time(v.holdings_as_of)) &&
    (v.valuation_as_of === null || time(v.valuation_as_of)) &&
    string(v.holdings_freshness) &&
    oneOf(v.status, ["READY", "PARTIAL", "UNAVAILABLE"]) &&
    integer(v.holding_count) &&
    integer(v.reviewed_count) &&
    integer(v.standalone_count) &&
    strings(v.limitations) &&
    Array.isArray(v.themes) &&
    v.themes.every(
      (t) =>
        record(t) &&
        string(t.key) &&
        string(t.label) &&
        integer(t.company_count) &&
        (t.portfolio_weight === null || decimal(t.portfolio_weight)) &&
        Array.isArray(t.holdings) &&
        t.holdings.every(
          (h) =>
            record(h) &&
            id(h.company_id) &&
            string(h.name) &&
            strings(h.tickers) &&
            oneOf(h.basis, ["REVIEWED_CONDITION", "ISSUER_STATEMENT"]) &&
            (h.weight === null || decimal(h.weight)) &&
            Array.isArray(h.evidence) &&
            h.evidence.every(exposureCitation),
        ),
    ) &&
    Array.isArray(v.coverage) &&
    v.coverage.every(
      (c) =>
        record(c) &&
        id(c.company_id) &&
        string(c.name) &&
        oneOf(c.status, ["MATCHED", "SEARCHED", "NO_EVIDENCE"]) &&
        string(c.reason) &&
        (c.review_leads === undefined ||
          (Array.isArray(c.review_leads) &&
            c.review_leads.every(exposureCitation))),
    )
  );
}
function summary(v: unknown): v is RunSummary {
  return (
    record(v) &&
    id(v.id) &&
    oneOf(v.trigger, ["MANUAL", "INPUT_CHANGE"]) &&
    time(v.completed_at) &&
    string(v.input_fingerprint) &&
    /^[a-f\d]{64}$/.test(v.input_fingerprint)
  );
}
function report(
  v: unknown,
  kind: Analyst,
  check: (r: unknown, id: string) => boolean,
) {
  if (
    !record(v) ||
    v.agent !== kind ||
    !id(v.subject_id) ||
    !(v.disposition === null || oneOf(v.disposition, ["CREATED", "UNCHANGED"]))
  )
    return false;
  const subject = v.subject_id;
  const fullRun = (run: unknown) =>
    run === null || (record(run) && check(run.result, subject) && summary(run));
  return (
    fullRun(v.latest) &&
    fullRun(v.previous) &&
    Array.isArray(v.history) &&
    v.history.every(summary)
  );
}
export function isMarketHistory(
  v: unknown,
): v is AnalysisHistory<MarketAnalysis> {
  return report(v, "MARKET_EXPECTATIONS", marketResult);
}
export function isExposureHistory(
  v: unknown,
): v is AnalysisHistory<ExposureAnalysis> {
  return report(v, "SHARED_EXPOSURES", exposureResult);
}
export function isScopedAgentHistory(path: string, value: unknown): boolean {
  const valid = path.startsWith("financial-models/")
    ? isMarketHistory(value)
    : isExposureHistory(value);
  return (
    valid &&
    record(value) &&
    value.subject_id === path.split("/")[1].toLowerCase()
  );
}
