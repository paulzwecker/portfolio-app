import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import {
  isProcessGraph,
  simulateProcess,
  validateProcess,
  type ProcessBlock,
  type ProcessGraph,
  type ProcessResult,
} from "./process-v7";

function block(id: string, values: Partial<ProcessBlock> = {}): ProcessBlock {
  return { id, name: id, kind: "activity", ...values };
}
function graph(
  blocks: ProcessBlock[],
  paths: [string, string, ("yes" | "no")?][] = [],
): ProcessGraph {
  return {
    blocks,
    groups: [],
    edges: paths.map(([from, to, when]) => ({ from, to, when })),
  };
}
function step(run: ProcessResult, id: string) {
  return run.steps.find((s) => s.blockId === id)!;
}

const site = campusSite();
const preparation = graph(
  [
    block("Start", { kind: "split" }),
    block("Holen", { people: 1, minutes: 5, priority: 10 }),
    block("Rezept", { kind: "decision", condition: "warm" }),
    block("Ofen", { minutes: 10, assetId: "O1" }),
    block("Direkt", { kind: "event" }),
    block("Rüsten", {
      assetId: "M1",
      times: [
        { people: 1, minutes: 12 },
        { people: 2, minutes: 8 },
      ],
    }),
    block("Fertig", { kind: "join" }),
  ],
  [
    ["Start", "Holen"],
    ["Start", "Rüsten"],
    ["Holen", "Rezept"],
    ["Rezept", "Ofen", "yes"],
    ["Rezept", "Direkt", "no"],
    ["Ofen", "Fertig"],
    ["Direkt", "Fertig"],
    ["Rüsten", "Fertig"],
  ],
);
preparation.resources = [{ id: "O1", name: "Ofen", capacity: 1 }];

describe("V7 · Rezept, Struktur und Personal", () => {
  it.each([
    [false, 1, 17],
    [false, 2, 12],
    [false, 3, 8],
    [true, 1, 17],
    [true, 2, 15],
    [true, 3, 15],
  ] as const)(
    "Vorwärmen %s, Besetzung %d → Mischstart %d",
    (warm, crewLimit, expected) => {
      const run = simulateProcess(site, preparation, { warm, crewLimit });
      expect(run.issues).toEqual([]);
      expect(run.complete).toBe(true);
      expect(run.duration).toBe(expected);
      expect(step(run, "Fertig").start).toBe(expected);
      expect(step(run, "Ofen").state).toBe(warm ? "done" : "skipped");
      expect(step(run, "Rüsten").wait).toBe(crewLimit === 1 ? 5 : 0);
      expect(step(run, "Rüsten").crew).toHaveLength(crewLimit === 3 ? 2 : 1);
      expect(run.personMinutes).toBe(crewLimit === 3 ? 21 : 17);
      expect(run.criticalPath.includes("Ofen")).toBe(warm && crewLimit > 1);
      expect(run.criticalPath.includes("Rüsten")).toBe(
        !warm || crewLimit === 1,
      );
    },
  );

  it("selects the fastest feasible matrix row and checks free crew at a decision", () => {
    const model = graph(
      [
        block("Binden", { people: 1, minutes: 20 }),
        block("Planung", { minutes: 2 }),
        block("Besetzung", { kind: "decision", condition: "crew", value: "2" }),
        block("Umrüsten", {
          times: [
            { people: 1, minutes: 10 },
            { people: 2, minutes: 7 },
            { people: 3, minutes: 9 },
          ],
        }),
        block("Allein", { people: 1, minutes: 30 }),
      ],
      [
        ["Planung", "Besetzung"],
        ["Besetzung", "Umrüsten", "yes"],
        ["Besetzung", "Allein", "no"],
      ],
    );
    const oneFree = simulateProcess(site, model, { crewLimit: 2 });
    expect(step(oneFree, "Besetzung").outcome).toBe("no");
    expect(oneFree.duration).toBe(32);
    const threeFree = simulateProcess(site, model, { crewLimit: 4 });
    expect(step(threeFree, "Besetzung").outcome).toBe("yes");
    expect(step(threeFree, "Umrüsten").crew).toHaveLength(2);
    expect(step(threeFree, "Umrüsten").end).toBe(9);
  });

  it("uses configured material and infers no new route when regrouping", () => {
    const plant = campusSite();
    plant.materials!.find((m) => m.id === "base")!.warm = 1;
    const run = simulateProcess(plant, preparation);
    expect(step(run, "Ofen").end).toBe(15);
    const regrouped = structuredClone(preparation);
    regrouped.groups = [
      { id: "a", name: "X" },
      { id: "b", name: "Y", parentId: "a" },
      { id: "c", name: "Z", parentId: "b" },
    ];
    regrouped.blocks[1].groupId = "c";
    regrouped.blocks[4].groupId = "a";
    expect(simulateProcess(plant, regrouped)).toEqual(run);
  });

  it("reserves each qualified worker once across simultaneous line tasks", () => {
    const model = graph([
      block("Wechsel", { assetId: "F1", minutes: 12, people: 2, priority: 10 }),
      block("F2", { assetId: "F2", minutes: 53, people: 2, priority: 10 }),
      block("Probe", { skillId: "F1", minutes: 5, people: 2 }),
    ]);
    const limited = simulateProcess(site, model, { shift: "Spät" });
    expect(step(limited, "Probe")).toMatchObject({
      start: 12,
      end: 17,
      wait: 12,
    });
    expect(step(limited, "Probe").reason).toContain("Qualifikation F1");
    expect(step(limited, "Probe").blockedBy).toContain("Wechsel");
    const extra = simulateProcess(site, model, {
      shift: "Spät",
      extraPeople: 2,
    });
    expect(step(extra, "Probe").start).toBe(0);
    expect(new Set(extra.steps.flatMap((s) => s.crew)).size).toBe(6);
    expect(extra.duration).toBe(limited.duration);
  });

  it("distinguishes a partial crew cap from missing skills and reserves real relief workers", () => {
    const model = graph([
      block("Mischen", { assetId: "M1", minutes: 5, people: 2 }),
      block("Film", { assetId: "F1", minutes: 9, people: 2 }),
    ]);
    const limited = simulateProcess(site, model, { crewLimit: 3 });
    expect(step(limited, "Film").reason).toContain("Personalgrenze");
    expect(step(limited, "Film").blockedBy).toEqual(["Mischen"]);
    expect(limited.criticalPath).toEqual(["Mischen", "Film"]);
    expect(limited.duration).toBe(14);
    const relief = simulateProcess(site, model, {
      crewLimit: 3,
      extraPeople: 1,
    });
    expect(step(relief, "Film").crew).toContain("Springer 1");
    expect(relief.duration).toBe(9);
  });

  it("explains an infeasible team and never starts unqualified people", () => {
    const run = simulateProcess(
      site,
      graph([block("F1", { assetId: "F1", people: 5, minutes: 3 })]),
    );
    expect(run.complete).toBe(false);
    expect(run.issues[0]).toContain("4 von 5");
    expect(run.steps[0].state).toBe("blocked");
    expect(run.personMinutes).toBe(0);
  });

  it("never treats a machine's nominal production speed as parallel capacity", () => {
    const model = graph([
      block("B", { assetId: "T1", minutes: 5 }),
      block("A", { assetId: "T1", minutes: 7, priority: 1 }),
      block("Transport", { assetId: "Wagen", minutes: 6 }),
      block("Probe", { assetId: "Wagen", minutes: 5 }),
    ]);
    model.resources = [{ id: "Wagen", name: "Wagen", capacity: 2 }];
    const run = simulateProcess(site, model, { crewLimit: 0 });
    expect(run.duration).toBe(12);
    expect(step(run, "B").start).toBe(7);
    expect(run.criticalPath).toEqual(["A", "B"]);
    expect(step(run, "Probe").wait).toBe(0);
  });
});

describe("V7 · Informations- und Materialfluss", () => {
  it("retains notifications and waits for both order and sample", () => {
    const model = graph(
      [
        block("Meldung", {
          kind: "message",
          signal: "Anforderung",
          minutes: 5,
        }),
        block("Planung", { kind: "wait", signal: "Anforderung", minutes: 10 }),
        block("Probe", {
          kind: "transport",
          from: "F1",
          to: "lab",
          minutes: 15,
        }),
        block("Messung", { assetId: "lab", minutes: 10 }),
      ],
      [
        ["Probe", "Messung"],
        ["Planung", "Messung"],
      ],
    );
    const run = simulateProcess(site, model);
    expect(step(run, "Planung")).toMatchObject({
      wait: 5,
      start: 5,
      end: 15,
      blockedBy: ["Meldung"],
    });
    expect(step(run, "Messung").start).toBe(15);
    model.blocks[0].minutes = 0;
    expect(simulateProcess(site, model).duration).toBe(25);
    model.blocks[0].minutes = 20;
    expect(simulateProcess(site, model).duration).toBe(40);
    model.blocks[0].signal = "Kopie";
    const blocked = simulateProcess(site, model);
    expect(blocked.complete).toBe(false);
    expect(step(blocked, "Planung").state).toBe("blocked");
    expect(step(blocked, "Messung").start).toBeUndefined();
    expect(
      simulateProcess(site, model, { signals: ["Anforderung"] }).complete,
    ).toBe(true);
  });

  it("keeps the last actual blocker after a signal was received", () => {
    const model = graph([
      block("Anforderung", { kind: "message", signal: "Labor", minutes: 2 }),
      block("Vorbelegt", { assetId: "M2", minutes: 8 }),
      block("Start", {
        kind: "wait",
        signal: "Labor",
        assetId: "M2",
        minutes: 1,
      }),
    ]);
    const run = simulateProcess(site, model);
    expect(step(run, "Start")).toMatchObject({
      start: 8,
      wait: 8,
      blockedBy: ["Vorbelegt"],
    });
    expect(run.criticalPath).toEqual(["Vorbelegt", "Start"]);
  });

  it("uses only one branch even when an inactive split fans out and rejoins", () => {
    const model = graph(
      [
        block("Befund", { kind: "decision", condition: "suspect" }),
        block("Verdacht", { kind: "split" }),
        block("Sperren", { minutes: 3 }),
        block("Nachprobe", { minutes: 10 }),
        block("Gut", { minutes: 5 }),
        block("Ende", { kind: "join" }),
      ],
      [
        ["Befund", "Verdacht", "yes"],
        ["Befund", "Gut", "no"],
        ["Verdacht", "Sperren"],
        ["Verdacht", "Nachprobe"],
        ["Gut", "Ende"],
        ["Sperren", "Ende"],
        ["Nachprobe", "Ende"],
      ],
    );
    const normal = simulateProcess(site, model);
    expect(normal.duration).toBe(5);
    expect(step(normal, "Nachprobe").state).toBe("skipped");
    expect(simulateProcess(site, model, { suspect: true }).duration).toBe(10);
  });

  it("does not pick up a roll before arrival or dispatch twice to the same full slot", () => {
    const plant = campusSite();
    const place = plant.assets.find((a) => a.id === "ABF1")!;
    place.capacity = 1;
    const materialId = place.place!.materialId;
    const toPlace = block("Eingang", {
      kind: "transport",
      from: "F1",
      to: "ABF1",
      materialId,
      minutes: 8,
    });
    const pickup = block("Abholung", {
      kind: "transport",
      from: "ABF1",
      to: "T1",
      materialId,
      minutes: 10,
    });
    const model = graph([toPlace, { ...toPlace, id: "zweite" }, pickup]);
    const run = simulateProcess(plant, model);
    expect(run.issues).toEqual([]);
    expect(step(run, "Abholung").start).toBe(8);
    expect(step(run, "Abholung").blockedBy).toEqual(["Eingang"]);
    expect(run.criticalPath).toEqual(["Eingang", "Abholung"]);
    expect(step(run, "zweite").start).toBe(8);
    expect(step(run, "zweite").reason).toContain("voll");
    expect(place.place!.occupied).toBe(0);
    place.place!.occupied = 1;
    expect(simulateProcess(plant, graph([toPlace])).complete).toBe(false);
    place.place!.occupied = 0;
    const mismatch = { ...pickup, materialId: place.place!.materialIds![1] };
    expect(simulateProcess(plant, graph([toPlace, mismatch])).complete).toBe(
      false,
    );
  });

  it("does not confiscate free workers while awaiting a machine", () => {
    const model = graph([
      block("Heizen", { assetId: "M1", minutes: 20 }),
      block("Entladen", { assetId: "M1", minutes: 5, people: 1 }),
      block("Andere Arbeit", { minutes: 8, people: 1 }),
    ]);
    const run = simulateProcess(site, model, { crewLimit: 1 });
    expect(step(run, "Andere Arbeit").start).toBe(0);
    expect(run.duration).toBe(25);
  });
});

describe("V7 · Zustandsautomaten", () => {
  it("waits inside a state while holding crew, then takes a product-specific exit", () => {
    const model = graph([
      block("Auftrag", { kind: "event", minutes: 10, signal: "Los" }),
      block("Prüfen", {
        minutes: 60,
        people: 1,
        states: [
          { id: "a", name: "Rüsten", minutes: 4, next: "b" },
          {
            id: "b",
            name: "Messung",
            minutes: 2,
            signal: "Los",
            condition: "product",
            value: site.products[0].id,
            next: "c",
          },
          { id: "c", name: "Sonderprüfung", minutes: 3 },
        ],
      }),
      block("Protokoll", { minutes: 1, people: 1 }),
    ]);
    const run = simulateProcess(site, model, { crewLimit: 1 });
    expect(step(run, "Prüfen")).toMatchObject({ wait: 6, start: 0, end: 15 });
    expect(step(run, "Protokoll").start).toBe(15);
    expect(run.criticalPath).toEqual(["Auftrag", "Prüfen", "Protokoll"]);
    expect(run.personMinutes).toBe(16);
    expect(run.events).toContainEqual(
      expect.objectContaining({ stateId: "b", at: 12, outcome: "yes" }),
    );
    expect(
      simulateProcess(site, model, { productId: site.products[1].id }).duration,
    ).toBe(12);
  });

  it("supports bounded rechecks and terminates instantaneous retry loops", () => {
    const model = graph([
      block("Labor", { kind: "message", signal: "Freigabe", minutes: 15 }),
      block("Prüfen", {
        states: [
          {
            id: "a",
            name: "Status",
            minutes: 5,
            condition: "signal",
            value: "Freigabe",
            otherwise: "a",
          },
        ],
      }),
    ]);
    const run = simulateProcess(site, model);
    expect(run.complete).toBe(true);
    expect(run.events.filter((e) => e.outcome === "no")).toHaveLength(2);
    model.blocks[1].states![0].minutes = 0;
    const loop = simulateProcess(site, model);
    expect(loop.complete).toBe(false);
    expect(loop.issues[0]).toContain("Grenze");
  });

  it("guards editable drafts at import and validates graph references before execution", () => {
    const partial = graph([
      block("Offen", { kind: "decision", condition: "crew", value: "2" }),
    ]);
    expect(isProcessGraph(partial)).toBe(true);
    expect(validateProcess(site, partial).join()).toContain("Pfad");
    expect(
      isProcessGraph({
        ...partial,
        groups: [{ id: "a", parentId: "a", name: "A" }],
      }),
    ).toBe(false);
    expect(isProcessGraph({ ...partial, blocks: [null] })).toBe(false);
    expect(isProcessGraph({ ...partial, blocks: Array(1) })).toBe(false);
    expect(isProcessGraph(graph([block("x", { minutes: -1 })]))).toBe(false);
    expect(isProcessGraph(graph([block("a"), block("a")]))).toBe(false);
    const cycle = graph(
      [block("a"), block("b")],
      [
        ["a", "b"],
        ["b", "a"],
      ],
    );
    expect(validateProcess(site, cycle).join()).toContain("Kreis");
    expect(
      simulateProcess(
        site,
        graph([block("gate", { kind: "join", people: 1 })]),
        { crewLimit: 0 },
      ).complete,
    ).toBe(false);
    expect(
      simulateProcess(site, graph([block("x", { assetId: "unknown" })]))
        .complete,
    ).toBe(false);
  });
});
