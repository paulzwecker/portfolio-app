import { describe, it, expect } from "vitest";
import { directLookup } from "./assistant-lookup";
describe("Fast saved queries", () => {
  it("looks up one named record, including legacy room kinds and coded staff", () => {
    for (const [q, topic, search] of [
      ["Show the components of M1", "equipment", "m1"],
      ["Liste Gebinde für Base resin", "materials", "base resin"],
      ["Zeige die Tore von Kühlraum 3", "map", "kühlraum 3"],
      ["Show skills for W001", "people", "w001"],
    ])
      expect(directLookup(q)).toMatchObject({ topic, search, exact: true });
    expect(directLookup("Show skills for W001")?.role).toBe("warehouse");
    expect(directLookup("Show skills for Peter")).toBeUndefined();
    expect(directLookup("Show rack R1 and R2")).toBeUndefined();
    expect(directLookup("Welche Materialien sind ätzend?")?.hazard).toBe(
      "Corrosive",
    );
  });
  it("separates questions from edits and retains intersections", () => {
    for (const prompt of [
      "Who is qualified for F1 and F2 in the early shift?",
      "Wer ist in der Frühschicht für F1 und F2 qualifiziert?",
    ]) {
      expect(directLookup(prompt)).toMatchObject({
        topic: "people",
        skills: ["F1", "F2"],
        role: "production",
        shift: "early",
      });
    }
    expect(
      directLookup("Wie hoch ist die maximale Kapazität von M1?"),
    ).toMatchObject({ topic: "equipment", search: "m1", exact: true });
    expect(directLookup("Welche Materialien sind toxisch?")).toMatchObject({
      topic: "materials",
      hazard: "Toxic",
    });
    expect(directLookup("List all racks")).toMatchObject({
      topic: "map",
      kind: "rack",
    });
    for (const prompt of [
      "Who is qualified for F1 or F2?",
      "List racks that are NOT empty",
      "Increase M1 capacity to 350 kg",
      "Add a worker qualified for F1 and F2.",
      "Which racks have no height?",
    ])
      expect(directLookup(prompt)).toBeUndefined();
  });
});
