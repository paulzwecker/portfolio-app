"use client";

import { Check, ChevronRight } from "lucide-react";
import {
  activityKinds,
  type ActivityReceipt,
} from "@/lib/activity-capture-contracts";
import { dateOnly, dateTime, quantity } from "@/lib/display";

export function CashEffect({
  value,
  currency,
}: {
  value: string;
  currency: string;
}) {
  const exact = quantity(value);
  const [whole, fraction = ""] = exact.replace(/^-/, "").split(".");
  const digits =
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().minimumFractionDigits ?? 2;
  const fractional = fraction.padEnd(digits, "0");
  const sign = /^0(?:\.0*)?$/.test(exact)
    ? ""
    : exact.startsWith("-")
      ? "−"
      : "+";
  const signed = sign + whole + (fractional ? "." + fractional : "");
  return (
    <span className="whitespace-nowrap font-semibold tabular-nums">
      {signed} {currency}
    </span>
  );
}

export function ReceiptRow({ receipt }: { receipt: ActivityReceipt }) {
  const { draft, listing, cash_effect, quantity_effect } = receipt;
  return (
    <details className="group border-b last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-ring">
        <Check
          aria-hidden="true"
          className="hidden size-4 shrink-0 text-primary sm:block"
        />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-sm">
            {activityKinds[draft.kind]}
            {listing ? " · " + listing.ticker : ""}
          </strong>
          <span className="block truncate text-xs text-muted-foreground">
            {dateOnly(draft.booking_date)} · {draft.account_label}
          </span>
        </span>
        <CashEffect value={cash_effect} currency={draft.currency} />
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground group-open:rotate-90"
          aria-hidden="true"
        />
      </summary>
      <dl className="grid gap-x-4 gap-y-2 bg-muted/40 px-4 py-3 text-sm sm:grid-cols-2">
        {[
          ["Saved", dateTime(receipt.approved_at)],
          ["Reference", draft.broker_reference],
          [
            "Listing",
            listing &&
              [listing.ticker, listing.venue, listing.currency].join(" · "),
          ],
          [
            "Dividend basis",
            draft.net_cash != null
              ? "Net credit only · breakdown unavailable"
              : null,
          ],
          ["Shares", quantity_effect && quantity(quantity_effect)],
          [
            "Gross amount",
            draft.gross_cash &&
              quantity(draft.gross_cash) + " " + draft.currency,
          ],
          ["Fees", draft.fees && quantity(draft.fees) + " " + draft.currency],
          [
            "Taxes",
            draft.taxes && quantity(draft.taxes) + " " + draft.currency,
          ],
          ["Trade date", draft.trade_date && dateOnly(draft.trade_date)],
          [
            "Settlement date",
            draft.settlement_date && dateOnly(draft.settlement_date),
          ],
        ].map(([label, value]) =>
          value ? (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
    </details>
  );
}
