import type { Site } from "./model";
import type { WeekOptions } from "./week-model";
import {
  availableFleet,
  availableStations,
  effectiveDrivers,
} from "./resource-capacity";

export function fleetLabel(vehicles: number, slots: number) {
  return `${vehicles} × ${slots} ${slots === 1 ? "slot" : "slots"}`;
}

// Numbers in a linked draft are the last usable settings. Never substitute them
// for an unavailable plant resource on a run. Keeping the draft editable lets
// the owner repair the inventory or deliberately model a different scenario.
export function resourceSources(
  site: Site,
  options: WeekOptions,
  frozen = false,
) {
  const fleet = availableFleet(site.vehicles);
  const stations = availableStations(site);
  const fleetLinked = !!options.plantFleet && !frozen;
  const stationsLinked = !!options.plantStations && !frozen;
  const fleetProblem = !fleet?.slots
    ? "No vehicles available. Check Transport vehicles in People."
    : undefined;
  const stationProblem = !stations?.available
    ? "No devices available. Check Lab equipment in People."
    : stations.missingLab
      ? "Add a lab on the plant map."
      : stations.uncovered
        ? "Assign an available device to each lab in People."
        : !stations.slots
          ? "A single station limit cannot represent these lab capacities."
          : undefined;
  let resolved = options;
  if (
    fleetLinked &&
    fleet?.slots &&
    (fleet.available !== options.vehicles ||
      fleet.slots !== options.vehicleSlots ||
      (options.dynamicLogistics && options.drivers === undefined))
  ) {
    resolved = {
      ...options,
      vehicles: fleet.available,
      vehicleSlots: fleet.slots,
      ...(options.dynamicLogistics && { drivers: effectiveDrivers(options) }),
    };
  }
  if (stationsLinked && stations?.slots && stations.slots !== resolved.labSlots)
    resolved = { ...resolved, labSlots: stations.slots };

  const blocking: string[] = [];
  const differences: string[] = [];
  if (fleetLinked && fleetProblem) blocking.push(fleetProblem);
  if (stationsLinked && stationProblem) blocking.push(stationProblem);
  if (
    fleet &&
    !fleetLinked &&
    (fleet.available !== options.vehicles ||
      fleet.slots !== options.vehicleSlots)
  )
    differences.push(
      `Fleet · Plan ${fleetLabel(options.vehicles, options.vehicleSlots)} · People ${fleet.slots ? fleetLabel(fleet.available, fleet.slots) : "0 available"}`,
    );
  if (stations && !stationsLinked && stations.slots !== options.labSlots)
    differences.push(
      `Lab · Plan ${options.labSlots} per lab · ${stationProblem ?? "People " + stations.slots + " per lab"}`,
    );

  return {
    options: resolved,
    fleet,
    stations,
    fleetLinked,
    stationsLinked,
    fleetProblem,
    stationProblem,
    blocking,
    differences,
  };
}

export function resolveResources(
  site: Site,
  options: WeekOptions,
  frozen = false,
) {
  if (frozen || !(options.plantFleet || options.plantStations)) return options;
  return resourceSources(site, options).options;
}

// Existing saved scenarios stay independent until explicitly linked. New plans
// follow any tracked inventories, including an explicitly empty inventory.
export function plantDefaults(site: Site, options: WeekOptions) {
  return resolveResources(site, {
    ...options,
    ...(site.vehicles && { plantFleet: true }),
    ...(site.labDevices && { plantStations: true }),
  });
}
