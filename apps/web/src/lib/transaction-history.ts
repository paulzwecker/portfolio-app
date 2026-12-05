import {
  activityKinds,
  exactDecimal,
  isActivityDraft,
  sameActivityDraft,
  type ActivityDraft,
} from "@/lib/activity-capture-contracts";
import { isLedgerListing, isRecord } from "@/lib/domain-contracts";
import type { LedgerListing } from "@/lib/ledger-listing-contracts";

export const transactionKinds = {
  ...activityKinds,
  INTEREST: "Interest",
  SPLIT: "Stock split",
  CASH_TRANSFER: "Cash transfer",
  SECURITY_TRANSFER: "Security transfer",
};
export type ExportDraft = {
  export_row: number;
  kind: "BUY" | "SELL" | "DIVIDEND" | "DEPOSIT" | "WITHDRAWAL" | "INTEREST";
  booking_date: string;
  currency: string;
  isin: string | null;
  listing_id: string | null;
  gross_cash: string;
  fees: string;
  taxes: string;
  quantity: string | null;
  price: string | null;
};
const exportFields = [
  "export_row",
  "kind",
  "booking_date",
  "currency",
  "isin",
  "listing_id",
  "gross_cash",
  "fees",
  "taxes",
  "quantity",
  "price",
] as const satisfies readonly (keyof ExportDraft)[];
export type ImportedDraft = {
  kind: "BUY" | "SELL" | "DIVIDEND" | "SPLIT";
  booking_date: string;
  currency: string;
  listing_id: string;
  amount: string;
  quantity: string | null;
};
type LedgerDraft = {
  kind: Exclude<keyof typeof transactionKinds, "SPLIT" | "INTEREST">;
  booking_date: string;
  account_id: string;
  currency?: string;
  listing_id?: string;
  amount?: string;
  quantity?: string;
  gross_cash?: string;
  fees?: string;
  taxes?: string;
  trade_date?: string;
  settlement_date?: string;
  evidence?: { source_record_id: string };
  destination?: { account_id: string; evidence: { source_record_id: string } };
};
export type EditableDraft = ActivityDraft | ImportedDraft | ExportDraft;
export type TransactionDraft = EditableDraft | LedgerDraft | ExportDraft;
type Source = "CAPTURE" | "IMPORTED" | "LEDGER" | "PARQET_EXPORT";
type Version = {
  revision: number;
  recorded_at: string;
  reason: string;
  draft: TransactionDraft;
};
export type Transaction = {
  id: string;
  portfolio_id: string;
  source: Source;
  source_superseded?: boolean;
  revision: number;
  version_sha256: string;
  draft: TransactionDraft;
  listing: LedgerListing | null;
  cash_effect: string | null;
  quantity_effect: string | null;
  effective_at?: string | null;
};
export type TransactionAudit = {
  original: TransactionDraft;
  revisions: Version[];
};
export type TransactionDetail = Transaction &
  TransactionAudit & { capture_history?: TransactionAudit | null };

const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const digest = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const decimal = (v: unknown): v is string =>
  typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v);
const signed = (v: unknown): v is string =>
  typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v);
const day = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const currency = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Z]{3}$/.test(v);

export function isExportDraft(v: unknown): v is ExportDraft {
  if (
    !isRecord(v) ||
    !["BUY", "SELL", "DIVIDEND", "DEPOSIT", "WITHDRAWAL", "INTEREST"].includes(
      String(v.kind),
    )
  )
    return false;
  const trade = v.kind === "BUY" || v.kind === "SELL";
  return (
    Object.keys(v).length === exportFields.length &&
    exportFields.every((field) => Object.hasOwn(v, field)) &&
    Number.isSafeInteger(v.export_row) &&
    Number(v.export_row) > 0 &&
    day(v.booking_date) &&
    currency(v.currency) &&
    [v.gross_cash, v.fees, v.taxes].every(decimal) &&
    (trade || v.kind === "DIVIDEND"
      ? typeof v.isin === "string" &&
        /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(v.isin) &&
        (v.listing_id === null || uuid(v.listing_id))
      : v.isin === null && v.listing_id === null) &&
    (trade
      ? decimal(v.quantity) && Number(v.quantity) > 0 && decimal(v.price)
      : v.quantity === null && v.price === null)
  );
}

export function isImportedDraft(v: unknown): v is ImportedDraft {
  if (
    !isRecord(v) ||
    !["BUY", "SELL", "DIVIDEND", "SPLIT"].includes(String(v.kind)) ||
    !Object.keys(v).every((k) =>
      [
        "kind",
        "booking_date",
        "currency",
        "listing_id",
        "amount",
        "quantity",
      ].includes(k),
    )
  )
    return false;
  return (
    day(v.booking_date) &&
    currency(v.currency) &&
    uuid(v.listing_id) &&
    decimal(v.amount) &&
    (v.kind === "BUY" || v.kind === "SELL"
      ? decimal(v.quantity)
      : v.quantity === null)
  );
}
function isLedgerDraft(v: unknown): v is LedgerDraft {
  if (
    !isRecord(v) ||
    typeof v.kind !== "string" ||
    !Object.hasOwn(transactionKinds, v.kind) ||
    v.kind === "SPLIT" ||
    v.kind === "INTEREST" ||
    !day(v.booking_date) ||
    !uuid(v.account_id)
  )
    return false;
  const trade = v.kind === "BUY" || v.kind === "SELL";
  const security =
    trade || v.kind === "DIVIDEND" || v.kind === "SECURITY_TRANSFER";
  const transfer = v.kind === "SECURITY_TRANSFER" || v.kind === "CASH_TRANSFER";
  const evidence = (value: unknown) =>
    isRecord(value) &&
    typeof value.source_record_id === "string" &&
    digest(value.source_sha256);
  return (
    (v.kind === "SECURITY_TRANSFER"
      ? v.currency === undefined
      : currency(v.currency)) &&
    (security ? uuid(v.listing_id) : v.listing_id === undefined) &&
    (trade || v.kind === "SECURITY_TRANSFER"
      ? decimal(v.quantity)
      : v.quantity === undefined) &&
    (trade
      ? day(v.trade_date) && day(v.settlement_date)
      : v.trade_date === undefined && v.settlement_date === undefined) &&
    (trade || v.kind === "DIVIDEND"
      ? [v.gross_cash, v.fees, v.taxes].every(decimal)
      : v.kind === "SECURITY_TRANSFER" || decimal(v.amount)) &&
    evidence(v.evidence) &&
    (transfer
      ? isRecord(v.destination) &&
        uuid(v.destination.account_id) &&
        evidence(v.destination.evidence)
      : v.destination === undefined)
  );
}
function sourceDraft(
  source: unknown,
  draft: unknown,
): draft is TransactionDraft {
  if (source === "PARQET_EXPORT") return isExportDraft(draft);
  return source === "CAPTURE"
    ? isActivityDraft(draft)
    : source === "IMPORTED"
      ? isImportedDraft(draft)
      : source === "LEDGER" && isLedgerDraft(draft);
}
export function sameEditableDraft(a: EditableDraft, b: unknown) {
  if (isActivityDraft(a)) return isActivityDraft(b) && sameActivityDraft(a, b);
  if (isExportDraft(a)) {
    if (!isExportDraft(b)) return false;
    return exportFields.every((key) => {
      const first = a[key],
        second = b[key];
      return (
        first === second ||
        (["quantity", "price", "gross_cash", "fees", "taxes"].includes(key) &&
          decimal(first) &&
          decimal(second) &&
          exactDecimal(first) === exactDecimal(second))
      );
    });
  }
  return (
    isImportedDraft(b) &&
    a.kind === b.kind &&
    a.booking_date === b.booking_date &&
    a.listing_id === b.listing_id &&
    a.currency === b.currency &&
    exactDecimal(a.amount) === exactDecimal(b.amount) &&
    (a.quantity === b.quantity ||
      (a.quantity !== null &&
        b.quantity !== null &&
        exactDecimal(a.quantity) === exactDecimal(b.quantity)))
  );
}
function isTransaction(v: unknown): v is Transaction {
  if (
    !isRecord(v) ||
    !uuid(v.id) ||
    !uuid(v.portfolio_id) ||
    !sourceDraft(v.source, v.draft) ||
    !(
      v.source_superseded === undefined ||
      typeof v.source_superseded === "boolean"
    ) ||
    !digest(v.version_sha256) ||
    (v.source === "PARQET_EXPORT" && !signed(v.cash_effect)) ||
    !Number.isSafeInteger(v.revision) ||
    Number(v.revision) < 0
  )
    return false;
  return (
    (v.draft.listing_id
      ? isLedgerListing(v.listing) &&
        v.listing.listing_id === v.draft.listing_id
      : v.listing === null) &&
    (v.cash_effect === null || signed(v.cash_effect)) &&
    (v.quantity_effect === null || signed(v.quantity_effect)) &&
    (v.effective_at == null ||
      (typeof v.effective_at === "string" &&
        /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v.effective_at) &&
        Number.isFinite(Date.parse(v.effective_at))))
  );
}
export function isTransactionPage(
  v: unknown,
): v is { items: Transaction[]; has_more: boolean; history_sha256?: string } {
  return (
    isRecord(v) &&
    typeof v.has_more === "boolean" &&
    (v.history_sha256 === undefined || digest(v.history_sha256)) &&
    Array.isArray(v.items) &&
    v.items.length <= 100 &&
    v.items.every(isTransaction) &&
    new Set(v.items.map((t) => t.id)).size === v.items.length
  );
}
function isTransactionAudit(
  value: unknown,
  source: Source,
): value is TransactionAudit {
  return (
    isRecord(value) &&
    sourceDraft(source, value.original) &&
    Array.isArray(value.revisions) &&
    value.revisions.every(
      (r, i) =>
        isRecord(r) &&
        r.revision === i + 1 &&
        typeof r.reason === "string" &&
        typeof r.recorded_at === "string" &&
        Number.isFinite(Date.parse(r.recorded_at)) &&
        sourceDraft(source, r.draft),
    )
  );
}
export function isTransactionDetail(v: unknown): v is TransactionDetail {
  if (
    !isRecord(v) ||
    !isTransaction(v) ||
    !isTransactionAudit(v, v.source) ||
    v.revision !== v.revisions.length
  )
    return false;
  if (
    "capture_history" in v &&
    v.capture_history != null &&
    (v.source !== "LEDGER" || !isTransactionAudit(v.capture_history, "CAPTURE"))
  )
    return false;
  if (v.source === "PARQET_EXPORT") {
    const { original, draft } = v;
    return (
      isExportDraft(original) &&
      isExportDraft(draft) &&
      original.export_row === draft.export_row &&
      original.listing_id === draft.listing_id &&
      original.isin === draft.isin &&
      sameEditableDraft(draft, v.revisions.at(-1)?.draft ?? original)
    );
  }
  return v.source === "LEDGER"
    ? v.revision === 0
    : (isActivityDraft(v.draft) || isImportedDraft(v.draft)) &&
        sameEditableDraft(v.draft, v.revisions.at(-1)?.draft ?? v.original);
}
type CorrectionRequest = { expected_version_sha256: string; reason: string } & (
  | { draft: ActivityDraft | ExportDraft; expected_review_sha256: string }
  | { draft: ImportedDraft; expected_review_sha256?: never }
);
export function isCorrectionRequest(v: unknown): v is CorrectionRequest {
  return (
    isRecord(v) &&
    Object.keys(v).every((k) =>
      [
        "expected_version_sha256",
        "reason",
        "draft",
        "expected_review_sha256",
      ].includes(k),
    ) &&
    digest(v.expected_version_sha256) &&
    typeof v.reason === "string" &&
    !!v.reason.trim() &&
    v.reason.length <= 500 &&
    (isActivityDraft(v.draft) || isExportDraft(v.draft)
      ? digest(v.expected_review_sha256)
      : isImportedDraft(v.draft) && !("expected_review_sha256" in v))
  );
}
export function isCorrectionPreviewRequest(v: unknown): v is {
  expected_version_sha256: string;
  draft: ActivityDraft | ExportDraft;
} {
  return (
    isRecord(v) &&
    Object.keys(v).every((k) =>
      ["expected_version_sha256", "draft"].includes(k),
    ) &&
    digest(v.expected_version_sha256) &&
    (isActivityDraft(v.draft) || isExportDraft(v.draft))
  );
}

export type ExportCorrectionPreview = {
  draft: ExportDraft;
  review_sha256: string;
  listing: LedgerListing | null;
  cash_effect: string;
  quantity_effect: string | null;
  existing_id: null;
  possible_duplicate_id: null;
};
export function isExportCorrectionPreview(
  v: unknown,
): v is ExportCorrectionPreview {
  if (!isRecord(v) || !isExportDraft(v.draft)) return false;
  const draft = v.draft;
  return (
    digest(v.review_sha256) &&
    signed(v.cash_effect) &&
    (draft.kind === "BUY" || draft.kind === "SELL"
      ? signed(v.quantity_effect)
      : v.quantity_effect === null) &&
    (draft.listing_id
      ? isLedgerListing(v.listing) && v.listing.listing_id === draft.listing_id
      : v.listing === null) &&
    v.existing_id === null &&
    v.possible_duplicate_id === null
  );
}
