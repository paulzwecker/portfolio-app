import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { comparisonChanges } from "./comparison-inputs";
import { assignTeam, shiftTemplate } from "./shift-model";
import type { Person } from "./model";

function example() {
  const baseline = baselineV7Study();
  const first = shiftTemplate("24/5.5", "private-model");
  first.name = "Private model name";
  baseline.site.shiftModels = [first, shiftTemplate("8/5", "other")];
  const member: Person = {
    id: "private-person",
    name: "Private worker",
    shift: "Früh",
    skills: [],
  };
  baseline.site.people = [assignTeam(member, first, 0)];
  baseline.site.teams = {
    Lab: [assignTeam(member, first, 0)],
    Warehouse: [assignTeam(member, first, 0)],
  };
  const variant = structuredClone(baseline);
  return { variant, rows: () => comparisonChanges({ baseline, variant }).rows };
}

describe("Staffing changes in scenario comparisons", () => {
  it("reports the optional Saturday switch even when nobody changes teams", () => {
    const { variant, rows } = example();
    variant.site.shiftModels![0].duties[0].days = "RRRRRX-";
    expect(rows()).toEqual([
      {
        name: "Staffing · Shift model 1 · Shift 1 · Sat",
        before: "Optional",
        after: "Extra on",
      },
    ]);
  });

  it("tracks the same team letter across models for all three roles without publishing identities", () => {
    const { variant, rows } = example();
    variant.site.shiftModels!.reverse();
    expect(rows()).toEqual([]);
    const { people, teams, shiftModels } = variant.site;
    for (const roster of [people, teams!.Warehouse!, teams!.Lab!]) {
      roster[0] = assignTeam(roster[0], shiftModels![0], 0);
    }
    expect(rows()).toEqual(
      ["Production · P001", "Warehouse · W001", "Lab · L001"].map((label) => ({
        name: "Staffing · " + label + " · Shift",
        before: "Shift model 1 · Team A",
        after: "Shift model 2 · Team A",
      })),
    );
  });

  it("reports the changed absence assumption without exposing personal or model rates or notes", () => {
    const { variant, rows } = example();
    const absence = {
      kind: "binomial" as const,
      origin: "assumption" as const,
      params: [33.1],
      note: "private note",
    };
    variant.site.people[0].absence = absence;
    variant.site.shiftModels![0].absence = { Lab: absence };
    expect(rows()).toEqual([
      { name: "Absence assumptions", before: "Baseline", after: "Changed" },
    ]);
  });
});
