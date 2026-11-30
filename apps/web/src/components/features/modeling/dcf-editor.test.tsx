import { renderToStaticMarkup } from "react-dom/server";
import { AcceptedModelProjections } from "./accepted-model-projections";
import { describe, expect, it } from "vitest";
import { dcfDraftFromRevision } from "@/components/canonical-dcf";
import {
  isFinancialModel,
  isFinancialModelRevisionDetail,
} from "@/lib/domain-contracts";
import { sameDecimal, shiftDecimal } from "@/lib/model-decimal";
import {
  contractRevision,
  contractModel,
} from "../../../../e2e/fixtures/accepted-model";

describe("editable operating DCF assumptions", () => {
  it("preserves the source's explicit year 6–10 paths when editing year one", () => {
    const revision = {
      ...contractRevision,
      methodology_version: "ufcf-dcf-explicit-tail-v1",
      scenarios: contractRevision.scenarios.map((scenario) => ({
        ...scenario,
        tail_ufcf_growth: ["0.12", "0.10", "0.08", "0.06", "0.04"].map(
          (ufcf_growth, index) => ({
            id: `66555555-5555-4555-8555-55555555555${index}`,
            scenario_id: scenario.id,
            forecast_year: index + 6,
            ufcf_growth,
          }),
        ),
      })),
    };
    if (!isFinancialModelRevisionDetail(revision))
      throw new Error("Invalid synthetic revision");
    const draft = dcfDraftFromRevision(revision);
    draft.scenarios[1].years[0].revenue_growth = "0.145";
    expect(
      draft.scenarios.every((row) => row.tail_ufcf_growth?.length === 5),
    ).toBe(true);
    expect(draft.scenarios[1].tail_ufcf_growth?.[0]).toEqual({
      forecast_year: 6,
      ufcf_growth: "0.12",
    });
    expect(revision.scenarios[1].years[0].revenue_growth).toBe("0.1");
  });
  it("labels all three accepted cash flow paths and keeps the years relative to the revision", () => {
    if (!isFinancialModel(contractModel))
      throw new Error("Invalid synthetic model");
    const html = renderToStaticMarkup(
      <AcceptedModelProjections model={contractModel} />,
    );
    expect(html).toContain(
      "Accepted free cash flow by forecast year for Bear, Base and Bull cases in USD bn",
    );
    expect(html).toContain("Inspect forecast year");
    expect(html).toContain("Base projection table");
    expect(html).toContain("Year 10");
  });
  it("round-trips input percentages without losing significant decimal digits", () => {
    for (const ratio of [
      "0.145",
      "-0.0325",
      "0.000000000000000001",
      "1.000000000000000001",
    ]) {
      expect(shiftDecimal(shiftDecimal(ratio, 2), -2)).toBe(ratio);
    }
    expect(shiftDecimal("14.5", -2)).toBe("0.145");
    expect(shiftDecimal("1.e-18", 2)).toBe("0.0000000000000001");
    expect(shiftDecimal("", 2)).toBe("");
    expect(sameDecimal("10.0000000", "10")).toBe(true);
    expect(sameDecimal("-0.000", "0")).toBe(true);
    expect(sameDecimal(null, "0")).toBe(false);
  });
});
