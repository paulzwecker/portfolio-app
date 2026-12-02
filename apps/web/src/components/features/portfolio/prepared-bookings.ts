import {
  activityKinds,
  type ActivityKind,
} from "@/lib/activity-capture-contracts";
import { isRecord } from "@/lib/domain-contracts";
import { hashOpeningStatement } from "./ledger-opening-draft";
import { transactionFields } from "./manual-activity";

type BookingField =
  | "amount"
  | "net_cash"
  | "gross_cash"
  | "unit_price"
  | "quantity"
  | "fees"
  | "taxes"
  | "currency"
  | "booking_date"
  | "trade_date"
  | "settlement_date"
  | "account_label"
  | "broker_reference"
  | "source_note"
  | "listing_id";
export type PreparedBooking = { kind: ActivityKind } & Partial<
  Record<BookingField, string>
>;
const common = [
  "kind",
  "booking_date",
  "account_label",
  "broker_reference",
  "currency",
  "source_note",
];
const security = ["listing_id", "gross_cash", "fees", "taxes"];
const trade = [
  ...security,
  "unit_price",
  "quantity",
  "trade_date",
  "settlement_date",
];
const amounts = [
  "amount",
  "net_cash",
  "gross_cash",
  "unit_price",
  "quantity",
  "fees",
  "taxes",
];
const digits = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,10})?$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function validField(name: string, value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  if (amounts.includes(name)) {
    return (
      digits.test(value) &&
      (["fees", "taxes", "net_cash"].includes(name) || /[1-9]/.test(value))
    );
  }
  if (name.endsWith("_date")) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(value);
    return (
      Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === value
    );
  }
  if (name === "currency") return /^[A-Z]{3}$/.test(value);
  if (name === "listing_id") return uuid.test(value);
  return (
    value.length <= (name === "source_note" ? 500 : 120) &&
    Array.from(value).every(
      (c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127,
    )
  );
}

function isPreparedBooking(row: unknown): row is PreparedBooking {
  if (
    !isRecord(row) ||
    typeof row.kind !== "string" ||
    !Object.hasOwn(activityKinds, row.kind)
  )
    return false;
  const specific =
    row.kind === "BUY" || row.kind === "SELL"
      ? trade
      : row.kind === "DIVIDEND"
        ? [...security, "net_cash"]
        : ["amount"];
  return (
    Object.entries(row).every(
      ([key, value]) =>
        (common.includes(key) || specific.includes(key)) &&
        validField(key, value),
    ) &&
    !(row.unit_price !== undefined && row.gross_cash !== undefined) &&
    !(
      row.net_cash !== undefined &&
      [row.gross_cash, row.fees, row.taxes].some((v) => v !== undefined)
    )
  );
}

export async function readPreparedBookings(file: File, portfolioId: string) {
  if (!file.size || file.size > 64 * 1024)
    throw new Error("Choose a nonempty booking file up to 64 KiB.");
  let packet: unknown;
  try {
    packet = JSON.parse(await file.text());
  } catch {
    throw new Error("Choose a valid JSON booking file.");
  }
  if (
    !isRecord(packet) ||
    packet.version !== "portfolio-manual-bookings-v1" ||
    !Object.keys(packet).every((key) =>
      ["version", "portfolio_id", "bookings"].includes(key),
    )
  )
    throw new Error("This booking file uses an unsupported format.");
  if (
    typeof packet.portfolio_id !== "string" ||
    !uuid.test(packet.portfolio_id) ||
    packet.portfolio_id.toLowerCase() !== portfolioId.toLowerCase()
  )
    throw new Error("This booking file belongs to a different portfolio.");
  if (
    !Array.isArray(packet.bookings) ||
    !packet.bookings.length ||
    packet.bookings.length > 20
  )
    throw new Error("Choose a file with 1 to 20 booking drafts.");
  const bookings = packet.bookings.map((row: unknown, i: number) => {
    if (!isPreparedBooking(row))
      throw new Error(
        `Draft ${i + 1} has unsupported or invalid fields. Check its dates, decimal strings and booking type.`,
      );
    return row;
  });
  return { bookings, fileHash: await hashOpeningStatement(file) };
}

export function preparedFields(booking: PreparedBooking) {
  return {
    ...transactionFields(booking),
    activityDate: booking.booking_date ?? "",
    fees: booking.fees ?? "",
    taxes: booking.taxes ?? "",
  };
}
