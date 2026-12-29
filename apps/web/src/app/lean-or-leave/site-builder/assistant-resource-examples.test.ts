import { describe, it, expect } from "vitest";
import { previewResources } from "./assistant-resource-examples";
import { previewReply } from "./assistant-local";
import { assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  reviseProposals,
  sharedTargets,
  type Proposal,
} from "./assistant-review";
import { conversationStarters } from "./assistant-starters";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import type { Site } from "./model";
import { exampleResources } from "./resource-example";
import { departmentStaff } from "./department-staff";
import { rosterCoverage } from "./team-coverage";

function plant(): Site {
  return {
    ...emptySite(),
    ...exampleResources(),
    assets: [
      { ...createAsset("lab", [], "lab"), name: "Test lab" },
      { ...createAsset("mixer", [], "m1"), name: "M1" },
    ],
  };
}

function ask(
  site: Site,
  message: string,
  previous: Proposal[] = [],
  focus?: string,
) {
  return previewReply({
    message,
    history: [],
    context: "People / Warehouse",
    targets: sharedTargets(
      assistantTargets(site),
      previous,
      undefined,
      undefined,
      "Warehouse",
    ),
    focus,
  });
}
function turn(
  site: Site,
  message: string,
  previous: Proposal[] = [],
  focus?: string,
) {
  const { changes, questions } = ask(site, message, previous, focus);
  expect(questions, message).toEqual([]);
  expect(changes.length, message).toBeGreaterThan(0);
  return reviseProposals(site, assistantTargets(site), previous, changes);
}
function apply(site: Site, message: string) {
  return acceptChanges(site, turn(site, message));
}
function starters(site: Site, page: string, preview = true) {
  const targets = sharedTargets(
    assistantTargets(site),
    [],
    undefined,
    undefined,
    page,
  );
  return conversationStarters(
    site,
    targets,
    undefined,
    preview,
    "People",
    page,
  );
}

describe("People requests in the disconnected assistant", () => {
  it.each([
    "Return Forklift 01 to service and assign W001 to it.",
    "Setze Forklift 01 auf verfügbar und teile W001 dafür ein.",
  ])("reviews availability and a trained driver together: %s", (message) => {
    const site = plant();
    const batch = turn(site, message);
    expect(batch.map((p) => p.source.id)).toEqual([
      "vehicle:lift",
      "warehouse:W001",
    ]);
    expect(site.vehicles![2].status).toBe("maintenance");
    expect(site.teams!.Warehouse![0].assignment).toBe("train");
    const result = acceptChanges(site, batch);
    expect(result.vehicles![2].status).toBe("available");
    expect(result.teams!.Warehouse![0]).toMatchObject({
      assignment: "lift",
      skills: ["train", "lift"],
    });
    expect(
      rosterCoverage(result, "Warehouse").coverage[0].gaps.map(
        (g) => g.station.name,
      ),
    ).toEqual(["Tugger 01"]);
  });

  it("revises vehicle details in the same proposal, then edits or removes a vehicle by name", () => {
    let site = plant();
    let pending = turn(
      site,
      "Erstelle einen Gabelstapler Lift 02 mit 2 Plätzen.",
    );
    for (const text of ["1500 kg", "7,5 km/h", "refrigerated", "in Wartung"])
      pending = turn(site, text, pending, pending[0].source.id);
    site = acceptChanges(site, pending);
    expect(site.vehicles!.at(-1)).toMatchObject({
      name: "Lift 02",
      type: "forklift",
      slots: 2,
      payloadKg: 1500,
      speedKmh: 7.5,
      refrigerated: true,
      status: "maintenance",
    });
    for (const instruction of [
      "Rename Lift 02 to Supply truck.",
      "Set Supply truck to truck.",
      "Set Supply truck to 4 slots.",
      "Set Supply truck to no payload.",
      "Set Supply truck to no speed.",
      "Set Supply truck to not refrigerated.",
    ])
      site = apply(site, instruction);
    const truck = site.vehicles!.at(-1)!;
    expect(truck).toMatchObject({
      name: "Supply truck",
      type: "truck",
      slots: 4,
    });
    expect(truck.payloadKg).toBeUndefined();
    expect(truck.speedKmh).toBeUndefined();
    expect(truck.refrigerated).toBeFalsy();
    expect(apply(site, "Remove Supply truck.").vehicles).toHaveLength(3);
  });

  it("links devices only to existing lab rooms and clears the link on request", () => {
    let site = apply(plant(), "Add lab device Bench C in Test lab.");
    expect(site.labDevices!.at(-1)).toMatchObject({
      name: "Bench C",
      labId: "lab",
      status: "available",
    });
    site = apply(site, "Setze Bench C in Wartung.");
    expect(site.labDevices!.at(-1)!.status).toBe("maintenance");
    site = apply(site, "Set Bench C to no lab.");
    expect(site.labDevices!.at(-1)!.labId).toBeUndefined();
    expect(ask(site, "Assign Bench C to M1.").changes).toEqual([]);
    site = apply(site, "Assign Bench C to Test lab.");
    expect(site.labDevices!.at(-1)!.labId).toBe("lab");
    expect(apply(site, "Lösche Bench C.").labDevices).toHaveLength(2);
  });

  it.each([
    ["Warehouse", "W002", "Forklift 01", "lift", "shuttle"],
    ["Lab", "L002", "Test bench A", "bench-a", "bench-b"],
  ] as const)(
    "preserves the rest of the %s skills matrix",
    (team, code, name, id, old) => {
      let site = plant();
      const read = () => site.teams![team]!.find((p) => p.id === code)!;
      expect(
        ask(site, "Assign " + code + " to " + name).questions[0],
      ).toContain("Qualify and assign");
      site = apply(site, "Qualifiziere " + code + " für " + name);
      expect(read().skills).toEqual([old, id]);
      expect(read().assignment).toBe(old);
      site = apply(site, "Assign " + code + " to " + name);
      expect(read().assignment).toBe(id);
      site = apply(site, "Unassign " + code);
      expect(read().skills).toEqual([old, id]);
      expect(read().assignment).toBeUndefined();
      site = apply(site, "Qualify and assign " + code + " to " + name);
      site = apply(site, "Revoke " + code + " for " + name);
      expect(read().skills).toEqual([old]);
      expect(read().assignment).toBeUndefined();
      site = apply(site, "Move " + code + " to night shift");
      expect(read().shift).toBe("Nacht");
      site = apply(site, "Remove " + code);
      expect(read()).toBeUndefined();
    },
  );

  it.each([
    [
      "Warehouse",
      "Add a warehouse worker on early shift for Tugger 01.",
      "train",
    ],
    [
      "Lab",
      "Erstelle eine Labormitarbeiterin für die Frühschicht für Test bench B.",
      "bench-b",
    ],
  ] as const)(
    "edits the shift of a new %s profile in Discuss",
    (team, instruction, id) => {
      const site = plant();
      const pending = turn(site, instruction);
      const changed = turn(site, "Spätschicht", pending, pending[0].source.id);
      const next = acceptChanges(site, changed);
      expect(next.teams![team]![0]).toMatchObject({
        shift: "Spät",
        assignment: id,
        skills: [id],
      });
      expect(departmentStaff(next)[team].Spät).toBe(3);
    },
  );

  it("changes a shift in Discuss without dropping a pending assignment", () => {
    const site = plant();
    const pending = turn(site, "Qualify and assign W002 to Tugger 01.");
    const revised = turn(site, "Late shift", pending, pending[0].source.id);
    expect(acceptChanges(site, revised).teams!.Warehouse![1]).toMatchObject({
      shift: "Spät",
      assignment: "train",
      skills: ["shuttle", "train"],
    });
  });
  it("can edit production profiles too", () => {
    let site = apply(plant(), "Add an operator on early shift for M1.");
    expect(site.people[0]).toMatchObject({ assignment: "m1" });
    site = apply(site, "Revoke P001 for M1.");
    expect(site.people[0].skills).toEqual([]);
    expect(apply(site, "Remove P001.").people).toEqual([]);
  });

  it("uses the current planned positions, then edits the roster instead of stale totals", () => {
    let site = apply(emptySite(), "Setze Lager Nachtschicht auf 4.");
    const conversion = starters(site, "Warehouse · Night shift").find(
      (s) => s.title === "Create profiles",
    )!;
    site = apply(site, conversion.message);
    expect(
      site.teams!.Warehouse!.filter((p) => p.shift === "Nacht"),
    ).toHaveLength(4);
    expect(ask(site, "Set Warehouse night shift to 5.").changes).toEqual([]);
    site = apply(site, "Übernimm Laborprofile.");
    expect(site.teams!.Lab).toHaveLength(6);
    expect(ask(site, "Übernimm Laborprofile.").changes).toEqual([]);
  });

  it("asks instead of guessing at missing, mismatched and ambiguous references", () => {
    const site = plant();
    site.labDevices!.push({
      id: "also",
      name: "Forklift 01",
      status: "maintenance",
    });
    for (const command of [
      "Remove Forklift 01",
      "Set Forklift 01 to available",
      "Return Forklift 01 to service and assign W001 to it.",
      "Qualify L002 for Tugger 01",
      "Assign W001 to Test bench B",
      "Add lab device Bench C in M1",
      "Remove W099",
    ]) {
      const response = ask(site, command);
      expect(response.questions.length, command).toBeGreaterThan(0);
      expect(response.changes).toEqual([]);
    }
  });

  it("offers executable suggestions for real gaps without leaking plant names in connected prompts", () => {
    let site = plant();
    const action = starters(site, "Transport vehicles").find(
      (s) => s.title === "Return to service",
    )!;
    site = apply(site, action.message);
    expect(
      starters(site, "Transport vehicles").some(
        (s) => s.title === action.title,
      ),
    ).toBe(false);
    const worker = starters(site, "Warehouse · Late shift").find(
      (s) => s.title === "Add shift cover",
    )!;
    expect(worker.detail).toContain("Forklift 01");
    const covered = apply(site, worker.message);
    expect(rosterCoverage(covered, "Warehouse").coverage[1].gaps).toHaveLength(
      0,
    );
    site = apply(site, "Unassign L001.");
    const cover = starters(site, "Lab · Early shift").find(
      (s) => s.title === "Confirm assignment",
    )!;
    expect(apply(site, cover.message).teams!.Lab![0].assignment).toBe(
      "bench-a",
    );
    for (const area of [
      "Lab · Early shift",
      "Warehouse · Late shift",
      "Lab equipment",
      "Transport vehicles",
      "Production · Night shift",
    ]) {
      for (const row of starters(site, area, false))
        expect(row.message).not.toMatch(/Forklift 01|Test bench A|L001|M1/);
      for (const row of starters(site, area).filter((r) => r.kind !== "guide"))
        expect(apply(site, row.message)).not.toEqual(site);
    }
  });
});

describe("Explicit catalogue requests in the disconnected assistant", () => {
  function inventory(): Site {
    return {
      ...emptySite(),
      assets: [{ ...createAsset("rack", [], "r1"), name: "R1" }],
      materials: [
        { ...blankMaterial("base"), name: "Base resin", container: "Drum" },
      ],
    };
  }
  it("uses the material editor's hazard labels and loaded dimensions", () => {
    let site = apply(
      inventory(),
      "Set Base resin hazards to Toxic, Water hazardous.",
    );
    expect(site.materials![0].hazards).toEqual(["Toxic", "Water hazardous"]);
    expect(
      ask(site, "Set Base resin hazards to Toxic, Unknown.").changes,
    ).toEqual([]);
    site = apply(
      site,
      "Setze Base resin Eigenschaften auf ätzend und umweltgefährdend.",
    );
    expect(site.materials![0].hazards).toEqual([
      "Corrosive",
      "Environmental hazard",
    ]);
    site = apply(
      site,
      "Set Base resin carrier to IBC, 1200 × 1000 × 1150 mm, 1300 kg.",
    );
    expect(site.materials![0].carrier).toEqual({
      kind: "ibc",
      widthMm: 1200,
      depthMm: 1000,
      heightMm: 1150,
      grossKg: 1300,
    });
    site = apply(site, "Set Base resin hazards to none.");
    expect(site.materials![0].hazards).toEqual([]);
  });
  it("uses real rack dimensions and checks the named location", () => {
    let site = apply(
      inventory(),
      "Set rack R1 to 3 bays, 4 levels, 2 slots per level.",
    );
    expect(site.assets[0].storage!.layout).toEqual({
      bays: 3,
      levels: 4,
      slots: 2,
    });
    site = apply(
      site,
      "Setze Regal R1 auf 3 Felder, 2 Ebenen, 2 Plätze je Ebene.",
    );
    expect(site.assets[0].capacity).toBe(12);
    expect(
      ask(plant(), "Set rack Test lab to 3 bays, 4 levels, 2 slots per level.")
        .changes,
    ).toEqual([]);
    expect(
      ask(site, "Set rack R1 to 1000 bays, 1000 levels, 2 slots per level.")
        .changes,
    ).toEqual([]);
  });
  it("requires a unique shared target for removal or renaming", () => {
    let site = apply(inventory(), "Rename Base resin to R1.");
    expect(ask(site, "Remove R1").changes).toEqual([]);
    expect(ask(site, "Rename R1 to R2").changes).toEqual([]);
    site = apply(site, "Remove material R1.");
    expect(site.materials ?? []).toHaveLength(0);
    site = apply(site, "Benenne R1 in R2 um.");
    expect(site.assets[0].name).toBe("R2");
    site = apply(site, "Lösche R2.");
    expect(site.assets).toHaveLength(0);
    expect(apply(plant(), "Remove M1.").assets.map((a) => a.name)).toEqual([
      "Test lab",
    ]);
  });
});

describe("Production breaks in the local preview", () => {
  const policy = {
    id: "breaks:policy",
    kind: "object" as const,
    label: "Break policy",
    current: "Fixed",
    impact: "Shift settings",
    unit: "",
  };
  it.each([
    [
      "Enable staggered breaks with 5 minutes handover",
      { enabled: "yes", mode: "staggered", handoverMinutes: "5" },
    ],
    [
      "Aktiviere gestaffelte Pausen mit 5 Minuten Übergabe",
      { enabled: "yes", mode: "staggered", handoverMinutes: "5" },
    ],
    ["Set handover to 6 minutes", { handoverMinutes: "6" }],
    ["Setze die Übergabezeit auf 0 Minuten", { handoverMinutes: "0" }],
    ["Disable breaks", { enabled: "no" }],
    ["Deaktiviere Pausen", { enabled: "no" }],
  ] as const)(
    "proposes just the requested settings for %s",
    (request, fields) => {
      expect(previewResources(request, [policy])?.changes).toEqual([
        expect.objectContaining({
          id: policy.id,
          fields: Object.entries(fields).map(([key, value]) => ({
            key,
            value,
          })),
          assumption: false,
        }),
      ]);
    },
  );
  it("checks bounds, target visibility and discussion focus", () => {
    expect(
      previewResources("Set handover to 481 minutes", [policy])?.changes,
    ).toEqual([]);
    expect(previewResources("Disable breaks", [])?.changes).toEqual([]);
    expect(
      previewResources("Disable breaks", [policy], "vehicle:x"),
    ).toBeUndefined();
    const pending = JSON.stringify({ enabled: "yes", mode: "adaptive" });
    expect(
      previewResources("480 minutes", [{ ...policy, pending }], policy.id)
        ?.changes,
    ).toMatchObject([
      {
        fields: [
          { key: "enabled", value: "yes" },
          { key: "mode", value: "adaptive" },
          { key: "handoverMinutes", value: "480" },
        ],
      },
    ]);
  });
});

it("pins a trainee without making them qualified and allows later promotion", () => {
  const site = apply(plant(), "Train and assign W002 to Forklift 01");
  const person = site.teams!.Warehouse!.find((p) => p.id === "W002")!;
  expect(person.training).toEqual(["lift"]);
  expect(person.assignment).toBe("lift");
  expect(person.skills).toEqual(["shuttle"]);
  const next = apply(site, "Qualify W002 for Forklift 01");
  const ready = next.teams!.Warehouse!.find((p) => p.id === "W002")!;
  expect(ready.training).toBeUndefined();
  expect(ready.skills).toEqual(["shuttle", "lift"]);
  expect(ready.assignment).toBe("lift");
  expect(
    apply(site, "Erstelle einen Handstapler Test mit 2 Plätzen").vehicles?.at(
      -1,
    )?.type,
  ).toBe("walkieStacker");
  expect(
    apply(site, "Add a transport van V5 with 2 slots").vehicles?.at(-1)?.type,
  ).toBe("van");
});
