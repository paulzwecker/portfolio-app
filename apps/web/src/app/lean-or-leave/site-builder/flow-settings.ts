import { isMachine, type Asset, type Site } from "./model";
import { WEEK } from "./week-model";

export const flowKeys = [
  "dynamicLogistics",
  "drivers",
  "rollBuffers",
  "slitterStops",
  "pickupHours",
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
    (o.rollBuffers === undefined || typeof o.rollBuffers === "boolean") &&
    (o.drivers === undefined || within(o.drivers, 1, 200)) &&
    (o.slitterStops === undefined || within(o.slitterStops, 0, 30)) &&
    (o.pickupHours === undefined || within(o.pickupHours, 0, 168)) &&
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
