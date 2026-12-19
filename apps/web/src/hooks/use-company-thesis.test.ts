import { describe, expect, it } from "vitest";
import { companyThesisStreams, papersForModels } from "./use-company-thesis";

describe("company-wide investment theses", () => {
  const modelCondition = { stream_key: "model-narrative:example:renewals" };
  const fullThesis = { stream_key: "portfolio-investment-case" };
  const priorThesis = { stream_key: "issuer-research" };

  it("uses the full thesis when a model condition sorts first", () => {
    expect(
      companyThesisStreams([modelCondition, fullThesis, priorThesis]),
    ).toEqual([fullThesis, priorThesis]);
  });

  it("keeps the company-level gap visible when only model conditions exist", () => {
    expect(companyThesisStreams([modelCondition])).toEqual([]);
  });
});

it("selects only the requested model or a company paper and preserves the archive", () => {
  const paper = (stream_key: string, day: number) => ({
    stream_key,
    current_revision: { recorded_at: `2026-03-0${day}T00:00:00Z` },
  });
  const current = paper("model-brief:a:current", 1);
  const earlier = paper("model-brief:a:old", 3);
  const other = paper("model-brief:b:other", 4);
  const note = paper("issuer-research", 2);
  const condition = paper("model-narrative:a:target", 5);
  const models = [{ id: "a", revision: "current" }];
  const selected = papersForModels(
    [earlier, note, current, other, condition],
    models,
  );
  expect(selected.active).toBe(current);
  expect(selected.streams).toEqual([other, earlier, note, current]);
  expect(papersForModels([other, earlier, note], models).active).toBe(earlier);
  expect(papersForModels([other, condition, note], models).active).toBe(note);
  expect(papersForModels([other, condition], models).active).toBeUndefined();
});
