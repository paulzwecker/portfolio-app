import { describe, expect, it } from "vitest";
import { tradeGross } from "./manual-activity";

describe("gross trade amount", () => {
  it.each([
    ["3,229", "1423,8", "EUR", "4597.45"],
    ["1.5", "1.01", "EUR", "1.52"],
    ["3", "100.25", "JPY", "301"],
    ["1.1", "1.005", "KWD", "1.106"],
    ["9007199254740993", "1.1", "USD", "9907919180215092.30"],
    ["1,234.56", "1", "EUR", ""],
    ["", "1", "EUR", ""],
  ])("prices %s shares at %s in %s", (units, price, currency, expected) => {
    expect(tradeGross(units, price, currency)).toBe(expected);
  });
});
