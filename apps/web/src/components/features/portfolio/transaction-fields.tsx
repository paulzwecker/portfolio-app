import { isActivityDraft } from "@/lib/activity-capture-contracts";
import { dateOnly, quantity } from "@/lib/display";
import {
  isImportedDraft,
  isExportDraft,
  transactionKinds,
  type TransactionDraft,
} from "@/lib/transaction-history";
import type { LedgerListing } from "@/lib/ledger-listing-contracts";

export function draftFields(
  draft: TransactionDraft,
  listing: LedgerListing | null,
) {
  const cash = (value: string | null | undefined) =>
    value != null ? quantity(value) + " " + draft.currency : null;
  const shares = draft.quantity != null ? quantity(draft.quantity) : null;
  const listingLabel =
    listing && listing.listing_id === draft.listing_id
      ? [listing.ticker, listing.venue, listing.currency].join(" · ")
      : draft.listing_id;
  const fields: [string, string | null | undefined][] = [
    ["Type", transactionKinds[draft.kind]],
    ["Booking date", dateOnly(draft.booking_date)],
    ["Listing", listingLabel],
    ["Shares", shares],
    [
      isImportedDraft(draft)
        ? "Reporting currency"
        : "settlement_currency_confirmed" in draft &&
            draft.settlement_currency_confirmed
          ? "Broker-confirmed settlement currency"
          : "Cash currency",
      draft.kind === "SPLIT" ? null : draft.currency,
    ],
  ];
  if (isExportDraft(draft)) {
    fields.push(
      ["ISIN", draft.isin],
      ["Unit price", cash(draft.price)],
      ["Gross", cash(draft.gross_cash)],
      ["Fees", cash(draft.fees)],
      ["Taxes", cash(draft.taxes)],
      ["Export row", String(draft.export_row)],
    );
  } else if (isImportedDraft(draft)) {
    fields.push(
      draft.kind === "SPLIT"
        ? ["Split ratio", quantity(draft.amount)]
        : ["Net cash amount", cash(draft.amount)],
    );
  } else {
    fields.push(
      ["Amount", cash(draft.amount)],
      ["Gross", cash(draft.gross_cash)],
      ["Fees", cash(draft.fees)],
      ["Taxes", cash(draft.taxes)],
      ["Trade date", draft.trade_date && dateOnly(draft.trade_date)],
      [
        "Settlement date",
        draft.settlement_date && dateOnly(draft.settlement_date),
      ],
    );
    if (isActivityDraft(draft))
      fields.push(
        ["Account", draft.account_label],
        ["Broker reference", draft.broker_reference],
        ["Net dividend", cash(draft.net_cash)],
      );
    else
      fields.push(
        ["Source record", draft.evidence?.source_record_id],
        ["Destination record", draft.destination?.evidence.source_record_id],
      );
  }
  return fields.filter(
    (row): row is [string, string] => row[1] != null && row[1] !== "",
  );
}
export function TransactionFields({
  draft,
  listing,
}: {
  draft: TransactionDraft;
  listing: LedgerListing | null;
}) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
      {draftFields(draft, listing).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="break-words font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
