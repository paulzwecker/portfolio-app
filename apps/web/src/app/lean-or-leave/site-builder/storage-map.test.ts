import { describe, it, expect } from "vitest";
import { createAsset, emptySite } from "./example";
import { defaultPlace } from "./places";
import { storageFlags, storageMarker, temperatureColor } from "./storage-map";

function storageSite() {
  const room = createAsset("room", [], "room");
  room.storage = { ...room.storage, temperatureC: -18, allowed: ["Toxic"] };
  const rack = createAsset("rack", [], "rack");
  rack.storage = {
    parentId: room.id,
    layout: { bays: 2, levels: 2, slots: 2 },
  };
  const site = { ...emptySite(), assets: [room, rack] };
  return { site, room, rack };
}

describe("plant map storage key", () => {
  it("uses yellow for ambient storage and darker blues for successively colder settings", () => {
    expect(temperatureColor(20)).toBe("#edbb29");
    const blueLightness = (t: number) =>
      Number(temperatureColor(t).match(/^hsl\(211 81% (\d+)%\)$/)?.[1]);
    expect(blueLightness(-30)).toBeLessThan(blueLightness(-18));
    expect(blueLightness(-18)).toBeLessThan(blueLightness(4));
    expect(blueLightness(4)).toBeLessThan(blueLightness(10));
  });

  it("uses current room conditions until the rack overrides them, including per-slot permissions", () => {
    const { site, room, rack } = storageSite();
    expect(storageMarker(site, rack)).toMatchObject({
      temperature: -18,
      permissions: ["Toxic"],
    });
    room.storage!.temperatureC = 4;
    expect(storageMarker(site, rack)?.temperature).toBe(4);
    rack.storage = {
      ...rack.storage,
      temperatureC: 20,
      allowed: [],
      overrides: [
        { bay: 1, level: 2, slot: 1, allowed: ["Environmental hazard"] },
      ],
    };
    expect(storageMarker(site, rack)).toMatchObject({
      temperature: 20,
      permissions: ["Environmental hazard"],
    });
    expect(storageMarker(site, room)).toMatchObject({
      temperature: 4,
      permissions: ["Toxic"],
    });
  });

  it("combines roles across levels and slots without counting fully overridden defaults", () => {
    const { site, rack } = storageSite();
    rack.storage = {
      ...rack.storage,
      mode: "outbound",
      uses: [
        { level: 1, role: "inbound", place: defaultPlace("inbound") },
        { level: 2, role: "random", place: defaultPlace("rack") },
        {
          bay: 2,
          level: 1,
          slot: 1,
          role: "kanban",
          place: defaultPlace("kanban"),
        },
      ],
    };
    const marker = storageMarker(site, rack);
    expect(marker?.roles).toEqual(["inbound", "kanban"]);
    expect(marker?.description).toContain("Delivery (3) · Kanban (1)");
    expect(storageFlags(marker, 150, 32, true)?.row).toEqual([
      "inbound",
      "kanban",
      "Toxic",
    ]);
    expect(storageFlags(marker, 150, 32, false)?.row).toEqual(["Toxic"]);
    expect(storageFlags(marker, 30, 7, true)).toBeUndefined();
  });

  it("marks floor use without adding a temperature and supports existing cold storage", () => {
    const site = emptySite();
    const buffer = createAsset("buffer", [], "buffer");
    buffer.storage = { mode: "outbound" };
    expect(storageMarker(site, buffer)).toMatchObject({
      temperature: undefined,
      roles: ["outbound"],
    });
    expect(
      storageMarker(site, createAsset("freezer", [], "f"))?.temperature,
    ).toBe(-18);
    expect(storageMarker(site, createAsset("mixer", [], "m"))).toBeUndefined();
  });
});
