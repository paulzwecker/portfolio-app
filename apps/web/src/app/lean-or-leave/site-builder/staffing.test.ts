import { describe, expect, it } from "vitest";
import type { Person } from "./model";
import { cycleQualification, qualification, staffing } from "./staffing";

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

describe("manual shift assignments", () => {
  it("cycles from empty to qualified to assigned to empty without mutating the operator", () => {
    const initial = person("A", "S1");
    const qualified = cycleQualification(initial, "T1");
    const assigned = cycleQualification(qualified, "T1");
    const cleared = cycleQualification(assigned, "T1");
    expect(
      [initial, qualified, assigned, cleared].map((p) =>
        qualification(p, "T1"),
      ),
    ).toEqual(["Not qualified", "Qualified", "Assigned", "Not qualified"]);
    expect(cleared.skills).toEqual(["S1"]);
    expect(cleared.assignment).toBeUndefined();
    expect(initial.skills).toEqual(["S1"]);
  });

  it("retains other skills and moves a pin without assigning anyone twice", () => {
    const assigned = cycleQualification(person("A", "T1", "S1"), "S1");
    const flexible = person("B", "T1", "S1");
    const moved = cycleQualification(assigned, "T1");
    expect(moved.skills).toEqual(["T1", "S1"]);
    expect(qualification(moved, "S1")).toBe("Qualified");
    expect(moved.assignment).toBe("T1");
    const result = staffing(stations, [flexible, moved], "Früh");
    expect(result.assigned.get("T1")?.[0]).toBe(moved);
    expect(result.filled).toBe(2);
  });

  it("reserves assignments even on idle or fully staffed machines", () => {
    const shift = [
      person("A", "S1"),
      cycleQualification(person("B", "S1", "U1"), "S1"),
      cycleQualification(person("C", "T1", "S1"), "S1"),
    ];
    const result = staffing(stations, shift, "Früh");
    expect(result.assigned.get("S1")).toEqual([shift[1]]);
    expect(result.filled).toBe(1);
    expect(result.reserve).toEqual([shift[2]]);
    expect(result.available).toEqual([shift[0]]);
    expect(staffing([stations[0]], shift, "Früh").filled).toBe(0);
  });
});
