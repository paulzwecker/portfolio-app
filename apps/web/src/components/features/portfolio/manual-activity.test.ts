import { describe, expect, it } from "vitest";
import { tradeGross, tradeInputs } from "./manual-activity";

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

describe("calculation from any two trade inputs", () => {
  it.each([
    ["3,5", "10.50", "", "price", "3"],
    ["", "100", "3", "quantity", "33.3333333333"],
    ["0.25", "", "1.90", "gross", "0.48"],
    ["", "1000,00", ",5", "quantity", "2000"],
    ["9007199254740993", "9007199254740993", "", "price", "1"],
  ] as const)("derives %s %s %s", (qty, gross, price, field, result) => {
    const calculated = tradeInputs(qty, gross, price, "EUR");
    expect(calculated.calculated).toBe(field);
    expect(calculated[field]).toBe(result);
  });
  it.each([
    ["1", "", ""],
    ["", "0", "2"],
    ["", "1", "0"],
    ["", "-1", "2"],
    ["1", "", "1.234,56"],
    ["1", "2", "3"],
  ])("requires two unambiguous positive entries", (qty, gross, price) => {
    expect(tradeInputs(qty, gross, price, "EUR").calculated).toBeNull();
  });
});
