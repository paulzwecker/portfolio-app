import { campusSite } from "../../lean-or-leave/site-builder/campus";
import {
  simulateProcess,
  type ProcessGraph,
} from "../../lean-or-leave/site-builder/process-v7";

// Keep the illustrative preparation short. Both routes continue through the
// same M1 cycle so the visitor can isolate the cost of the optional oven step.
export function mixerSchedules() {
  const site = campusSite();
  const mixer = site.assets.find((a) => a.id === "M1")!;
  const recipe = mixer.recipes!.find((r) => r.productId === "h1-a-c")!;
  const [dose, blend, fill, clean] = recipe.phases;
  const crew = [1, 2, 3];
  site.people = crew.map((n) => ({
    id: String(n),
    name: "Operator " + n,
    shift: "Früh",
    skills: ["M1"],
  }));
  const graph: ProcessGraph = {
    groups: [],
    resources: [{ id: "oven", name: "Oven", capacity: 1 }],
    blocks: [
      {
        id: "fetch",
        name: "Fetch material",
        kind: "activity",
        people: 1,
        minutes: 5,
        priority: 1,
      },
      { id: "route", name: "Preheat?", kind: "decision", condition: "warm" },
      {
        id: "heat",
        name: "Preheat",
        kind: "activity",
        assetId: "oven",
        minutes: 10,
      },
      {
        id: "setup",
        name: "Set up M1",
        kind: "activity",
        assetId: "M1",
        times: [
          { people: 1, minutes: 12 },
          { people: 2, minutes: 8 },
        ],
      },
      {
        id: "dose",
        name: "Dispense",
        kind: "activity",
        assetId: "M1",
        people: 1,
        minutes: dose.minutes,
      },
      {
        id: "blend",
        name: "Blend",
        kind: "activity",
        assetId: "M1",
        minutes: blend.minutes,
      },
      {
        id: "fill",
        name: "Fill containers",
        kind: "activity",
        assetId: "M1",
        people: 1,
        minutes: fill.minutes,
      },
      {
        id: "clean",
        name: "Clean M1",
        kind: "activity",
        assetId: "M1",
        people: 1,
        minutes: clean.minutes,
      },
    ],
    edges: [
      { from: "fetch", to: "route" },
      { from: "route", to: "heat", when: "yes" },
      { from: "route", to: "dose", when: "no" },
      { from: "heat", to: "dose" },
      { from: "setup", to: "dose" },
      { from: "dose", to: "blend" },
      { from: "blend", to: "fill" },
      { from: "fill", to: "clean" },
    ],
  };

  function run(warm: boolean, crewLimit: number) {
    const result = simulateProcess(site, graph, { warm, crewLimit });
    if (!result.complete) throw Error("Incomplete M1 demonstration");
    const steps = new Map(result.steps.map((s) => [s.blockId, s]));
    function row(id: string) {
      const step = steps.get(id)!;
      return {
        label: graph.blocks.find((b) => b.id === id)!.name,
        crew: step.crew,
        start: step.start!,
        end: step.end!,
      };
    }
    return {
      fetch: row("fetch"),
      heat: warm ? row("heat") : null,
      setup: row("setup"),
      dose: row("dose"),
      blend: row("blend"),
      fill: row("fill"),
      clean: row("clean"),
    };
  }
  return {
    direct: crew.map((n) => run(false, n)),
    oven: crew.map((n) => run(true, n)),
  };
}

export type MixerSchedules = ReturnType<typeof mixerSchedules>;
