import { describe, expect, it } from "vitest";
import {
  assistantTargets,
  applyAssistant,
  departmentTargetId,
} from "./assistant-model";
import { departmentStaff } from "./department-staff";
import { withoutAsset, type Site } from "./model";
import { simulateProcess } from "./process-v7";
import { removeResource, validResources } from "./resources";
import { exampleResources } from "./resource-example";
import { parseProject } from "./storage";
import { baselineV7Study } from "./baseline-v7";
import { parseStudy, serializeStudy } from "./week-study";
import { applySetting } from "./monte-carlo-engine";
import { werkSite } from "./werk-v7";

const example = (): Site => ({ ...werkSite(), ...exampleResources() });
describe("Team rosters and equipment", () => {
  it("takes the shift count from each active roster without counting planned positions twice", () => {
    const s = example();
    s.departmentStaff = departmentStaff(s);
    s.departmentStaff.Warehouse.Früh = 5;
    s.teams!.Warehouse = s.teams!.Warehouse!.slice(0, 1);
    s.teams!.Lab = [];
    expect(departmentStaff(s)).toMatchObject({
      Warehouse: { Früh: 1, Spät: 0, Nacht: 0 },
      Lab: { Früh: 0, Spät: 0, Nacht: 0 },
    });
    const run = (owner: "Warehouse" | "Lab") =>
      simulateProcess(s, {
        groups: [],
        edges: [],
        blocks: [
          {
            id: "work",
            kind: "activity",
            name: "Task",
            minutes: 5,
            owner,
            people: 1,
          },
        ],
      });
    expect(run("Lab").complete).toBe(false);
    expect(run("Warehouse").complete).toBe(true);
    expect(s.people).toHaveLength(72);
    const id = departmentTargetId("Warehouse", "Früh");
    expect(assistantTargets(s).some((t) => t.id === id)).toBe(false);
    expect(() =>
      applyAssistant(s, [
        { id, values: [10], reason: "shift", assumption: false },
      ]),
    ).toThrow();
    expect(s.teams!.Warehouse).toHaveLength(1);
  });
  it("can still run a more heavily staffed lab scenario without mutating the plant", () => {
    const base = baselineV7Study(example());
    const trial = applySetting(base, { key: "labStaff", value: 1 });
    expect(departmentStaff(trial.site).Lab.Früh).toBe(3);
    expect(departmentStaff(base.site).Lab.Früh).toBe(2);
    expect(trial.site.teams?.Warehouse).toEqual(base.site.teams?.Warehouse);
    expect(base.site.teams?.Lab).toHaveLength(6);
  });
  it("removes dependent qualifications on disposal and only detaches a device if the lab disappears", () => {
    const s = example();
    const removed = removeResource(s, "Warehouse", "train");
    expect(removed.teams!.Warehouse![0].skills).toEqual(["lift"]);
    expect(removed.teams!.Warehouse![0].assignment).toBeUndefined();
    expect(s.teams!.Warehouse![0].assignment).toBe("train");
    const next = withoutAsset(removed, "lab");
    expect(next.labDevices!.every((d) => !d.labId)).toBe(true);
    expect(next.teams!.Lab).toEqual(s.teams!.Lab);
    expect(validResources(next)).toBe(true);
    const without = removeResource(next, "Lab", "bench-a");
    expect(without.teams!.Lab![0].skills).toEqual([]);
    expect(without.teams!.Warehouse).toEqual(next.teams!.Warehouse);
  });
  it("restores shared records without exposing personal names in experiment exports", () => {
    const s = example();
    expect(parseProject(JSON.stringify(s)).teams).toEqual(s.teams);
    for (const p of [...s.teams!.Lab!, ...s.teams!.Warehouse!])
      p.name = "Private name";
    const text = serializeStudy(baselineV7Study(s));
    expect(text).not.toContain("Private name");
    const restored = parseStudy(text).site;
    expect(restored.vehicles).toEqual(s.vehicles);
    expect(restored.labDevices).toEqual(s.labDevices);
    expect(restored.teams).toEqual(exampleResources().teams);
  });
  it("rejects malformed or cross-linked imports", () => {
    const s = example();
    const d = s.labDevices![0],
      v = s.vehicles![0],
      p = s.teams!.Lab![0];
    for (const patch of [
      { vehicles: [v, { ...v, id: "other", name: v.name.toUpperCase() }] },
      { vehicles: [{ ...v, payloadKg: -1 }] },
      { vehicles: [{ ...v, slots: 1.5 }] },
      { labDevices: [{ ...d, labId: "M1" }] },
      { teams: { Lab: [{ ...p, skills: [v.id] }] } },
      { teams: { Lab: [{ ...p, assignment: "bench-b" }] } },
      {
        teams: {
          Lab: Array.from({ length: 100 }, (_, i) => ({
            ...p,
            id: "L" + (100 + i),
          })),
        },
      },
      { teams: { Lab: [null] } },
      { teams: { Warehouse: [{ ...p, shift: "Day" }] } },
      { teams: { Other: [] } },
      { teams: null },
    ])
      expect(() => parseProject(JSON.stringify({ ...s, ...patch }))).toThrow(
        "Teams, transport vehicles and lab equipment",
      );
  });
});
