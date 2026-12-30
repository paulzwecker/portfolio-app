import { describe, expect, it } from "vitest";
import { createAsset } from "./example";
import type { LabDevice, TransportVehicle } from "./resources";
import {
  availableFleet,
  availableStations,
  concurrentVehicles,
  fleetSettings,
  stationSettings,
} from "./resource-capacity";
import { standardWeek } from "./week-defaults";

const forklift: TransportVehicle = {
  id: "F1",
  name: "Forklift",
  type: "forklift",
  slots: 2,
  status: "available",
};
const lab = createAsset("lab", [], "L1");
const device: LabDevice = {
  id: "D1",
  name: "Device",
  labId: lab.id,
  status: "available",
};
const second = { ...device, id: "D2", name: "Device 2" };

describe("Using model resources in a plan", () => {
  it("distinguishes existing plans without inventories from zero availability", () => {
    expect(availableFleet(undefined)).toBeUndefined();
    expect(availableStations({ assets: [lab] })).toBeUndefined();
    expect(availableFleet([])).toMatchObject({
      available: 0,
      slots: undefined,
    });
    expect(
      availableFleet([{ ...forklift, status: "maintenance" }]),
    ).toMatchObject({ available: 0, total: 1, slots: undefined });
    expect(
      availableStations({
        assets: [lab],
        labDevices: [{ ...device, status: "unavailable" }],
      }),
    ).toMatchObject({ available: 0, total: 1, slots: undefined });
  });

  it("uses only available vehicles and the smallest of their capacities", () => {
    expect(
      availableFleet([
        forklift,
        { ...forklift, id: "F2", slots: 6 },
        { ...forklift, id: "F3", slots: 1, status: "maintenance" },
      ]),
    ).toEqual({ available: 2, total: 3, slots: 2, mixed: true });
    expect(availableFleet([forklift])).toMatchObject({ mixed: false });
  });

  it("copies fleet settings without changing explicit or implicit driver counts", () => {
    const plan = { ...standardWeek(), dynamicLogistics: true, vehicles: 3 };
    expect(fleetSettings(plan, 2, 1)).toEqual({
      ...plan,
      vehicles: 2,
      vehicleSlots: 1,
      drivers: 3,
    });
    expect(fleetSettings({ ...plan, drivers: 1 }, 2)).toEqual({
      ...plan,
      vehicles: 2,
      drivers: 1,
    });
    expect(fleetSettings(standardWeek(), 5)).toEqual({
      ...standardWeek(),
      vehicles: 5,
    });
  });

  it("detaches only the source edited in a scenario, keeping the other capacity live", () => {
    const linked = {
      ...standardWeek(),
      dynamicLogistics: true,
      plantFleet: true,
      plantStations: true,
      vehicles: 3,
      drivers: 2,
    };
    const manual = fleetSettings(linked, 4);
    expect(manual).not.toHaveProperty("plantFleet");
    expect(manual.plantStations).toBe(true);
    expect(concurrentVehicles(manual)).toBe(2);
    expect(concurrentVehicles(fleetSettings(manual, 1))).toBe(1);
    expect(concurrentVehicles({ ...manual, dynamicLogistics: false })).toBe(4);
    const stations = stationSettings(linked, 5);
    expect(stations).not.toHaveProperty("plantStations");
    expect(stations.plantFleet).toBe(true);
    expect(stations.labSlots).toBe(5);
    expect(linked.plantFleet && linked.plantStations).toBe(true);
  });

  it("counts assigned devices only and respects the map capacity", () => {
    const devices: LabDevice[] = [
      device,
      second,
      { id: "D3", name: "Unassigned", status: "available" },
      { ...second, id: "D4", name: "Service", status: "maintenance" },
    ];
    expect(
      availableStations({ assets: [lab], labDevices: devices }),
    ).toMatchObject({ available: 3, total: 4, unassigned: 1, slots: 2 });
    expect(
      availableStations({
        assets: [{ ...lab, capacity: 1 }],
        labDevices: devices,
      })?.slots,
    ).toBe(1);
    expect(
      availableStations({ assets: [], labDevices: [devices[2]] }),
    ).toMatchObject({ slots: undefined, missingLab: true });
  });

  it("offers a single setting only when all labs can reproduce their individual counts", () => {
    const other = createAsset("lab", [lab], "L2");
    const devices = [
      device,
      second,
      { ...device, id: "D3", name: "Device 3", labId: other.id },
    ];
    expect(
      availableStations({ assets: [lab, other], labDevices: [device] }),
    ).toMatchObject({ uncovered: true, slots: undefined });
    expect(
      availableStations({ assets: [lab, other], labDevices: devices }),
    ).toMatchObject({ uncovered: false, slots: undefined });
    expect(
      availableStations({
        assets: [lab, { ...other, capacity: 1 }],
        labDevices: devices,
      })?.slots,
    ).toBe(2);
  });
});
