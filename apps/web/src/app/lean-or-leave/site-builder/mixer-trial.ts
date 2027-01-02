import { scrapKg } from "./web-scrap";
import { fillingMaterial, fillingPlan } from "./resin-filling";
import { createAsset, emptySite } from "./example";
import { mixingIssue } from "./mixing-program";
import type { Recipe, Site } from "./model";
import { holdsLot } from "./process-ports";
import type { ProcessGraph, ProcessResult } from "./process-v7";
import { chargeReadyAt, type StagedCharges } from "./staged-charges";
import { WeekCalendar } from "./week-calendar";
import { standardWeek } from "./week-defaults";
import { WEEK, type WeekLot, type WeekResult } from "./week-model";
import { demandReached } from "./demand-quantity";

// This isolated trial replays observed portion releases. The real order
// uses live callbacks in week-engine and the plant's staff and shift plan.
export function trialRecipes(site: Site, ports: StagedCharges) {
  return site.assets.flatMap((asset) =>
    asset.kind !== "mixer"
      ? []
      : (asset.recipes ?? []).flatMap((recipe, index) => {
          if (
            mixingIssue(recipe) ||
            recipe.inputs.some((i) => i.unit.trim().toLowerCase() !== "kg")
          )
            return [];
          for (const [id, port] of ports) {
            const input = recipe.inputs.find((r) => r.materialId === id);
            if (
              !input ||
              input.unit.trim().toLowerCase() !==
                site.materials
                  ?.find((m) => m.id === id)
                  ?.unit.trim()
                  .toLowerCase() ||
              !demandReached(input.amount, port.quantity) ||
              !demandReached(port.quantity, input.amount) ||
              !recipe.phases.some((p) => p.charge === id)
            )
              return [];
          }
          const first = recipe.phases.find((p) => p.charge)?.charge;
          if (!first || !ports.has(first)) return [];
          const output = recipe.filling && fillingMaterial(site, asset, recipe);
          const fill =
            output &&
            fillingPlan(
              recipe,
              output,
              recipe.inputs.reduce((sum, i) => sum + i.amount, 0) -
                scrapKg(recipe),
            );
          if (recipe.filling && !fill) return [];
          return [
            {
              id: JSON.stringify([asset.id, index]),
              name: asset.name + " · " + recipe.name,
              recipe: fill?.mix ?? recipe,
              mixingOnly: !!fill,
              crew: asset.crew,
            },
          ];
        }),
  );
}

export function demoMix(
  site: Site,
  ports: StagedCharges,
  shortfall: number,
  attended = false,
): Recipe {
  const inputs = [...ports].map(([materialId, { quantity }]) => {
    const row = site.materials!.find((m) => m.id === materialId)!;
    return { materialId, amount: quantity, unit: row.unit, name: row.name };
  });
  const [a, b] = inputs;
  return {
    name: "Two additions",
    productId: "demo",
    stepId: "demo",
    inputs,
    phases: [
      {
        name: "Feed A",
        charge: a.materialId,
        minutes: 10,
        attendance: "manual",
      },
      {
        name: "Blend",
        minutes: 40,
        attendance: attended ? "manual" : "automatic",
      },
      {
        name: "Feed B",
        charge: b.materialId,
        minutes: 5,
        attendance: "manual",
      },
      {
        name: "Verify B",
        minutes: 5,
        attendance: "manual",
        check: { materialId: b.materialId, shortfall, topUpMinutes: 4 },
      },
    ],
  };
}

export function trialClearance(graph: ProcessGraph, process: ProcessResult) {
  let cleared = 0;
  for (const b of graph.blocks.filter(holdsLot)) {
    if (process.steps.find((s) => s.blockId === b.id)?.state !== "skipped")
      return;
    const skip = process.events.findLast(
      (e) => e.blockId === b.id && e.state === "skipped",
    );
    if (!skip) return;
    cleared = Math.max(cleared, skip.at);
  }
  return cleared;
}

export function mixerTrial(
  graph: ProcessGraph,
  process: ProcessResult,
  ports: StagedCharges,
  recipe: Recipe,
  crew = 1,
) {
  const first = recipe.phases.find((p) => p.charge)?.charge;
  const entry = first && ports.get(first);
  if (!entry || mixingIssue(recipe)) return;
  const firstReady = chargeReadyAt(process, entry);
  const clearance = trialClearance(graph, process);
  if (firstReady === undefined || clearance === undefined) return;
  const start = Math.max(firstReady, clearance);
  if (start >= WEEK) return;
  const site = emptySite();
  const skills = ["M1", "M2"];
  site.assets = skills.map((id) => ({
    ...createAsset("mixer", [], id),
    name: id,
    crew: id === "M1" ? crew : 1,
  }));
  site.people = (["Früh", "Spät", "Nacht"] as const).map((shift) => ({
    id: shift,
    name: "Operator · " + shift,
    shift,
    skills,
  }));
  const result: WeekResult = {
    lots: [],
    events: [],
    issues: [],
    capacity: {},
    peak: {},
    setup: 0,
    onTime: 0,
    area: 0,
    plannedArea: 0,
    plannedSaleKg: 0,
    saleKg: 0,
    dueOrders: 0,
    dueOnTime: 0,
    totalOrders: 2,
  };
  const calendar = new WeekCalendar(site, standardWeek(), result, 1);
  const ready = new Set<string>();
  for (const [id, port] of ports) {
    const at = chargeReadyAt(process, port);
    if (at !== undefined && at < WEEK)
      calendar.at(at, () => {
        ready.add(id);
      });
  }
  function queue(index: number, r: Recipe) {
    const machine = site.assets[index];
    const lot: WeekLot = {
      id: machine.id,
      orderId: machine.id,
      routeId: "",
      product: r.name,
      kg: r.inputs.reduce((sum, i) => sum + i.amount, 0),
      packs: "",
      units: [],
      items: [],
      area: 0,
      plannedArea: 0,
      usedKg: 0,
      status: "open",
      reason: "",
    };
    result.lots.push(lot);
    calendar.enqueue({
      lot,
      machine,
      recipe: r,
      label: machine.id,
      resin: "Trial",
      priority: index + 1,
      begin: () => {
        lot.start = calendar.now;
      },
      done: () => {
        lot.batchEnd = calendar.now;
      },
      chargeWait: (id) =>
        ports.has(id) && !ready.has(id)
          ? "Waiting for weighing · " +
            r.inputs.find((i) => i.materialId === id)!.name
          : undefined,
    });
  }
  calendar.at(start, () => queue(0, recipe));
  if (start + 10 < WEEK)
    calendar.at(start + 10, () =>
      queue(1, {
        ...recipe,
        inputs: [],
        phases: [{ name: "Other batch", minutes: 20, attendance: "manual" }],
      }),
    );
  calendar.run();
  return result;
}
