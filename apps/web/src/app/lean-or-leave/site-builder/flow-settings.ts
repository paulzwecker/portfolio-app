import { isMachine, type Asset, type Site } from "./model";
import { WEEK, type WeekOptions } from "./week-model";

// Omitted values retain the behaviour of previously saved plants.
export const defaultDefectMinutes = 5;
export const defaultMaxQueueHours = 24;
export const defaultDispatchLeadMinutes = 120;
export const defaultPickupEarlyHours = 24;
export const defaultPickupHour = 6;
export const maxPickupEarlyHours = (52 * WEEK) / 60;
export const maxReceiptDelayHours = 8760;

export function slitterDelay(options?: WeekOptions) {
  return (
    (options?.slitterStops ?? 0) *
    (options?.defectMinutes ?? defaultDefectMinutes)
  );
}

export const flowKeys = [
  "dynamicLogistics",
  "combineRolls",
  "prioritizeOuttime",
  "maxQueueHours",
  "protectColdPickup",
  "reschedulePickup",
  "dispatchLeadMinutes",
  "receiptDelayHours",
  "drivers",
  "rollBuffers",
  "slitterStops",
  "defectMinutes",
  "pickupHours",
  "pickupEarlyHours",
  "pickupHour",
  "outageAsset",
  "outageStart",
  "outageMinutes",
] as const;

export const acceptsOutage = (a: Asset) =>
  isMachine(a) && a.kind !== "rewinder";

function within(value: unknown, min: number, max: number) {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

// Study files, saved drafts and temporary experiments use the same bounds.
// A draft may reference a removed machine while the user repairs the plan.
export function validFlowSettings(o: Record<string, unknown>) {
  return (
    (o.dynamicLogistics === undefined ||
      typeof o.dynamicLogistics === "boolean") &&
    (o.combineRolls === undefined || typeof o.combineRolls === "boolean") &&
    (o.prioritizeOuttime === undefined ||
      typeof o.prioritizeOuttime === "boolean") &&
    (o.protectColdPickup === undefined ||
      typeof o.protectColdPickup === "boolean") &&
    (o.maxQueueHours === undefined || within(o.maxQueueHours, 1, 168)) &&
    (o.reschedulePickup === undefined ||
      typeof o.reschedulePickup === "boolean") &&
    (o.dispatchLeadMinutes === undefined ||
      within(o.dispatchLeadMinutes, 0, 10080)) &&
    (o.rollBuffers === undefined || typeof o.rollBuffers === "boolean") &&
    (o.receiptDelayHours === undefined ||
      within(o.receiptDelayHours, 0, maxReceiptDelayHours)) &&
    (o.drivers === undefined || within(o.drivers, 1, 200)) &&
    (o.slitterStops === undefined || within(o.slitterStops, 0, 30)) &&
    (o.defectMinutes === undefined || within(o.defectMinutes, 1, 1440)) &&
    (o.pickupHours === undefined || within(o.pickupHours, 0, 168)) &&
    (o.pickupEarlyHours === undefined ||
      within(o.pickupEarlyHours, 0, maxPickupEarlyHours)) &&
    (o.pickupHour === undefined || within(o.pickupHour, 0, 23)) &&
    (o.outageAsset === undefined
      ? o.outageStart === undefined && o.outageMinutes === undefined
      : typeof o.outageAsset === "string" &&
        !!o.outageAsset.trim() &&
        o.outageAsset.length <= 160 &&
        within(o.outageStart, 0, 52 * WEEK - 1) &&
        within(o.outageMinutes, 1, 52 * WEEK))
  );
}

export function flowSettingsIssue(
  site: Site,
  options: Record<string, unknown>,
) {
  if (!validFlowSettings(options))
    return "Check the flow settings for transport, stops and collection.";
  if (
    options.outageAsset !== undefined &&
    !site.assets.some((a) => acceptsOutage(a) && a.id === options.outageAsset)
  )
    return "Select a production machine for the technical stop in the experiment settings.";
}
