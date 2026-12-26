import type { WeekOptions } from "./week-model";
import { validDistribution } from "./distribution";
import type { Variable } from "./distribution-catalog";

export const planFields = ["receiptDelayHours", "slitterStops"] as const;
export type PlanField = (typeof planFields)[number];
export function planVariable(id: PlanField, options: WeekOptions): Variable {
  const receipt = id === "receiptDelayHours";
  return {
    id,
    label: receipt ? "Inbound delay" : "Stops per master roll",
    domain: receipt ? "time" : "count",
    group: receipt ? "Logistics" : "Quality",
    source: receipt ? "Logistics and packaging" : "Buffers, stops and pickup",
    rate: receipt ? "Per purchase receipt" : "Per master roll",
    nominal: options[id] ?? 0,
    unit: receipt ? "h" : "stops",
    value: options.uncertainty?.[id],
  };
}
export function validPlanDistributions(data: unknown) {
  return (
    data === undefined ||
    (!!data &&
      typeof data === "object" &&
      !Array.isArray(data) &&
      Object.entries(data).every(
        ([k, d]) =>
          (k === "receiptDelayHours" || k === "slitterStops") &&
          validDistribution(d, k === "slitterStops" ? "count" : "time"),
      ))
  );
}
