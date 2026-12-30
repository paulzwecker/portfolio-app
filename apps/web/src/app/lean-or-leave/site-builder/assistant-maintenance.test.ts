import { describe, it, expect } from "vitest";
import { previewReply } from "./assistant-local";
import { assistantTargets, applyAssistant } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  sharedTargets,
} from "./assistant-review";
import { createAsset, emptySite } from "./example";
import { staffKey } from "./distribution-keys";
import { parseProject } from "./storage";
import type { Site } from "./model";

function plant(): Site {
  return {
    ...emptySite(),
    assets: [
      {
        ...createAsset("mixer", [], "m1"),
        name: "M1",
        parts: [{ name: "Drive", hours: 500 }],
      },
    ],
  };
}
function preview(site: Site, message: string) {
  const cat = assistantTargets(site);
  const { changes } = previewReply({
    message,
    history: [],
    context: "People / Shift settings",
    targets: sharedTargets(cat, [], undefined, undefined, "Shift settings"),
  });
  expect(changes).toHaveLength(1);
  return previewChanges(site, cat, changes);
}
const patch = (data: Record<string, string>) => ({
  id: "equipment:m1",
  fields: Object.entries(data).map(([key, value]) => ({ key, value })),
  reason: "Service intervals",
  assumption: false,
});
describe("Reviewed service schedules and absence defaults", () => {
  it("uses the same interval and service as Equipment and blocks conflicting revisions", () => {
    const site = plant();
    const proposals = preview(
      site,
      "Service Drive on M1 every 400 hours for 45 minutes",
    );
    expect(proposals[0].review.before).toContain("500 h");
    expect(proposals[0].review.after).toContain("45 min");
    expect(site.assets[0].parts[0].hours).toEqual(500);
    const accepted = acceptChanges(site, proposals);
    expect(accepted.assets[0].parts[0]).toMatchObject({
      name: "Drive",
      hours: 400,
      maintenance: { duration: 45, elapsed: 0 },
    });
    const adjusted = applyAssistant(accepted, [
      patch({
        component: "Drive",
        elapsedHours: "50",
        cleanFirst: "yes",
        stopRequired: "no",
      }),
    ]);
    expect(
      parseProject(JSON.stringify(adjusted)).assets[0].parts[0].maintenance,
    ).toMatchObject({
      duration: 45,
      elapsed: 50,
      requiresCleaning: true,
      requiresStop: false,
    });
    expect(() => acceptChanges(adjusted, proposals)).toThrow();
    expect(() =>
      applyAssistant(adjusted, [
        patch({ component: "Drive", intervalHours: "40" }),
      ]),
    ).toThrow();
    expect(
      applyAssistant(adjusted, [
        patch({ component: "Drive", serviceMinutes: "none" }),
      ]).assets[0].parts[0].maintenance,
    ).toMatchObject({ scheduled: false, elapsed: 50, duration: 45 });
    expect(() =>
      applyAssistant(adjusted, [
        patch({ component: "Drive", serviceMinutes: "-30" }),
      ]),
    ).toThrow();
  });
  it("records the maintenance crew and date without turning history into hours", () => {
    const site = plant();
    const staged = applyAssistant(site, [
      patch({
        component: "Drive",
        lastService: "2024-02-29",
        serviceStaff: "2",
        cleanFirst: "yes",
      }),
    ]);
    expect(staged.assets[0].parts[0].maintenance).toMatchObject({
      lastService: "2024-02-29",
      staff: 2,
      scheduled: false,
      elapsed: 0,
    });
    const proposals = preview(
      staged,
      "Service Drive on M1 every 450 hours for 35 minutes with 3 technicians, last service 2026-03-19",
    );
    expect(proposals[0].review.after).toContain("2026-03-19");
    expect(proposals[0].review.after).toContain("3 staff");
    const result = acceptChanges(staged, proposals);
    expect(result.assets[0].parts[0].maintenance).toMatchObject({
      lastService: "2026-03-19",
      staff: 3,
      scheduled: true,
      elapsed: 0,
      requiresCleaning: true,
      duration: 35,
    });
    const paused = applyAssistant(result, [
      patch({ component: "Drive", scheduleService: "no", lastService: "none" }),
    ]);
    const part = parseProject(JSON.stringify(paused)).assets[0].parts[0];
    expect(part.maintenance?.lastService).toBeUndefined();
    expect(part.maintenance).toMatchObject({
      staff: 3,
      scheduled: false,
      duration: 35,
    });
    for (const [key, value] of [
      ["lastService", "2025-02-29"],
      ["serviceStaff", "0"],
      ["serviceStaff", "2.5"],
      ["scheduleService", "true"],
    ] as const) {
      expect(() =>
        applyAssistant(site, [patch({ component: "Drive", [key]: value })]),
      ).toThrow();
    }
  });
  it("reviews new parts, requires explicit removal and avoids ambiguous names", () => {
    const site = plant();
    const next = acceptChanges(
      site,
      preview(site, "Warte Motor an M1 alle 650 Stunden für 90 Minuten."),
    );
    expect(next.assets[0].parts).toHaveLength(2);
    const remove = patch({ component: "Motor", removeComponent: "yes" });
    expect(applyAssistant(next, [remove]).assets[0].parts).toEqual(
      site.assets[0].parts,
    );
    expect(() => applyAssistant(site, [remove])).toThrow();
    next.assets[0].parts.push({ name: "motor", hours: 70 });
    expect(() => applyAssistant(next, [remove])).toThrow(/Several components/);
  });
  it("keeps a personal zero above the shift and team rate through inheritance", () => {
    const site = {
      ...plant(),
      people: [{ id: "a", name: "Case", skills: [], shift: "Früh" as const }],
    };
    const defaults = acceptChanges(
      site,
      preview(site, "Set absence for early shift to 9%"),
    );
    const team = acceptChanges(
      defaults,
      preview(
        defaults,
        "Setze die Abwesenheit für Produktion Frühschicht auf 2,5%",
      ),
    );
    const person = acceptChanges(
      team,
      preview(team, "Set absence for P001 to 0%"),
    );
    const reset = acceptChanges(
      person,
      preview(person, "Set absence for Production early shift to inherit"),
    );
    expect(reset.uncertainty?.[staffKey("Früh")]?.params).toEqual([9]);
    expect(team.uncertainty?.[staffKey("Früh", "Production")]?.params).toEqual([
      2.5,
    ]);
    expect(reset.uncertainty?.[staffKey("Früh", "Production")]).toBeUndefined();
    expect(reset.people[0].absence?.params).toEqual([0]);
    expect(reset.shiftPolicy).toBeUndefined();
    expect(() =>
      acceptChanges(
        team,
        preview(defaults, "Set absence for early shift to 4%"),
      ),
    ).toThrow();
  });
  it("reviews empirical replacement with the same sample count and keeps personal samples private", () => {
    const site = {
      ...plant(),
      people: [{ id: "a", name: "Case", skills: [], shift: "Früh" as const }],
    };
    const defaults = acceptChanges(
      site,
      preview(site, "Set absence for early shift to 0;5;8.5%"),
    );
    const next = preview(defaults, "Set absence for early shift to 1;4;9%");
    expect(next[0].review.before).toContain("0; 5; 8.5%");
    expect(next[0].review.after).toContain("1; 4; 9%");
    const team = acceptChanges(
      defaults,
      preview(defaults, "Set absence for Lab early shift to 0;7;9%"),
    );
    expect(team.uncertainty?.[staffKey("Früh", "Lab")]).toMatchObject({
      kind: "empirical",
      params: [0, 7, 9],
    });
    const personal = preview(team, "Set absence for P001 to 4;5;7.72%");
    const accepted = acceptChanges(team, personal);
    expect(accepted.people[0].absence).toMatchObject({
      kind: "empirical",
      params: [4, 5, 7.72],
    });
    expect(personal[0].review.after).toContain("7.72%");
    expect(
      JSON.stringify(sharedTargets(assistantTargets(team), personal)),
    ).not.toContain("7.72");
    expect(
      JSON.stringify(sharedTargets(assistantTargets(accepted), [])),
    ).not.toContain("7.72");
  });
});
