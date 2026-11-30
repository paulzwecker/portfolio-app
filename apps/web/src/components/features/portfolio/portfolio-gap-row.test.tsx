import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { portfolioFixture } from "../../../../e2e/fixtures/portfolio";
import { AllocationGapSummary } from "./allocation-gap-summary";
import {
  allocationKind,
  formatGap,
  overviewGapRows,
  rankByGap,
} from "./allocation-review";

describe("Accepted target comparisons", () => {
  it.each([
    ["0.02", "0.07", "0.05", "add"],
    ["0", "0.07", "0.07", "add"],
    ["0.07", "0.02", "-0.05", "trim"],
    ["0.07", "0.00", "-0.07", "exit"],
    ["0.07", null, null, "no-target"],
    ["0", "0.00", "0", "aligned"],
    ["0.03", "0.0300", "0", "aligned"],
    [null, "0", null, "unavailable"],
    ["0.07", "0", null, "unavailable"],
    ["0.07", "0.02", "0.05", "unavailable"],
  ] as const)(
    "classifies source weights %s / %s / %s",
    (actual, target, gap, expected) => {
      expect(allocationKind({ actual, target, gap })).toBe(expected);
    },
  );
  it("shows source precision, direction and zero without rounding a small gap to zero", () => {
    const html = renderToStaticMarkup(
      <AllocationGapSummary
        weights={{
          actual: "0.707466949649000000000",
          target: "0.5",
          gap: "-0.207466949649000000000",
        }}
      />,
    );
    expect(html).toContain("70.75%");
    expect(html).toContain("-20.75 pp");
    expect(html).toContain("Exact current weight 0.707466949649000000000");
    expect(formatGap("0.00000003")).toBe("+0.000003 pp");
    expect(formatGap("0")).toBe("0 pp");
    expect(formatGap(null)).toBe("Unavailable");
  });
  it("ranks magnitude independently of direction and puts incomparable rows after valued rows", () => {
    const rows = [
      { name: "No target", actual: "0.1", target: null, gap: null },
      { name: "Smaller gap", actual: "0.2", target: "0.21", gap: "0.01" },
      { name: "Largest gap", actual: "0.2", target: "0", gap: "-0.2" },
    ];
    expect(
      rankByGap(
        rows,
        (row) => row,
        (row) => row.name,
      ).map((row) => row.name),
    ).toEqual(["Largest gap", "Smaller gap", "No target"]);
    expect(rows[0].name).toBe("No target");
  });
  it("requires an explicit accepted company allocation and valued weights", () => {
    const overview = portfolioFixture();
    overview.companies[1].target_weight = "0";
    overview.companies[1].allocation_gap = "-0.05";
    expect(
      overviewGapRows(overview).find(
        (row) => row.id === overview.companies[1].company.id,
      )?.kind,
    ).toBe("no-target");
    expect(overviewGapRows(overview)[0].kind).toBe("add");
    overview.valuation_status = "INCOMPLETE_FX_COVERAGE";
    expect(
      overviewGapRows(overview).find(
        (row) => row.id === overview.companies[0].company.id,
      )?.kind,
    ).toBe("unavailable");
    overview.target_revision = null;
    expect(
      overviewGapRows(overview).every((row) => row.kind === "no-target"),
    ).toBe(true);
  });
});
