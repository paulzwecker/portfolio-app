import { describe, it, expect } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { netRequirements, procurementPlan } from "./procurement-plan";
import { parseProject } from "./storage";
import { codedSite } from "./project-model";
import { withoutAsset } from "./model";

describe("Procurement and shift settings", () => {
  it("uses only assigned stock, carries surplus and schedules whole containers ten days ahead", () => {
    const { site } = baselineV7Study();
    const material = {
      ...site.materials![0],
      id: "dry",
      quantity: 200,
      containersPerSlot: 2,
      materialType: "raw" as const,
    };
    site.materials = [material];
    const asset = site.assets[0];
    site.assets = [
      {
        ...asset,
        place: { materialId: "dry", material: "", occupied: 1, incoming: 100 },
      },
      {
        ...asset,
        id: "shared",
        place: {
          materialId: "dry",
          materialIds: ["dry", "other"],
          material: "",
          occupied: 10,
          incoming: 0,
        },
      },
    ];
    const lines = netRequirements(site, [
      { material, quantity: 40, need: 2880 },
      { material, quantity: 350, need: 0 },
      { material, quantity: 600, need: 1440 },
    ]);
    expect(lines[0]).toMatchObject({
      stock: 400,
      remaining: 50,
      containers: 0,
    });
    expect(lines[1]).toMatchObject({
      stock: 50,
      remaining: 50,
      containers: 3,
      slots: 2,
      arrival: -9 * 1440,
    });
    expect(lines[2]).toMatchObject({ stock: 50, remaining: 10, containers: 0 });
    expect(
      netRequirements(site, [
        {
          material: { ...material, materialType: "wip" },
          quantity: 1000,
          need: 0,
        },
      ]),
    ).toEqual([]);
  });
  it("uses the weekly recipe quantities for both paper sides and responds to a lead-time edit", () => {
    const { site, plan } = baselineV7Study();
    const first = procurementPlan(site, plan);
    expect(first.orders).toBe(25);
    expect(first.issues).toEqual([]);
    const paper = first.lines.filter((l) => l.material.id.startsWith("paper"));
    expect(new Set(paper.map((x) => x.material.id)).size).toBe(2);
    expect(paper.every((x) => x.arrival === x.need - 14400)).toBe(true);
    const m = paper[0].material;
    m.deliveryLeadDays = 5;
    const updated = procurementPlan(site, plan).lines.find(
      (l) => l.material.id === m.id,
    )!;
    expect(updated.arrival).toBe(updated.need - 7200);
  });
  it("keeps qualified assignments after coding and clears them for removed assets", () => {
    const { site } = baselineV7Study();
    const person = site.people.find((p) => p.skills.length)!;
    person.assignment = person.skills[0];
    const encoded = codedSite(site);
    expect(
      parseProject(JSON.stringify(encoded)).people.some(
        (p) => p.assignment === person.assignment,
      ),
    ).toBe(true);
    expect(
      withoutAsset(encoded, person.assignment).people.some((p) => p.assignment),
    ).toBe(false);
    person.assignment = "not-an-asset";
    expect(() => parseProject(JSON.stringify(site))).toThrow(
      /Assigned equipment/,
    );
  });
});
