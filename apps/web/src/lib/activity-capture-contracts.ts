import { isLedgerListing, isRecord } from "@/lib/domain-contracts";
import type { LedgerListing } from "@/lib/ledger-listing-contracts";

export const activityKinds = {
  BUY: "Buy",
  SELL: "Sell",
  DIVIDEND: "Dividend",
  DEPOSIT: "Cash deposit",
  WITHDRAWAL: "Cash withdrawal",
  FEE: "Fee",
  TAX: "Tax",
} as const;
export type ActivityKind = keyof typeof activityKinds;

export type ActivityDraft = {
  source_sha256: string;
  account_label: string;
  broker_reference?: string | null;
  kind: ActivityKind;
  booking_date: string;
  trade_date?: string | null;
  settlement_date?: string | null;
  currency: string;
  amount?: string | null;
  listing_id?: string | null;
  quantity?: string | null;
  net_cash?: string | null;
  gross_cash?: string | null;
  fees?: string | null;
  taxes?: string | null;
};
type ReviewedActivity = {
  draft: ActivityDraft;
  review_sha256: string;
  listing: LedgerListing | null;
  cash_effect: string;
  quantity_effect: string | null;
};
export type ActivityPreview = ReviewedActivity & {
  existing_id: string | null;
  possible_duplicate_id: string | null;
};
export type ActivityReceipt = ReviewedActivity & {
  id: string;
  portfolio_id: string;
  approved_at: string;
};
export type ActivityHistory = { items: ActivityReceipt[]; has_more: boolean };
export type ActivityApproval = {
  draft: ActivityDraft;
  expected_review_sha256: string;
  acknowledged_duplicate_id?: string | null;
};

const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const hash = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const date = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const decimal = (v: unknown): v is string =>
  typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v);
const signed = (v: unknown): v is string =>
  typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v);
const nullableId = (v: unknown) => v === null || uuid(v);

const decimalKeys = [
  "amount",
  "quantity",
  "gross_cash",
  "fees",
  "taxes",
  "net_cash",
] as const;
const draftKeys = [
  "source_sha256",
  "account_label",
  "broker_reference",
  "kind",
  "booking_date",
  "trade_date",
  "settlement_date",
  "currency",
  "listing_id",
  ...decimalKeys,
] as const;
export function isActivityDraft(v: unknown): v is ActivityDraft {
  if (
    !isRecord(v) ||
    !Object.keys(v).every((key) =>
      (draftKeys as readonly string[]).includes(key),
    ) ||
    !hash(v.source_sha256) ||
    typeof v.account_label !== "string" ||
    !v.account_label.trim() ||
    !(v.broker_reference == null || typeof v.broker_reference === "string") ||
    typeof v.kind !== "string" ||
    !Object.hasOwn(activityKinds, v.kind) ||
    !date(v.booking_date) ||
    typeof v.currency !== "string" ||
    !/^[A-Z]{3}$/.test(v.currency)
  )
    return false;
  const trade = v.kind === "BUY" || v.kind === "SELL";
  const security = trade || v.kind === "DIVIDEND";
  const gross =
    v.net_cash == null &&
    decimal(v.gross_cash) &&
    decimal(v.fees) &&
    decimal(v.taxes);
  const net =
    v.kind === "DIVIDEND" &&
    decimal(v.net_cash) &&
    v.gross_cash == null &&
    v.fees == null &&
    v.taxes == null;
  return (
    (security
      ? uuid(v.listing_id) && (gross || net) && v.amount == null
      : v.listing_id == null &&
        v.net_cash == null &&
        v.gross_cash == null &&
        v.fees == null &&
        v.taxes == null &&
        decimal(v.amount)) &&
    (trade ? decimal(v.quantity) : v.quantity == null) &&
    [v.trade_date, v.settlement_date].every(
      (d) => d == null || (trade && date(d)),
    )
  );
}
export function isActivityApproval(v: unknown): v is ActivityApproval {
  return (
    isRecord(v) &&
    Object.keys(v).every((key) =>
      ["draft", "expected_review_sha256", "acknowledged_duplicate_id"].includes(
        key,
      ),
    ) &&
    isActivityDraft(v.draft) &&
    hash(v.expected_review_sha256) &&
    (v.acknowledged_duplicate_id == null || uuid(v.acknowledged_duplicate_id))
  );
}
export function exactDecimal(value: string) {
  const [whole, fraction = ""] = value.split(".");
  const zerosRemoved = fraction.replace(/0+$/, "");
  return (
    whole.replace(/^0+(?=\d)/, "") + (zerosRemoved ? "." + zerosRemoved : "")
  );
}
export function sameActivityDraft(a: ActivityDraft, b: ActivityDraft) {
  return draftKeys.every((key) => {
    const left = a[key] ?? null,
      right = b[key] ?? null;
    if (left === right) return true;
    return (
      (decimalKeys as readonly string[]).includes(key) &&
      decimal(left) &&
      decimal(right) &&
      exactDecimal(left) === exactDecimal(right)
    );
  });
}
function isReviewed(v: Record<string, unknown>) {
  if (
    !isActivityDraft(v.draft) ||
    !hash(v.review_sha256) ||
    !signed(v.cash_effect)
  )
    return false;
  const { listing_id, kind } = v.draft;
  return (
    (listing_id
      ? isLedgerListing(v.listing) && v.listing.listing_id === listing_id
      : v.listing === null) &&
    (kind === "BUY" || kind === "SELL"
      ? signed(v.quantity_effect)
      : v.quantity_effect === null)
  );
}
export function isActivityPreview(v: unknown): v is ActivityPreview {
  return (
    isRecord(v) &&
    isReviewed(v) &&
    nullableId(v.existing_id) &&
    nullableId(v.possible_duplicate_id)
  );
}
export function isActivityReceipt(v: unknown): v is ActivityReceipt {
  return (
    isRecord(v) &&
    isReviewed(v) &&
    uuid(v.id) &&
    uuid(v.portfolio_id) &&
    typeof v.approved_at === "string" &&
    Number.isFinite(Date.parse(v.approved_at))
  );
}
export function isActivityHistory(v: unknown): v is ActivityHistory {
  return (
    isRecord(v) &&
    typeof v.has_more === "boolean" &&
    Array.isArray(v.items) &&
    v.items.length <= 100 &&
    v.items.every(isActivityReceipt) &&
    new Set(v.items.map((row) => row.id)).size === v.items.length
  );
}
