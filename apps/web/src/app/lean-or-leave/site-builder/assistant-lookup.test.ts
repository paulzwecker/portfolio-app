import { describe, it, expect, vi } from "vitest";
import {
  validLookup,
  type Lookup,
} from "@/app/api/lean-or-leave/lookup-contract";
import { directLookup, draftAnswer, savedAnswer } from "./assistant-lookup";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import type { Site } from "./model";
import { shiftTemplate } from "./shift-model";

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

describe("Full plant queries before sharing a model context", () => {
  const cases: Record<Lookup["topic"], [string, Partial<Lookup>][]> = {
    people: [
      [
        "Zeige die Lagermitarbeiter in der Spätschicht",
        { role: "warehouse", shift: "late" },
      ],
      [
        'Which lab workers are qualified for "DSC 2"?',
        { role: "lab", skills: ["dsc 2"] },
      ],
      [
        "Welche Lagermitarbeiter sind für V1 und V2 qualifiziert?",
        { role: "warehouse", skills: ["V1", "V2"] },
      ],
    ],
    equipment: [
      ["Wie viele Filmlinien haben wir?", { kind: "film" }],
      ["List all tape lines", { kind: "tape" }],
      ["Liste Umspuler", { kind: "rewinder" }],
      ["Show changeovers for M1", { search: "m1", exact: true }],
    ],
    map: [
      ["Zeige alle Labore", { kind: "lab" }],
      ["List all buffers", { kind: "buffer" }],
      ["Wie viele Gebäude gibt es?", { kind: "hall" }],
    ],
    materials: [
      ["List materials with a test plan", { kind: "tested" }],
      ["Liste Materialien ohne Prüfplan", { kind: "untested" }],
      ["Zeige den Prüfplan für Harz A", { search: "harz a", exact: true }],
      ["Liste Gefahrstoffe", { hazard: "any" }],
    ],
    vehicles: [
      ["Liste Fahrzeuge in Wartung", { kind: "maintenance" }],
      ["Show available transport vehicles", { kind: "available" }],
      ["Show vehicle Van 1", { search: "van 1", exact: true }],
    ],
    devices: [
      ["Zeige nicht verfügbare Laborgeräte", { kind: "unavailable" }],
      ["List all lab devices", { kind: null }],
    ],
    recipes: [
      ["Liste Rezepte für M1", { search: "m1", exact: true }],
      ["Show recipes", { kind: null }],
    ],
    shiftModels: [
      ["Zeige das Schichtmodell 24/7", { search: "24/7", exact: true }],
      ["How many shift models are there?", { kind: null }],
    ],
  };
  for (const [topic, questions] of Object.entries(cases)) {
    it.each(questions)(topic + " · %s", (message, filters) => {
      const q = directLookup(message);
      expect(q).toMatchObject({ topic, ...filters });
      expect(validLookup(q)).toBe(true);
    });
  }
  it("rejects personal names and mismatched or incomplete exact profile codes", () => {
    const operator = directLookup("Show skills for P001");
    expect(validLookup(operator)).toBe(true);
    for (const search of ["private name", "W001", "P00"])
      expect(validLookup({ ...operator, search })).toBe(false);
    expect(validLookup({ ...operator, search: "P00", exact: false })).toBe(
      true,
    );
  });

  it("rejects cross-topic and compound requests", () => {
    for (const [topic, kind] of [
      ["vehicles", "tested"],
      ["map", "available"],
      ["recipes", "hall"],
      ["shiftModels", "mixer"],
      ["materials", "unavailable"],
      ["__proto__", null],
    ])
      expect(validLookup({ ...directLookup("List racks"), topic, kind })).toBe(
        false,
      );
    for (const text of [
      "List available vehicles in maintenance",
      "List devices and remove D1",
      "Zeige Rezept für M1 und M2",
      "Show all warehouse workers in training",
      "List devices except D1",
    ])
      expect(directLookup(text)).toBeUndefined();
  });

  it("uses the current draft across nested domains and limits only after filtering", () => {
    const room = createAsset("cold", [], "room");
    const rack = createAsset("rack", [], "rack");
    const mixer = createAsset("mixer", [], "mixer");
    const site: Site = {
      ...emptySite(),
      assets: [
        { ...room, name: "Thaw", storage: { temperatureC: 2 } },
        {
          ...rack,
          storage: {
            parentId: room.id,
            layout: { bays: 2, levels: 2, slots: 2 },
            uses: [
              {
                level: 1,
                role: "kanban",
                place: {
                  material: "Resin",
                  materialId: "resin",
                  occupied: 0,
                  incoming: 0,
                },
              },
            ],
          },
        },
        {
          ...mixer,
          recipes: [
            {
              name: "Blend",
              productId: "p",
              stepId: "s",
              inputs: [
                { name: "Resin", materialId: "resin", amount: 40, unit: "kg" },
              ],
              phases: [{ name: "Mix", minutes: 100 }],
            },
          ],
        },
      ],
      materials: [
        {
          ...blankMaterial("resin"),
          name: "Resin",
          container: "Box",
          resinSystem: "RX",
          hazards: ["Toxic"],
          packVariants: [{ quantity: 160, container: "Drum", twoSigmaPct: 10 }],
        },
        { ...blankMaterial("other"), name: "Other" },
      ],
      vehicles: Array.from({ length: 25 }, (_, i) => ({
        id: "v" + i,
        name: "Van " + i,
        type: "van",
        slots: 2,
        status: i === 24 ? "maintenance" : "available",
      })),
      labDevices: [{ id: "device", name: "DSC 2", status: "available" }],
      shiftModels: [shiftTemplate("24/7", "model")],
    };
    const snapshot = structuredClone(site);
    expect(draftAnswer(site, "Zeige Regale in Thaw")).toContain("R1");
    expect(draftAnswer(site, "Show rack R1")).toContain("2 °C");
    expect(draftAnswer(site, "Liste Kanbanplätze")).toContain(
      "R1 · L1 · 4 slots · Shared · Resin",
    );
    expect(draftAnswer(site, "Zeige Platz B1L1S1 in R1")).toContain(
      "R1 · kanban · 2 °C · Resin",
    );
    expect(draftAnswer(site, "Show slot B1L2S1 in R1")).toContain(
      "R1 · random · 2 °C",
    );
    expect(draftAnswer(site, "Show slot B1L5S1 in R1")).toContain(
      "Check the rack",
    );
    expect(draftAnswer(site, "Liste Kanbanregale")).toContain("0 Treffer");
    expect(draftAnswer(site, "Zeige Verwendungen von Resin")).toContain(
      "M1 · Blend",
    );
    expect(draftAnswer(site, "Liste Rezepte für M1")).toContain(
      "Blend · Resin 40 kg · Mix 100 min",
    );
    expect(draftAnswer(site, "Show packs for Resin")).toContain(
      "P2 Drum · 160 kg · ±10% at 2σ",
    );
    expect(draftAnswer(site, "Liste Gefahrstoffe")).not.toContain("Other");
    expect(draftAnswer(site, "Draft: List vehicles")).toContain(
      "First 12 of 25",
    );
    expect(
      draftAnswer(site, "Im Entwurf: Liste Fahrzeuge in Wartung"),
    ).toContain("Van 24");
    expect(draftAnswer(site, "Show available devices")).toContain("DSC 2");
    expect(draftAnswer(site, "Show shift model 24/7")).toContain("4 teams");
    expect(draftAnswer(site, "Zeige Pausenregeln")).toContain("Regular");
    expect(
      draftAnswer(site, "Zeige Regale in Thaw und lösche sie"),
    ).toBeUndefined();
    expect(site).toEqual(snapshot);
  });

  it("never substitutes private names, rotating shifts or training for a fixed qualified profile", () => {
    const mixer = createAsset("mixer", [], "m");
    const profile = {
      id: "private",
      name: "Sensitive",
      shift: "Früh" as const,
      skills: ["m"],
    };
    const site: Site = {
      ...emptySite(),
      assets: [mixer],
      shiftModels: [shiftTemplate("24/7", "pattern")],
      people: [
        profile,
        { ...profile, id: "P002", training: ["m"], skills: [] },
        { ...profile, id: "P003", rotation: { modelId: "pattern", team: 0 } },
      ],
    };
    const ask = () =>
      draftAnswer(site, "Who is qualified for M1 in the early shift?");
    expect(ask()).toContain("1 match\nP001");
    expect(ask()).not.toMatch(/private|Sensitive|P002|P003/);
    site.assets.push({ ...mixer, id: "m2" });
    expect(ask()).toContain("Which resource");
    expect(draftAnswer(site, "Show mixer M1")).toContain("Which one");
  });

  it("keeps an explicit local read separate from a dirty, failed or mismatched saved lookup", async () => {
    const plant = { id: crypto.randomUUID(), revision: 3, dirty: false };
    const signal = new AbortController().signal;
    const message = "Liste Fahrzeuge in Wartung";
    const filter = directLookup(message)!;
    expect(directLookup("Im Entwurf: " + message)).toBeUndefined();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    try {
      await expect(
        savedAnswer({ ...plant, dirty: true }, filter, message, signal),
      ).rejects.toThrow("unsaved");
      expect(fetch).not.toHaveBeenCalled();
      fetch.mockResolvedValueOnce(new Response("", { status: 409 }));
      await expect(savedAnswer(plant, filter, message, signal)).rejects.toThrow(
        "newer revision",
      );
      const data = { revision: 2, topic: "vehicles", total: 1, rows: ["V1"] };
      fetch.mockResolvedValueOnce(Response.json(data));
      await expect(savedAnswer(plant, filter, message, signal)).rejects.toThrow(
        "verified",
      );
      fetch.mockResolvedValueOnce(Response.json({ ...data, revision: 3 }));
      expect(await savedAnswer(plant, filter, message, signal)).toContain(
        "Gespeichert · R3 · vehicles · maintenance",
      );
      expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
        ...filter,
        project_id: plant.id,
        revision: 3,
        limit: 12,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Exact and partial record selection on both read paths", () => {
  it("keeps literal search, exact-first ordering and the same record summary", async () => {
    const site: Site = {
      ...emptySite(),
      vehicles: ["V10", "V12", "V1", "V%_"].map((name) => ({
        name,
        id: "sensitive-" + name,
        status: "maintenance",
        type: "van",
        slots: 2,
        payloadKg: 750,
        refrigerated: true,
      })),
    };
    const exact = "Zeige Fahrzeug V1";
    const partial = "Liste Fahrzeuge in Wartung mit „V1“ im Namen";
    expect(directLookup(exact)).toMatchObject({ exact: true, search: "v1" });
    expect(directLookup(partial)).toMatchObject({
      exact: false,
      search: "v1",
      kind: "maintenance",
    });
    expect(draftAnswer(site, exact)).toContain("1 Treffer");
    expect(draftAnswer(site, exact)).not.toContain("V10");
    expect(draftAnswer(site, 'List vehicles containing "%_"')).toContain(
      "1 match\nV%_",
    );
    expect(
      draftAnswer(site, "Liste Lagermitarbeiter mit „Peter“ im Namen"),
    ).toBeUndefined();
    const local = draftAnswer(site, partial)!;
    expect(local).not.toContain("sensitive");
    expect(local).toContain("3 Treffer\nV1 · van");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          revision: 7,
          topic: "vehicles",
          total: 3,
          rows: ["V1", "V10", "V12"].map(
            (name) =>
              name +
              " · van · maintenance · 2 slots · 750 kg payload · refrigerated",
          ),
        }),
      ),
    );
    try {
      const stored = await savedAnswer(
        { id: crypto.randomUUID(), revision: 7, dirty: false },
        directLookup(partial)!,
        partial,
        new AbortController().signal,
      );
      expect(stored).toEqual(
        local.replace("Aktueller Entwurf", "Gespeichert · R7"),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("keeps private notes and references out of displayed data and identifies BOM totals", () => {
    const film = createAsset("film", [], "private-id");
    const recipe = {
      name: "Top film",
      productId: "private-product",
      stepId: "private-step",
      notes: "private-note",
      inputs: [
        {
          name: "Resin",
          materialId: "private-link",
          amount: 25,
          unit: "kg",
          basis: "m2" as const,
        },
      ],
      phases: [{ name: "Production", minutes: 5 }],
    };
    const site = { ...emptySite(), assets: [{ ...film, recipes: [recipe] }] };
    const response = draftAnswer(site, "Show recipes for F1");
    expect(response).toContain("25 kg per run (m2 basis)");
    expect(response).not.toContain("private");
  });
});

it("queries modern base roles and legacy handoff objects together", () => {
  const site: Site = {
    ...emptySite(),
    assets: [
      { ...createAsset("buffer", [], "new"), storage: { mode: "outbound" } },
      createAsset("outbound", [], "legacy"),
      { ...createAsset("rack", [], "kanban"), storage: { mode: "kanban" } },
    ],
  };
  expect(draftAnswer(site, "Liste Kanbanregale")).toContain("1 Treffer");
  expect(draftAnswer(site, "List pickup points")).toContain("2 matches");
  expect(draftAnswer(site, "List delivery points")).toContain("0 matches");
});
