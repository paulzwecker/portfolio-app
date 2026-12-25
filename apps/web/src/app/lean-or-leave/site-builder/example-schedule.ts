import { baselineV7Study } from "./baseline-v7";
import { currentPlanning } from "./planning-rules";
import type { Site } from "./model";
import type { WeekOptions } from "./week-model";
import type { WeekStudy } from "./week-study";

// Separate sample demand with its own customer promises. Never accepts or
// rewrites the planner's order book. Uses the same editable rules as any site.
export function exampleSchedule(site: Site, options: WeekOptions): WeekStudy {
  const example = baselineV7Study(site, 3);
  return {
    ...example,
    plan: { ...example.plan, rules: currentPlanning },
    options: {
      ...options,
      rollBuffers: true,
      dynamicLogistics: true,
      drivers: options.drivers ?? options.vehicles,
      slitterStops: options.slitterStops ?? 3,
      pickupHours: options.pickupHours ?? 24,
    },
  };
}
