import type { components } from "@portfolio/contracts";
import { record } from "./earnings-expectations";
export type SourcePreview = components["schemas"]["SourcePreview"];
type SourceReceipt = components["schemas"]["SourceReceipt"];
const number = (v: unknown) =>
  typeof v === "string" &&
  /^-?\d+(?:\.\d+)?$/.test(v) &&
  Number.isFinite(Number(v));
const id = (v: unknown) =>
  typeof v === "string" &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const impact = (v: unknown) =>
  record(v) &&
  [v.weighted_fv, v.bear_fv, v.base_fv, v.bull_fv].every(number) &&
  (v.expected_cash_flow_irr === null || number(v.expected_cash_flow_irr));
export function sourcePreview(v: unknown, model: string): v is SourcePreview {
  return (
    record(v) &&
    v.model_id === model &&
    id(v.base_revision_id) &&
    Number.isSafeInteger(v.revision_number) &&
    typeof v.preview_id === "string" &&
    /^[a-f0-9]{64}$/.test(v.preview_id) &&
    typeof v.replaces_imported_cagr === "boolean" &&
    record(v.drivers) &&
    Object.keys(v.drivers).length > 0 &&
    Object.entries(v.drivers).every(
      ([key, d]) =>
        record(d) &&
        /^(BEAR|BASE|BULL)\.[a-z_]+\.([1-9]|10)$/.test(key) &&
        typeof d.field === "string" &&
        typeof d.scenario === "string" &&
        Number.isInteger(d.year) &&
        key === [d.scenario, d.field, d.year].join(".") &&
        number(d.percent),
    ) &&
    impact(v.accepted) &&
    impact(v.proposed) &&
    (v.price === null || number(v.price)) &&
    (v.price_at === null ||
      (typeof v.price_at === "string" &&
        Number.isFinite(Date.parse(v.price_at)))) &&
    typeof v.price_status === "string"
  );
}
export function sourceReceipt(v: unknown, model: string): v is SourceReceipt {
  return (
    record(v) &&
    v.model_id === model &&
    id(v.revision_id) &&
    Number.isSafeInteger(v.revision_number)
  );
}
