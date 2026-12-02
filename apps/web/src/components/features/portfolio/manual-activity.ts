import type { ActivityDraft } from "@/lib/activity-capture-contracts";
import type { BrokerActivityDraft } from "./broker-activity-parser";

export function transactionFields(
  draft?: Partial<ActivityDraft>,
  baseCurrency?: string,
): BrokerActivityDraft {
  const today = new Date();
  const day = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  return {
    kind: draft?.kind ?? "BUY",
    accountLabel: draft?.account_label ?? "",
    sourceRecordId: draft?.broker_reference ?? "",
    activityDate: draft?.booking_date ?? day,
    tradeDate: draft?.trade_date ?? "",
    settlementDate: draft?.settlement_date ?? "",
    currency: draft?.currency ?? baseCurrency ?? "",
    amount: draft?.net_cash ?? draft?.amount ?? "",
    grossCash: draft?.gross_cash ?? "",
    fees: draft?.fees ?? "0",
    taxes: draft?.taxes ?? "0",
    quantity: draft?.quantity ?? "",
    netDirection: "",
    securityHint: "",
    multiple: false,
    unsupported: false,
    warnings: [],
  };
}

// A manual trade's suggested booked amount uses exact base-ten arithmetic.
// The user can switch to the broker's booked gross when its rounding differs.
export function tradeGross(
  units: string,
  price: string,
  currency: string,
): string {
  const parts = [units, price].map((value) =>
    /^(\d+)(?:[.,](\d{1,10}))?$/.exec(value.trim()),
  );
  const [a, b] = parts;
  if (!a || !b || !/^[A-Z]{3}$/.test(currency)) return "";
  const places =
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const scale = (a[2]?.length ?? 0) + (b[2]?.length ?? 0);
  const product = BigInt(a[1] + (a[2] ?? "")) * BigInt(b[1] + (b[2] ?? ""));
  const factor = BigInt(10) ** BigInt(Math.abs(scale - places));
  const minor =
    scale > places ? (product + factor / BigInt(2)) / factor : product * factor;
  const digits = minor.toString().padStart(places + 1, "0");
  return places
    ? digits.slice(0, -places) + "." + digits.slice(-places)
    : digits;
}
