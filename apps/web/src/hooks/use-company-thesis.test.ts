import { describe, expect, it } from "vitest";
import { companyThesisStreams } from "./use-company-thesis";

describe("company-wide investment theses", () => {
  const modelCondition = { stream_key: "model-narrative:example:renewals" };
  const fullThesis = { stream_key: "portfolio-investment-case" };
  const priorThesis = { stream_key: "issuer-research" };

  it("uses the full thesis when a model condition sorts first", () => {
    expect(companyThesisStreams([modelCondition, fullThesis, priorThesis])).toEqual([
      fullThesis,
      priorThesis,
    ]);
  });

  it("keeps the company-level gap visible when only model conditions exist", () => {
    expect(companyThesisStreams([modelCondition])).toEqual([]);
  });
});
