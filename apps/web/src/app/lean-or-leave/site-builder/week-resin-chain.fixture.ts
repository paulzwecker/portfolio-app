import { addTruckArrivals } from "./arrival-module";
import { demoMix } from "./mixer-trial";
import { stagedCharges } from "./staged-charges";
import { defaultSupport } from "./support";
import { standardWeek } from "./week-defaults";
import { WEEK } from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";
import type { WeekStudy } from "./week-study";

export function chainStudy(): WeekStudy {
  const sample = addTruckArrivals(
    weekExample(),
    { groups: [], blocks: [], edges: [] },
    undefined,
    undefined,
    "mixing",
  );
  if (typeof sample === "string") throw Error(sample);
  const { site, root, graph } = sample;
  // B arrives while the mixer is already holding the first addition.
  graph.blocks.find((block) => block.name === "Truck 2 · Arrival")!.minutes =
    700;
  site.workflows = [{ id: "in", name: "Mix resin", graph }];
  site.recipeVersion = 6;
  site.support = defaultSupport();
  site.support.rework.enabled = false;
  const route = weekRoutes(site).routes[0];
  const { mixer, mixRecipe, outbound, material } = route.upper;
  const ports = stagedCharges(graph)!;
  const staged = demoMix(site, ports, 2);
  material.packVariants = [
    { container: "Barrel", quantity: 80, containersPerSlot: 2 },
  ];
  const recipe = {
    ...mixRecipe,
    // The receipt covers A and B. The remaining 15 kg use regular supply.
    inputs: [...staged.inputs, mixRecipe.inputs[2]],
    phases: [
      // The isolated mixer trial has one operator. Filling and cleaning
      // still use the machine crew from the plant in the weekly run.
      ...staged.phases.map((p) => ({
        ...p,
        people: p.attendance === "automatic" ? 0 : 1,
      })),
      { name: "Cleaning", minutes: 25 },
    ],
    filling: {
      container: "Barrel",
      minutesPerContainer: 4,
      minutesPerSlot: 2,
    },
  };
  delete recipe.packaging;
  mixer.recipes = [recipe];
  outbound.capacity = 2;
  const options = {
    ...standardWeek(),
    production24: true,
    logistics24: true,
    lab24: true,
    vehicleSlots: 2,
    sampleStaff: true,
    dynamicLogistics: true,
  };
  const plan = {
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
        process: {
          modelId: "in",
          groupId: root,
          stage: "receiving" as const,
          releaseId: [...ports.values()][0].exit,
        },
      },
    ],
  };
  return { site, plan, options };
}
