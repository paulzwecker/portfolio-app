import { describe, expect, it } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { cargoStockAt } from "./cargo-stock";
import { plannedPurchases } from "./material-needs";
import { parseProject } from "./storage";
import { defaultSupport } from "./support";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type ProcessBinding, type WeekPlan } from "./week-model";
import { compileProcesses, inspectProcess } from "./week-process";
import { weekExample, weekRoutes } from "./week-routes";

// The example prepares two of the three inputs in the site's 500 kg recipe.
// The additive still uses regular supply and may need its own heating.
function example(staged = false) {
  const sample = addTruckArrivals(
    weekExample(),
    { groups: [], blocks: [], edges: [] },
    undefined,
    undefined,
    staged ? "mixing" : "preparation",
  );
  if (typeof sample === "string") throw Error(sample);
  const { site, root, graph } = sample;
  site.workflows = [{ id: "prep", name: "Prepare ingredients", graph }];
  site.recipeVersion = 6;
  site.support = defaultSupport();
  site.support.supply.travel = 0;
  site.support.supply.returnMinutes = 0;
  site.support.rework.enabled = false;
  const route = weekRoutes(site).routes[0];
  const { mixer, mixRecipe } = route.upper;
  const supply = graph.blocks.filter((b) => b.cargoAction === "supply");
  const [a, b] = supply;
  const ingredients = supply.map((call) =>
    site.materials!.find((m) => m.id === call.materialId)!,
  );
  mixer.recipes = [
    {
      ...mixRecipe,
      ...(staged && {
        phases: [
          {
            name: "Add A",
            attendance: "manual" as const,
            people: 1,
            minutes: 10,
            charge: a.materialId,
          },
          {
            name: "Mix",
            attendance: "automatic" as const,
            people: 0,
            minutes: 40,
          },
          {
            name: "Add B",
            attendance: "manual" as const,
            people: 1,
            minutes: 5,
            charge: b.materialId,
          },
          {
            name: "Measure B",
            attendance: "manual" as const,
            people: 1,
            minutes: 5,
            check: { materialId: b.materialId!, shortfall: 2, topUpMinutes: 4 },
          },
        ],
      }),
      inputs: mixRecipe.inputs.map((row, i) =>
        ingredients[i]
          ? { ...row, materialId: ingredients[i].id, name: ingredients[i].name }
          : row,
      ),
    },
  ];
  const binding: ProcessBinding = {
    modelId: "prep",
    groupId: root,
    stage: "receiving",
    releaseId: "",
  };
  const links = inspectProcess(site, binding, route);
  expect(links.issues).toEqual([]);
  expect(links.exits.map((e) => e.name)).toEqual(
    staged ? ["Release A to mixer", "Release B to mixer"] : ["Mix batch"],
  );
  binding.releaseId = links.exits[0].id;
  const plan: WeekPlan = {
    campaign: 1,
    commitments: [],
    orders: [
      {
        id: "A",
        routeId: route.id,
        batches: 1,
        release: 0,
        priority: 1,
        due: WEEK,
        process: binding,
      },
    ],
  };
  const run = () =>
    simulateWeek(parseProject(JSON.stringify(site)), plan, standardWeek());
  const oven = graph.blocks.find((s) => s.cargoAction === "preheat")!;
  const weigh = graph.blocks.filter((s) => s.cargoAction === "weigh");
  const back = graph.blocks.find((s) => s.cargoAction === "return")!;
  return { site, graph, plan, run, oven, weigh, back, binding, a, b, mixer };
}

describe("Material preparation in a production week", () => {
  it("uses the actual oven once, waits for both weighings and returns the remainder independently", () => {
    const { site, plan, run, oven, weigh, back, a, b } = example();
    back.minutes = 180;
    const week = run();
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    const { result, releasedAt } = lot.process!;
    const step = (id: string) => result.steps.find((s) => s.blockId === id)!;
    expect(step(oven.id).end! - step(oven.id).start!).toBe(480);
    expect(step(oven.id).start).toBeLessThan(step(b.id).start!);
    expect(releasedAt).toBe(Math.max(...weigh.map((w) => step(w.id).end!)));
    expect(lot.start).toBe(releasedAt);
    expect(step(back.id).end).toBeGreaterThan(lot.start!);
    expect(week.support?.ovenLoads).toBe(0);
    const available = (at: number) =>
      cargoStockAt(result, at).reduce((sum, r) => sum + r.available, 0);
    expect(available(step(back.id).end! - 1)).toBe(0);
    expect(available(step(back.id).end!)).toBe(195);
    const purchases = plannedPurchases(site, [plan]).lines.map(
      (l) => l.material.id,
    );
    expect(purchases).not.toContain(a.materialId);
    expect(purchases).not.toContain(b.materialId);
    expect(purchases).toContain("add-c");
  });
  it("keeps the heated resin unconsumed when the second ingredient is still under inspection at cutoff", () => {
    const { graph, run, oven, weigh } = example();
    graph.blocks.find((b) => b.name === "Truck 2 · Arrival")!.minutes =
      WEEK - 60;
    const week = run();
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    const { result, releasedAt } = lot.process!;
    expect(result.steps.find((s) => s.blockId === oven.id)?.state).toBe("done");
    for (const w of weigh)
      expect(
        result.steps.find((s) => s.blockId === w.id)?.start,
      ).toBeUndefined();
    expect(result.stock?.some((event) => event.weighed)).toBe(false);
    expect(releasedAt).toBeUndefined();
    expect(lot.start).toBeUndefined();
  });
  it("prevents dispensing and keeps both materials in custody when the production check holds the batch", () => {
    const { graph, run, oven, weigh, binding } = example();
    const groupId = binding.groupId;
    graph.blocks.push(
      {
        id: "permit",
        groupId,
        name: "Permit weighing",
        kind: "decision",
        condition: "signal",
        value: "Weighing authorised",
      },
      { id: "held", groupId, name: "Await review", kind: "event", hold: true },
    );
    graph.edges.push(
      { from: oven.id, to: "permit", kind: "control" },
      { from: "permit", to: weigh[0].id, kind: "control", when: "yes" },
      { from: "permit", to: "held", kind: "control", when: "no" },
    );
    const week = run();
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    const { result, released } = lot.process!;
    expect(result.issues.join(" ")).toContain("Lot held by Await review");
    expect(result.stock?.some((event) => event.weighed)).toBe(false);
    expect(
      cargoStockAt(result).reduce(
        (sum, r) => sum + (r.remaining ?? r.actual),
        0,
      ),
    ).toBe(680);
    expect(released).toBe(false);
    expect(lot.start).toBeUndefined();
  });
  it("allows checks before the remaining input heats, without heating A twice", () => {
    const { site, plan, run } = example();
    site.materials!.find((m) => m.id === "add-c")!.warm = 1;
    site.workflows!.push({
      id: "check",
      name: "Additional preparation",
      graph: {
        groups: [],
        blocks: [
          {
            id: "check",
            name: "Prepare next ingredient",
            kind: "activity",
            minutes: 15,
          },
        ],
        edges: [],
      },
    });
    plan.orders[0].additionalProcesses = [
      { stage: "preparation", modelId: "check", releaseId: "check" },
    ];
    const week = run();
    expect(week.issues).toEqual([]);
    expect(week.support?.ovenLoads).toBe(1);
    expect(week.lots[0].start).toBe(
      week.lots[0].process!.releasedAt! + 15 + 10 + 60 + 10,
    );
  });
  it("does not book a return into a store already managed by a material balance", () => {
    const { site, plan, back, binding } = example();
    const store = site.assets.find((a) => a.id === "res")!;
    expect(store).toBeDefined();
    back.to = store.id;
    site.inventory = [
      {
        ...binding,
        groupId: binding.groupId!,
        locationId: store.id,
        materialId: "add-c",
        opening: 0,
        confirmed: [],
      },
    ];
    expect(compileProcesses(site, plan).issues.join(" ")).toContain(
      "managed inventory",
    );
  });
  it("rejects a missing preheat, a return as release, and a group ending before weighing", () => {
    const { site, plan, graph, oven, weigh, back, binding, a } = example();
    const issue = () => compileProcesses(site, plan).issues.join(" ");
    expect(issue()).toBe("");
    binding.releaseId = back.id;
    expect(issue()).toContain("Select a valid release step");
    binding.releaseId = inspectProcess(site, binding).exits[0].id;
    const group = weigh[0].groupId;
    delete weigh[0].groupId;
    expect(issue()).toContain("its preparation and its return");
    weigh[0].groupId = group;
    graph.blocks = graph.blocks.filter((s) => s !== oven);
    graph.edges = graph.edges.filter((e) => e.to !== oven.id);
    graph.edges.find((e) => e.from === oven.id)!.from = a.id;
    expect(issue()).toContain("Add preheating before weighing");
  });
});

describe("Weighed portions arrive at individual mixer phases", () => {
  it("carries a corrected dose into the actual resin packs, then cleans and releases", () => {
    const { site, mixer, run } = example(true);
    const recipe = mixer.recipes![0];
    const material = site.materials!.find((m) => m.id === "h1")!;
    material.packVariants = [
      { container: "Barrel", quantity: 80, containersPerSlot: 2 },
    ];
    delete recipe.packaging;
    recipe.filling = {
      container: "Barrel",
      minutesPerContainer: 4,
      minutesPerSlot: 2,
    };
    recipe.phases.push({ name: "Cleaning", minutes: 25 });
    const result = run();
    const [lot] = result.lots;
    expect(result.issues).toEqual([]);
    expect(lot.filling).toMatchObject({
      containers: 7,
      minutes: 36,
      lastKg: 20,
      cleanMinutes: 25,
    });
    const recheck = result.events.find((e) => e.mix?.kind === "recheck");
    expect(lot.batchEnd).toBe(recheck!.end);
    expect(lot.units[0].fill!.started!).toBeGreaterThanOrEqual(recheck!.end);
    expect(lot.units.map((u) => u.kg)).toEqual([160, 160, 160, 20]);
    expect(lot.mixerFree).toBe(lot.filling!.lastPickup! + 25);
    expect(lot.filmStart).toBeGreaterThan(lot.filling!.lastPickup!);
  });

  it("uses the first release, leaves the mixer occupied and adds the remainder only after the check", () => {
    const { graph, run, weigh, mixer, b } = example(true);
    graph.blocks.find((block) => block.name === "Truck 2 · Arrival")!.minutes =
      700;
    const week = run();
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    const end = (i: number) =>
      lot.process!.result.steps.find((s) => s.blockId === weigh[i].id)!.end!;
    expect(lot.start).toBe(end(0));
    const events = week.events.filter(
      (e) => e.assetId === mixer.id && e.lotId === lot.id,
    );
    const wait = events.filter((e) => e.waitingForCharge === b.materialId);
    expect(wait[0].start).toBe(end(0) + 50);
    expect(wait.at(-1)?.end).toBe(end(1));
    expect(wait.every((e) => !e.crew?.length)).toBe(true);
    expect(
      events.flatMap((e) => (e.mix ? [[e.mix.kind, e.mix.amount]] : [])),
    ).toEqual([
      ["charge", 405],
      ["charge", 78],
      ["check", 2],
      ["topUp", 2],
      ["recheck", 0],
    ]);
    expect(lot.batchEnd).toBe(end(1) + 19);
  });
  it("keeps a charged batch on the mixer if the next portion is missing", () => {
    const { graph, run, mixer, b } = example(true);
    graph.blocks.find((block) => block.name === "Truck 2 · Arrival")!.minutes =
      WEEK - 30;
    const week = run();
    expect(week.issues).toEqual([]);
    expect(week.lots[0].start).toBeDefined();
    expect(week.lots[0].batchEnd).toBeUndefined();
    const events = week.events.filter((e) => e.assetId === mixer.id);
    expect(events.some((e) => e.mix?.materialId === b.materialId)).toBe(false);
    expect(
      events.filter((e) => e.waitingForCharge === b.materialId).at(-1)?.end,
    ).toBe(WEEK);
  });
  it("requires the first material release and an addition per independent output", () => {
    const { site, plan, binding, mixer } = example(true);
    const exits = inspectProcess(site, binding).exits;
    const issues = () => compileProcesses(site, plan).issues.join(" ");
    binding.releaseId = exits[1].id;
    expect(issues()).toContain("first recipe addition");
    binding.releaseId = exits[0].id;
    mixer.recipes![0].phases.splice(2);
    expect(issues()).toContain("separately weighed ingredient");
  });
});
