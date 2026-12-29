import type { Site } from "./model";
import type { WeekOptions } from "./week-model";

// No inventory means an older plant still using its scenario assumptions.
// An inventory with no available entries must never suggest a fictitious unit.
export function availableFleet(vehicles: Site["vehicles"]) {
  if (!vehicles) return;
  const slots = vehicles
    .filter((v) => v.status === "available")
    .map((v) => v.slots);
  return {
    total: vehicles.length,
    available: slots.length,
    slots: slots.length ? Math.min(...slots) : undefined,
    mixed: new Set(slots).size > 1,
  };
}

export function fleetSettings(
  options: WeekOptions,
  vehicles: number,
  vehicleSlots = options.vehicleSlots,
): WeekOptions {
  return {
    ...options,
    vehicles,
    vehicleSlots,
    // Preserve the effective driver count even when an older plan infers it.
    ...(options.dynamicLogistics && {
      drivers: options.drivers ?? options.vehicles,
    }),
  };
}

export function availableStations({
  assets,
  labDevices,
}: Pick<Site, "assets" | "labDevices">) {
  if (!labDevices) return;
  const labs = assets.filter((a) => a.kind === "lab");
  const counts = new Map(labs.map((a) => [a.id, 0]));
  const devices = labDevices.filter((d) => d.status === "available");
  let unassigned = 0;
  for (const { labId } of devices) {
    if (labId && counts.has(labId)) counts.set(labId, counts.get(labId)! + 1);
    else unassigned++;
  }

  // The weekly engine applies one common limit, capped by each lab's map
  // capacity. Only offer a value that reproduces every lab's actual count.
  const stations = labs.map((a) => Math.min(a.capacity, counts.get(a.id)!));
  const largest = Math.max(0, ...stations);
  const matches = labs.every(
    (lab, i) => Math.min(lab.capacity, largest) === stations[i],
  );
  return {
    total: labDevices.length,
    available: devices.length,
    unassigned,
    slots: largest && matches ? largest : undefined,
    missingLab: !labs.length,
    uncovered: stations.includes(0),
  };
}
