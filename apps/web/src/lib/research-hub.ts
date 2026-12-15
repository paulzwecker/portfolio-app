import type { components } from "@portfolio/contracts";
import { isEarningsRow } from "./earnings-inbox";
type Schema = components["schemas"];
export type Queue = Schema["AssumptionQueue"];
export type History = Schema["ReviewHistory"];
export type Calendar = Schema["EarningsCalendar"];
const id = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
export const assumptionPath = new RegExp(
  "^portfolios/" + id + "/assumption-(reviews|history)$",
  "i",
);
export const calendarPath = new RegExp(
  "^(universe|portfolios/" + id + ")/earnings-calendar/\\d{4}-(0[1-9]|1[012])$",
  "i",
);
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const optional = (v: unknown) => v === null || str(v);
const decimal = (v: unknown) =>
  str(v) && v.trim() !== "" && Number.isFinite(Number(v));
const strings = (v: Record<string, unknown>, keys: string[]) =>
  keys.every((k) => str(v[k]));
const mapping = (v: unknown) => record(v) && Object.values(v).every(decimal);

export function isQueue(v: unknown): v is Queue {
  return (
    record(v) &&
    str(v.portfolio_id) &&
    Array.isArray(v.items) &&
    v.items.every(
      (i) =>
        record(i) &&
        isEarningsRow(i.report) &&
        str(i.report.assessment_id) &&
        str(i.report.company_id) &&
        str(i.driver) &&
        decimal(i.value) &&
        str(i.recorded_at) &&
        Number.isFinite(Date.parse(i.recorded_at)) &&
        (i.replacement === null || decimal(i.replacement)) &&
        mapping(i.draft) &&
        Number.isInteger(i.version) &&
        optional(i.updated_at),
    )
  );
}
export function isHistory(v: unknown): v is History {
  return (
    record(v) &&
    str(v.portfolio_id) &&
    Array.isArray(v.threads) &&
    v.threads.every(
      (t) =>
        record(t) &&
        strings(t, [
          "company_id",
          "company",
          "assessment_id",
          "driver",
          "source",
          "period",
          "listing_id",
          "model_id",
        ]) &&
        Array.isArray(t.steps) &&
        t.steps.length > 0 &&
        t.steps.every(
          (s) =>
            record(s) &&
            Number.isInteger(s.version) &&
            (s.mandate_version == null ||
              (typeof s.mandate_version === "number" &&
                Number.isSafeInteger(s.mandate_version) &&
                s.mandate_version > 0)) &&
            (s.strategy_reason == null || str(s.strategy_reason)) &&
            Number.isInteger(s.revision) &&
            strings(s, ["action", "recorded_at", "message"]) &&
            [
              s.quote,
              s.proposal_id,
              s.decision,
              s.decision_note,
              s.decided_at,
            ].every(optional) &&
            mapping(s.changes) &&
            mapping(s.previous) &&
            (s.note === null ||
              (record(s.note) &&
                strings(s.note, [
                  "reasoning",
                  "falsifier",
                  "counterargument",
                  "next_check",
                ]))),
        ),
    )
  );
}
export function isCalendar(v: unknown): v is Calendar {
  return (
    record(v) &&
    optional(v.portfolio_id) &&
    str(v.month) &&
    Array.isArray(v.events) &&
    v.events.every(
      (e) =>
        record(e) &&
        strings(e, ["company", "company_id", "title", "form"]) &&
        str(e.day) &&
        e.day.slice(0, 7) === v.month &&
        Number.isFinite(Date.parse(e.day)) &&
        [e.listing_id, e.ticker, e.period_end].every(optional) &&
        (e.captured_at == null || str(e.captured_at)) &&
        typeof e.expected === "boolean" &&
        (e.url === null || (str(e.url) && e.url.startsWith("https://"))) &&
        Array.isArray(e.assumptions) &&
        e.assumptions.every(
          (a) => record(a) && strings(a, ["field", "unit"]) && decimal(a.value),
        ) &&
        Array.isArray(e.actuals) &&
        (!e.expected || e.actuals.length === 0) &&
        e.actuals.every(
          (a) =>
            record(a) &&
            strings(a, ["unit", "metric", "period"]) &&
            decimal(a.value),
        ),
    )
  );
}
export function validHubRead(path: string, v: unknown) {
  const [, portfolio, , month] = path.split("/");
  if (calendarPath.test(path))
    return (
      isCalendar(v) &&
      v.month === path.split("/").at(-1) &&
      v.portfolio_id === (month ? portfolio.toLowerCase() : null)
    );
  return (
    assumptionPath.test(path) &&
    (path.endsWith("history")
      ? isHistory(v) && v.portfolio_id === portfolio.toLowerCase()
      : isQueue(v) && v.portfolio_id === portfolio.toLowerCase())
  );
}
export function driverLabel(key: string) {
  const labels: Record<string, string> = {
    revenue_growth: "Sales growth",
    ebit_margin: "EBIT margin",
    capex_to_revenue: "Capex / sales",
    owner_cash_flow_margin: "Owner cash flow margin",
    diluted_shares: "Diluted shares",
  };
  return (
    labels[key] ??
    key
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase())
  );
}
