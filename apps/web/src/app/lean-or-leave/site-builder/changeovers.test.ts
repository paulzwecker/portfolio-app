import { describe, expect, it } from "vitest";
import { changeoverRows, validChangeovers } from "./changeovers";

const base = { from: "H1", to: "H2", people: 2, setup: 12, cleaning: 30 };
const reverse = { ...base, from: "H2", to: "H1", cleaning: 20 };
const same = { ...base, to: "H1", setup: 0, cleaning: 5 };
const extra = { ...base, people: 3, cleaning: 15 };

describe("asset changeover matrix", () => {
  it("distinguishes direction, same-system cleaning and the number of people", () => {
    const rules = [base, reverse, same, extra];
    expect(validChangeovers(rules)).toBe(true);
    expect(changeoverRows(rules, 2).map((row) => row.rule)).toEqual([
      base,
      reverse,
      same,
    ]);
    expect(changeoverRows(rules, 3).map((row) => row.rule)).toEqual([
      extra,
      undefined,
      undefined,
    ]);
    expect(changeoverRows(rules, 4).every((row) => !row.rule)).toBe(true);
  });
  it("allows explicit zero and fractional minutes, but not duplicate transitions", () => {
    expect(validChangeovers([])).toBe(true);
    expect(
      validChangeovers([
        { ...same, cleaning: 0 },
        { ...extra, cleaning: 7.5 },
      ]),
    ).toBe(true);
    expect(validChangeovers([base, { ...base, setup: 0 }])).toBe(false);
  });
  it("rejects incomplete or invalid records", () => {
    for (const invalid of [null, {}, [undefined], [base, null]])
      expect(validChangeovers(invalid)).toBe(false);
    for (const patch of [
      { from: "" },
      { to: " H2" },
      { to: " " },
      { from: 1 },
      { people: 0 },
      { people: 1.5 },
      { people: 31 },
      { setup: -1 },
      { cleaning: NaN },
      { cleaning: "12" },
      { setup: null },
      { cleaning: Infinity },
    ])
      expect(validChangeovers([{ ...base, ...patch }])).toBe(false);
  });
});
