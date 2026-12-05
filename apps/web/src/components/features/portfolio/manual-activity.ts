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

// The API accepts 18 whole and 10 fractional digits. Keep exact decimal
// operands throughout, including when a share quantity is derived by division.
function positiveDecimal(value: string) {
  const match = /^(\d*)(?:[.,](\d{1,10}))?$/.exec(value.trim());
  if (!match) return null;
  const whole = (match[1] || "0").replace(/^0+(?=\d)/, "");
  const fraction = match[2] ?? "";
  if (whole.length > 18 || !/[1-9]/.test(whole + fraction)) return null;
  return { units: BigInt(whole + fraction), scale: fraction.length };
}

function roundedDivision(
  numerator: bigint,
  denominator: bigint,
  places: number,
) {
  const scaled = numerator * BigInt(10) ** BigInt(places);
  const rounded =
    (scaled * BigInt(2) + denominator) / (denominator * BigInt(2));
  if (rounded === BigInt(0)) return "";
  const digits = rounded.toString().padStart(places + 1, "0");
  if (digits.length - places > 18) return "";
  return places
    ? digits.slice(0, -places) + "." + digits.slice(-places)
    : digits;
}

export function tradeGross(units: string, price: string, currency: string) {
  const shares = positiveDecimal(units),
    cost = positiveDecimal(price);
  if (!shares || !cost || !/^[A-Z]{3}$/.test(currency)) return "";
  const places =
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  return roundedDivision(
    shares.units * cost.units,
    BigInt(10) ** BigInt(shares.scale + cost.scale),
    places,
  );
}

export function tradeInputs(
  quantity: string,
  gross: string,
  price: string,
  currency: string,
) {
  const fields = { quantity, gross, price };
  const names = ["quantity", "gross", "price"] as const;
  const missing = names.filter((field) => fields[field].trim() === "");
  if (missing.length !== 1) return { ...fields, calculated: null };
  const field = missing[0];
  let calculatedValue: string;
  if (field === "gross")
    calculatedValue = tradeGross(quantity, price, currency);
  else {
    const total = positiveDecimal(gross);
    const divisor = positiveDecimal(field === "price" ? quantity : price);
    if (!total || !divisor) return { ...fields, calculated: null };
    calculatedValue = roundedDivision(
      total.units * BigInt(10) ** BigInt(divisor.scale),
      divisor.units * BigInt(10) ** BigInt(total.scale),
      10,
    ).replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
  }
  return calculatedValue
    ? { ...fields, [field]: calculatedValue, calculated: field }
    : { ...fields, calculated: null };
}
