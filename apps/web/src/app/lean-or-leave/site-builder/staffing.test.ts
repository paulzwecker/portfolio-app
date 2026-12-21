import { describe, expect, it } from "vitest";
import type { Person } from "./model";
import { staffing } from "./staffing";

const stations = [
  { id: "T1", crew: 2 },
  { id: "S1", crew: 1 },
  { id: "U1", crew: 1 },
];

function person(id: string, ...skills: string[]): Person {
  return { id, name: id, shift: "Früh", skills };
}

describe("shift coverage", () => {
  it("reassigns flexible operators across a chain to cover all stations", () => {
    const team = [
      person("A", "T1", "S1"),
      person("B", "T1"),
      person("C", "S1", "U1"),
      person("D", "T1"),
    ];
    const result = staffing(stations, team, "Früh");
    expect(result.required).toBe(4);
    expect(result.filled).toBe(4);
    expect(result.assigned.get("S1")).toEqual([team[0]]);
    expect(result.assigned.get("U1")).toEqual([team[2]]);
  });

  it("counts a person once per shift even with overlapping qualifications", () => {
    const team = [
      person("A", "T1", "S1", "U1"),
      person("B", "T1", "S1", "U1"),
      person("C", "old-station"),
      { ...person("D", "T1"), shift: "Nacht" as const },
    ];
    const result = staffing(stations, team, "Früh");
    expect(result.filled).toBe(2);
    expect(result.available).toEqual([team[2]]);
    expect(new Set([...result.assigned.values()].flat()).size).toBe(2);
    expect(staffing(stations, team, "Nacht").filled).toBe(1);
    expect(staffing(stations, team, "Spät").filled).toBe(0);
  });

  it("exposes a skills gap even with sufficient headcount", () => {
    const team = [
      person("A", "T1"),
      person("B", "T1"),
      person("C", "T1"),
      person("D", "S1"),
    ];
    expect(staffing(stations, team, "Früh").filled).toBe(3);
    team[0].skills.push("U1");
    expect(staffing(stations, team, "Früh").filled).toBe(4);
    expect(staffing([], team, "Früh").required).toBe(0);
  });
});
