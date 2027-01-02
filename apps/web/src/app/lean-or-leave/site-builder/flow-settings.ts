import { isMachine, type Asset, type Site } from "./model";
import { validBreakMode, validShiftPolicy } from "./shift-policy";
import { WEEK, type WeekOptions } from "./week-model";
import { travelKey, travelLegs } from "./week-travel";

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
  "breakMode",
  "travelTimes",
  "followMachine",
  "stagingBufferMinutes",
  "isolateExpiredRolls",
  "dynamicLogistics",
  "combineRolls",
  "prioritizeOuttime",
  "maxQueueHours",
  "protectColdPickup",
  "reschedulePickup",
  "dispatchLeadMinutes",
  "receiptDelayHours",
  "dynamicMaterials",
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

function validTravelTimes(value: unknown): value is WeekOptions["travelTimes"] {
  if (value === undefined) return true;
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const leg of value) {
    if (
      !leg ||
      typeof leg !== "object" ||
      Array.isArray(leg) ||
      Object.keys(leg).length !== 3 ||
      typeof leg.from !== "string" ||
      !leg.from.trim() ||
      leg.from.length > 160 ||
      typeof leg.to !== "string" ||
      !leg.to.trim() ||
      leg.to.length > 160 ||
      leg.from === leg.to ||
      !within(leg.minutes, 0, WEEK)
    )
      return false;
    const key = travelKey(leg);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

// Study files, saved drafts and temporary experiments use the same bounds.
// A draft may reference a removed machine while the user repairs the plan.
export function validFlowSettings(o: Record<string, unknown>) {
  return (
    (o.breakMode === undefined || validBreakMode(o.breakMode)) &&
    validTravelTimes(o.travelTimes) &&
    (o.followMachine === undefined || typeof o.followMachine === "boolean") &&
    (o.stagingBufferMinutes === undefined ||
      within(o.stagingBufferMinutes, 0, WEEK)) &&
    (o.isolateExpiredRolls === undefined ||
      typeof o.isolateExpiredRolls === "boolean") &&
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
    (o.dynamicMaterials === undefined ||
      typeof o.dynamicMaterials === "boolean") &&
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
  if (
    (site.shiftPolicy !== undefined && !validShiftPolicy(site.shiftPolicy)) ||
    (options.breakMode !== undefined && !validBreakMode(options.breakMode))
  )
    return "Check the break windows in People and the break strategy in Flow settings.";
  if (!validFlowSettings(options))
    return "Check the flow settings for transport, stops and collection.";
  if (Array.isArray(options.travelTimes) && options.travelTimes.length) {
    const legs = new Set(travelLegs(site).map(travelKey));
    if (options.travelTimes.some((leg) => !legs.has(travelKey(leg))))
      return "Remove missing transport legs in Flow settings or restore their production routes.";
  }
  if (
    options.outageAsset !== undefined &&
    !site.assets.some((a) => acceptsOutage(a) && a.id === options.outageAsset)
  )
    return "Select a production machine for the technical stop in the experiment settings.";
}
