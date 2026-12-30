import { describe, expect, it } from "vitest";
import { applyAssistant, assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  sharedTargets,
} from "./assistant-review";
import { previewReply } from "./assistant-local";
import { emptySite } from "./example";
import {
  assignTeam,
  dutyTeam,
  modelIssue,
  onDuty,
  replaceModel,
  shiftTemplate,
  validRotations,
} from "./shift-model";
import { parseProject } from "./storage";
import type { Person, Site } from "./model";

const person: Person = { id: "P001", name: "P001", shift: "Früh", skills: [] };
function preview(site: Site, message: string) {
  const targets = assistantTargets(site);
  const { changes } = previewReply({
    message,
    history: [],
    context: "People / Shift settings",
    targets: sharedTargets(targets, [], undefined, undefined, "Shift settings"),
  });
  expect(changes).toHaveLength(1);
  return previewChanges(site, targets, changes);
}
function change(id: string, values: Record<string, string>) {
  return {
    id,
    fields: Object.entries(values).map(([key, value]) => ({ key, value })),
    reason: "Team pattern",
    assumption: false,
  };
}

describe("Plant-wide shift patterns", () => {
  it("keeps rotating workers separate from the 99 fixed positions per shift", () => {
    const m = shiftTemplate("24/7", "continuous");
    const profiles = Array.from({ length: 99 }, (_, i) => ({
      ...person,
      id: "W" + String(i + 1).padStart(3, "0"),
      name: "W" + String(i + 1).padStart(3, "0"),
    }));
    const site = replaceModel(
      { ...emptySite(), teams: { Warehouse: profiles } },
      m,
    );
    const withD = applyAssistant(site, [
      change("create:warehouse:1", { shift: "rotation:continuous/D" }),
    ]);
    expect(parseProject(JSON.stringify(withD)).teams?.Warehouse).toHaveLength(
      100,
    );
    expect(() =>
      applyAssistant(site, [change("create:warehouse:1", { shift: "early" })]),
    ).toThrow();
  });

  it("changes backwards on Sunday night, Saturday stays optional", () => {
    const m = shiftTemplate("24/5.5", "staff");
    const site = replaceModel(emptySite(), m);
    const a = assignTeam(person, m, 0),
      c = assignTeam(person, m, 2);
    expect(onDuty(site, c, -1)).toBe(true);
    expect(onDuty(site, c, 0)).toBe(false);
    expect(onDuty(site, a, 0)).toBe(true);
    expect(onDuty(site, c, 5 * 1440 - 1)).toBe(true);
    expect(onDuty(site, a, 5 * 1440)).toBe(false);
    expect(onDuty(site, a, 6 * 1440 + 960)).toBe(true);
    expect(onDuty(site, c, 7 * 1440 + 480)).toBe(true);
    expect(onDuty(site, c, 14 * 1440)).toBe(true);
    const extra = acceptChanges(
      site,
      preview(site, "Enable optional shifts for 24/5.5"),
    );
    expect(onDuty(extra, a, 5 * 1440)).toBe(true);
    expect(onDuty(extra, a, 5 * 1440 + 480)).toBe(false);
  });
  it("rotates four teams in two, two and three day blocks, with a rest slot", () => {
    const m = shiftTemplate("24/7", "all");
    const a = Array.from({ length: 28 }, (_, day) =>
      m.duties.findIndex((_, row) => dutyTeam(m, row, day) === 0),
    );
    expect(a.slice(0, 10)).toEqual([0, 0, 1, 1, 2, 2, 2, -1, -1, 0]);
    for (const duty of [-1, 0, 1, 2])
      expect(a.filter((x) => x === duty)).toHaveLength(7);
    const two = shiftTemplate("16/5", "two");
    expect(dutyTeam(two, 0, 0)).toBe(0);
    expect(dutyTeam(two, 0, 7)).toBe(1);
    const day = shiftTemplate("8/5", "day");
    const member = assignTeam(person, day, 0);
    expect(
      [179, 180, 659, 660, 5 * 1440 + 180].map((t) =>
        onDuty(replaceModel(emptySite(), day), member, t),
      ),
    ).toEqual([false, true, true, false, false]);
  });
  it("guards overnight overlaps, dangling links and reductions of occupied teams", () => {
    const m = shiftTemplate("24/7", "m");
    const site = replaceModel(
      { ...emptySite(), people: [assignTeam(person, m, 3)] },
      m,
    );
    expect(
      modelIssue({
        ...m,
        duties: [
          { start: 1320, end: 500, days: "------R" },
          { start: 480, end: 840, days: "ORRRR--" },
        ],
      }),
    ).toMatch(/overlap/);
    expect(() => replaceModel(site, { ...m, teams: 3 })).toThrow(/Reassign/);
    expect(() =>
      applyAssistant(site, [change("rotation:m", { remove: "yes" })]),
    ).toThrow();
    expect(validRotations({ ...site, shiftModels: [] })).toBe(false);
    expect(() =>
      parseProject(JSON.stringify({ ...site, shiftModels: [] })),
    ).toThrow();
  });
  it("supports review, manual corrections, linked conflicts and reload across three rosters", () => {
    const base = {
      ...emptySite(),
      people: [person],
      teams: {
        Warehouse: [{ ...person, id: "W001", name: "W001" }],
        Lab: [{ ...person, id: "L001", name: "L001" }],
      },
    };
    const site = acceptChanges(
      base,
      preview(base, "Add shift model 24/7 named Continuous"),
    );
    const m = site.shiftModels![0];
    expect(m.teams).toBe(4);
    const proposed = preview(site, "Assign P001 to Continuous team B");
    expect(() =>
      acceptChanges(replaceModel(site, { ...m, offset: 1 }), proposed),
    ).toThrow();
    const accepted = acceptChanges(site, proposed);
    expect(accepted.people[0].rotation).toEqual({ modelId: m.id, team: 1 });
    const edited = { ...accepted, people: [assignTeam(person, m, 3)] };
    const corrected = preview(edited, "Assign P001 to Continuous team C");
    expect(corrected[0].review.before).toContain("Team D");
    let next = acceptChanges(edited, corrected);
    for (const code of ["W001", "L001"])
      next = acceptChanges(
        next,
        preview(next, "Assign " + code + " to Continuous team D"),
      );
    next = applyAssistant(next, [
      change("rotation:" + m.id, {
        absenceTeam: "Production",
        absencePct: "7",
      }),
    ]);
    const loaded = parseProject(JSON.stringify(next));
    expect(loaded.shiftModels?.[0].absence?.Production?.params).toEqual([7]);
    const newRate = preview(
      loaded,
      "Set absence for Production on shift model Continuous to 2%",
    );
    expect(newRate[0].review.before).toContain("7%");
    expect(newRate[0].review.after).toContain("2%");
    expect(
      JSON.stringify(sharedTargets(assistantTargets(loaded), newRate)),
    ).not.toContain("7% absence");
    expect(loaded.people[0].rotation?.team).toBe(2);
    expect(loaded.teams?.Warehouse?.[0].rotation?.team).toBe(3);
    expect(loaded.teams?.Lab?.[0].rotation?.team).toBe(3);
    const fixed = applyAssistant(loaded, [
      change("operator:P001", { shift: "late" }),
    ]);
    expect(fixed.people[0].rotation).toBeUndefined();
    expect(fixed.people[0].shift).toBe("Spät");
  });
});
