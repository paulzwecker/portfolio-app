import { describe, expect, it } from "vitest";
import { preparedFields, readPreparedBookings } from "./prepared-bookings";

const portfolio = "10000000-0000-4000-8000-000000000001";
const packet = {
  version: "portfolio-manual-bookings-v1",
  portfolio_id: portfolio,
  bookings: [{ kind: "DEPOSIT", amount: "12.34", currency: "EUR" }],
};
const jsonFile = (data: unknown) =>
  new File([JSON.stringify(data)], "prepared.json", {
    type: "application/json",
  });

describe("prepared manual bookings", () => {
  it("preserves exact amounts, incomplete fields and a stable file identity", async () => {
    const file = jsonFile({
      ...packet,
      bookings: [
        ...packet.bookings,
        {
          kind: "BUY",
          fees: "0",
          currency: "EUR",
          source_note: "Read the filled quantity on the confirmation.",
        },
      ],
    });
    const parsed = await readPreparedBookings(file, portfolio);
    expect(parsed.bookings[0].amount).toBe("12.34");
    expect(preparedFields(parsed.bookings[1])).toMatchObject({
      kind: "BUY",
      currency: "EUR",
      quantity: "",
      grossCash: "",
      taxes: "",
      fees: "0",
      activityDate: "",
      accountLabel: "",
    });
    expect(parsed.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect((await readPreparedBookings(file, portfolio)).fileHash).toBe(
      parsed.fileHash,
    );
  });

  it.each([
    { kind: "DEPOSIT", amount: 12.34 },
    { kind: "DEPOSIT", amount: "-5" },
    { kind: "BUY", unit_price: "10", gross_cash: "10" },
    { kind: "DIVIDEND", net_cash: "1", fees: "0" },
    { kind: "SELL", booking_date: "2026-02-31" },
    { kind: "BUY", listing_id: "a ticker" },
    { kind: "DEPOSIT", account_label: "a".repeat(121) },
    { kind: "BUY", acknowledged_duplicate_id: portfolio },
    { kind: "BUY", settlement_currency_confirmed: true },
  ])("rejects unsafe or invalid fields in any row", async (row) => {
    await expect(
      readPreparedBookings(
        jsonFile({ ...packet, bookings: [...packet.bookings, row] }),
        portfolio,
      ),
    ).rejects.toThrow("Draft 2");
  });

  it("bounds and validates the whole packet before staging anything", async () => {
    await expect(
      readPreparedBookings(
        jsonFile({
          ...packet,
          portfolio_id: "20000000-0000-4000-8000-000000000002",
        }),
        portfolio,
      ),
    ).rejects.toThrow("different portfolio");
    await expect(
      readPreparedBookings(jsonFile({ ...packet, version: "v2" }), portfolio),
    ).rejects.toThrow("unsupported format");
    await expect(
      readPreparedBookings(
        jsonFile({ ...packet, bookings: Array(21).fill(packet.bookings[0]) }),
        portfolio,
      ),
    ).rejects.toThrow("1 to 20");
    await expect(
      readPreparedBookings(
        new File([".".repeat(65537)], "large.json"),
        portfolio,
      ),
    ).rejects.toThrow("64 KiB");
  });
});
