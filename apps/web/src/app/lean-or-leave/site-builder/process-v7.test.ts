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
    block("Recipe", { kind: "decision", condition: "warm" }),
    block("Oven", { minutes: 10, assetId: "O1" }),
    block("Direct", { kind: "event" }),
    block("Setup", {
      assetId: "M1",
      times: [
        { people: 1, minutes: 12 },
        { people: 2, minutes: 8 },
      ],
    }),
    block("Complete", { kind: "join" }),
  ],
  [
    ["Start", "Holen"],
    ["Start", "Setup"],
    ["Holen", "Recipe"],
    ["Recipe", "Oven", "yes"],
    ["Recipe", "Direct", "no"],
    ["Oven", "Complete"],
    ["Direct", "Complete"],
    ["Setup", "Complete"],
  ],
);
preparation.resources = [{ id: "O1", name: "Oven", capacity: 1 }];

describe("V7 · Recipe, Struktur and People", () => {
  it.each([
    [false, 1, 17],
    [false, 2, 12],
    [false, 3, 8],
    [true, 1, 17],
    [true, 2, 15],
    [true, 3, 15],
  ] as const)(
    "Preheating %s, Shift %d → Mixing starts %d",
    (warm, crewLimit, expected) => {
      const run = simulateProcess(site, preparation, { warm, crewLimit });
      expect(run.issues).toEqual([]);
      expect(run.complete).toBe(true);
      expect(run.duration).toBe(expected);
      expect(step(run, "Complete").start).toBe(expected);
      expect(step(run, "Oven").state).toBe(warm ? "done" : "skipped");
      expect(step(run, "Setup").wait).toBe(crewLimit === 1 ? 5 : 0);
      expect(step(run, "Setup").crew).toHaveLength(crewLimit === 3 ? 2 : 1);
      expect(run.personMinutes).toBe(crewLimit === 3 ? 21 : 17);
      expect(run.criticalPath.includes("Oven")).toBe(warm && crewLimit > 1);
      expect(run.criticalPath.includes("Setup")).toBe(!warm || crewLimit === 1);
    },
  );

  it("uses the assigned operator at the selected machine and reserves them from other machines", () => {
    const plant = campusSite();
    const operator = {
      ...plant.people[0],
      skills: ["M1", "M2"],
      assignment: "M1",
    };
    const station = graph([
      block("Mix", { assetId: "M1", people: 1, minutes: 5 }),
    ]);
    plant.people = [{ ...plant.people[1], skills: ["M1"] }, operator];
    expect(step(simulateProcess(plant, station), "Mix").crew).toEqual([
      operator.id,
    ]);
    station.blocks[0].assetId = "M2";
    expect(simulateProcess(plant, station).complete).toBe(false);
    // A custom skill requirement cannot bypass an assignment to M1.
    plant.people = [operator];
    station.blocks[0].skillId = "M1";
    expect(simulateProcess(plant, station).complete).toBe(false);
  });

  it("selects the fastest feasible matrix row and checks free crew at a decision", () => {
    const model = graph(
      [
        block("Binden", { people: 1, minutes: 20 }),
        block("Planung", { minutes: 2 }),
        block("Shift", { kind: "decision", condition: "crew", value: "2" }),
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
        ["Planung", "Shift"],
        ["Shift", "Umrüsten", "yes"],
        ["Shift", "Allein", "no"],
      ],
    );
    const oneFree = simulateProcess(site, model, { crewLimit: 2 });
    expect(step(oneFree, "Shift").outcome).toBe("no");
    expect(oneFree.duration).toBe(32);
    const threeFree = simulateProcess(site, model, { crewLimit: 4 });
    expect(step(threeFree, "Shift").outcome).toBe("yes");
    expect(step(threeFree, "Umrüsten").crew).toHaveLength(2);
    expect(step(threeFree, "Umrüsten").end).toBe(9);
  });

  it("uses configured material and infers no new route when regrouping", () => {
    const plant = campusSite();
    plant.materials!.find((m) => m.id === "base")!.warm = 1;
    const run = simulateProcess(plant, preparation);
    expect(step(run, "Oven").end).toBe(15);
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
      block("Changeovers", {
        assetId: "F1",
        minutes: 12,
        people: 2,
        priority: 10,
      }),
      block("F2", { assetId: "F2", minutes: 53, people: 2, priority: 10 }),
      block("Sample", { skillId: "F1", minutes: 5, people: 2 }),
    ]);
    const limited = simulateProcess(site, model, { shift: "Spät" });
    expect(step(limited, "Sample")).toMatchObject({
      start: 12,
      end: 17,
      wait: 12,
    });
    expect(step(limited, "Sample").reason).toContain("Qualification F1");
    expect(step(limited, "Sample").blockedBy).toContain("Changeovers");
    const extra = simulateProcess(site, model, {
      shift: "Spät",
      extraPeople: 2,
    });
    expect(step(extra, "Sample").start).toBe(0);
    expect(new Set(extra.steps.flatMap((s) => s.crew)).size).toBe(6);
    expect(extra.duration).toBe(limited.duration);
  });

  it("distinguishes a partial crew cap from missing skills and reserves real relief workers", () => {
    const model = graph([
      block("Mischen", { assetId: "M1", minutes: 5, people: 2 }),
      block("Film", { assetId: "F1", minutes: 9, people: 2 }),
    ]);
    const limited = simulateProcess(site, model, { crewLimit: 3 });
    expect(step(limited, "Film").reason).toContain("Staffing limit");
    expect(step(limited, "Film").blockedBy).toEqual(["Mischen"]);
    expect(limited.criticalPath).toEqual(["Mischen", "Film"]);
    expect(limited.duration).toBe(14);
    const relief = simulateProcess(site, model, {
      crewLimit: 3,
      extraPeople: 1,
    });
    expect(step(relief, "Film").crew).toContain("Relief operator 1");
    expect(relief.duration).toBe(9);
  });

  it("explains an infeasible team and never starts unqualified people", () => {
    const run = simulateProcess(
      site,
      graph([block("F1", { assetId: "F1", people: 5, minutes: 3 })]),
    );
    expect(run.complete).toBe(false);
    expect(run.issues[0]).toContain("4 of 5");
    expect(run.steps[0].state).toBe("blocked");
    expect(run.personMinutes).toBe(0);
  });

  it("never treats a machine's nominal production speed as parallel capacity", () => {
    const model = graph([
      block("B", { assetId: "T1", minutes: 5 }),
      block("A", { assetId: "T1", minutes: 7, priority: 1 }),
      block("Transport", { assetId: "Wagen", minutes: 6 }),
      block("Sample", { assetId: "Wagen", minutes: 5 }),
    ]);
    model.resources = [{ id: "Wagen", name: "Wagen", capacity: 2 }];
    const run = simulateProcess(site, model, { crewLimit: 0 });
    expect(run.duration).toBe(12);
    expect(step(run, "B").start).toBe(7);
    expect(run.criticalPath).toEqual(["A", "B"]);
    expect(step(run, "Sample").wait).toBe(0);
  });
});

describe("V7 · Informations- and Material flow", () => {
  it("retains notifications and waits for both order and sample", () => {
    const model = graph(
      [
        block("Notification", {
          kind: "message",
          signal: "Request",
          minutes: 5,
        }),
        block("Planung", { kind: "wait", signal: "Request", minutes: 10 }),
        block("Sample", {
          kind: "transport",
          from: "F1",
          to: "lab",
          minutes: 15,
        }),
        block("Measurement", { assetId: "lab", minutes: 10 }),
      ],
      [
        ["Sample", "Measurement"],
        ["Planung", "Measurement"],
      ],
    );
    const run = simulateProcess(site, model);
    expect(step(run, "Planung")).toMatchObject({
      wait: 5,
      start: 5,
      end: 15,
      blockedBy: ["Notification"],
    });
    expect(step(run, "Measurement").start).toBe(15);
    model.blocks[0].minutes = 0;
    expect(simulateProcess(site, model).duration).toBe(25);
    model.blocks[0].minutes = 20;
    expect(simulateProcess(site, model).duration).toBe(40);
    model.blocks[0].signal = "Duplicate";
    const blocked = simulateProcess(site, model);
    expect(blocked.complete).toBe(false);
    expect(step(blocked, "Planung").state).toBe("blocked");
    expect(step(blocked, "Measurement").start).toBeUndefined();
    expect(
      simulateProcess(site, model, { signals: ["Request"] }).complete,
    ).toBe(true);
  });

  it("keeps the last actual blocker after a signal was received", () => {
    const model = graph([
      block("Request", { kind: "message", signal: "Lab", minutes: 2 }),
      block("Vorbelegt", { assetId: "M2", minutes: 8 }),
      block("Start", {
        kind: "wait",
        signal: "Lab",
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
        block("Suspect", { kind: "split" }),
        block("Sperren", { minutes: 3 }),
        block("Resample", { minutes: 10 }),
        block("Pass", { minutes: 5 }),
        block("End", { kind: "join" }),
      ],
      [
        ["Befund", "Suspect", "yes"],
        ["Befund", "Pass", "no"],
        ["Suspect", "Sperren"],
        ["Suspect", "Resample"],
        ["Pass", "End"],
        ["Sperren", "End"],
        ["Resample", "End"],
      ],
    );
    const normal = simulateProcess(site, model);
    expect(normal.duration).toBe(5);
    expect(step(normal, "Resample").state).toBe("skipped");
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
    const pickup = block("Pickup", {
      kind: "transport",
      from: "ABF1",
      to: "T1",
      materialId,
      minutes: 10,
    });
    const model = graph([toPlace, { ...toPlace, id: "zweite" }, pickup]);
    const run = simulateProcess(plant, model);
    expect(run.issues).toEqual([]);
    expect(step(run, "Pickup").start).toBe(8);
    expect(step(run, "Pickup").blockedBy).toEqual(["Eingang"]);
    expect(run.criticalPath).toEqual(["Eingang", "Pickup"]);
    expect(step(run, "zweite").start).toBe(8);
    expect(step(run, "zweite").reason).toContain("full");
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
      block("Unload", { assetId: "M1", minutes: 5, people: 1 }),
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
      block("Order", { kind: "event", minutes: 10, signal: "Los" }),
      block("Prüfen", {
        minutes: 60,
        people: 1,
        states: [
          { id: "a", name: "Setup", minutes: 4, next: "b" },
          {
            id: "b",
            name: "Measurement",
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
    expect(run.criticalPath).toEqual(["Order", "Prüfen", "Protokoll"]);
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
      block("Lab", { kind: "message", signal: "Release", minutes: 15 }),
      block("Prüfen", {
        states: [
          {
            id: "a",
            name: "Status",
            minutes: 5,
            condition: "signal",
            value: "Release",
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
    expect(loop.issues[0]).toContain("State transition limit reached");
  });

  it("guards editable drafts at import and validates graph references before execution", () => {
    const partial = graph([
      block("Open", { kind: "decision", condition: "crew", value: "2" }),
    ]);
    expect(isProcessGraph(partial)).toBe(true);
    expect(validateProcess(site, partial).join()).toContain(
      "one yes path and one no path",
    );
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
    expect(validateProcess(site, cycle).join()).toContain(
      "process contains a loop",
    );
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
