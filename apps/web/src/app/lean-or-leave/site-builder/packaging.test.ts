import { describe, expect, it } from "vitest";
import {
  packBatch,
  drumPacking,
  mouldPacking,
  validPackaging,
} from "./packaging";
import { simulateBatch } from "./batch-engine";
import { batchRoutes } from "./batch-routes";
import { campusSite } from "./campus";
import { saveMaterial } from "./materials";
import { exampleSite } from "./example";

function route() {
  const site = exampleSite();
  return batchRoutes(site, site.products[0]).routes[0];
}

describe("packed mixer output", () => {
  it("uses a full slot for a partial pallet and conserves the last fill", () => {
    expect(packBatch(500, 100, drumPacking)).toMatchObject({
      containers: 7,
      slots: 4,
      lastKg: 20,
      lastSlotKg: 20,
    });
    expect(packBatch(450, 100, drumPacking)).toMatchObject({
      containers: 6,
      slots: 3,
      lastKg: 50,
      lastSlotKg: 130,
    });
    expect(packBatch(500, 100, mouldPacking)).toMatchObject({
      containers: 2,
      slots: 2,
      lastKg: 250,
      lastSlotKg: 250,
    });
    expect(packBatch(550, 100, mouldPacking)).toMatchObject({
      slots: 3,
      lastKg: 50,
    });
    expect(
      packBatch(0.7, 1, { kind: "drums", kgPerDrum: 0.1, drumsPerPallet: 7 }),
    ).toMatchObject({ containers: 7, slots: 1, lastKg: 0.1, lastSlotKg: 0.7 });
  });
  it("replaces only matching legacy packs when the default material pack changes", () => {
    const site = campusSite();
    const mixer = site.assets.find((a) => a.id === "M1")!;
    mixer.recipes![0].packaging = drumPacking;
    mixer.recipes![1].packaging = mouldPacking;
    const resin = site.materials!.find((m) => m.id === "h1")!;
    const renamed = saveMaterial(site, { ...resin, name: "Renamed" });
    expect(
      renamed.assets.find((a) => a.id === mixer.id)!.recipes![0].packaging,
    ).toEqual(drumPacking);
    const changed = saveMaterial(renamed, {
      ...resin,
      quantity: 50,
      containersPerSlot: 3,
    });
    const recipes = changed.assets.find((a) => a.id === mixer.id)!.recipes!;
    expect(recipes[0].packaging).toBeUndefined();
    expect(recipes[1].packaging).toEqual(mouldPacking);
    const r = route();
    r.material.quantity = 80;
    r.material.containersPerSlot = 3;
    expect(simulateBatch(r)).toMatchObject({
      trips: 1,
      packing: { containers: 7, slots: 3, lastSlotKg: 20 },
    });
  });
  it("reads packaging from the recipe and honors the explicit material fallback", () => {
    const r = route();
    r.mixRecipe.packaging = drumPacking;
    expect(simulateBatch(r)).toMatchObject({
      trips: 1,
      containers: 7,
      filmStart: 1620,
      remainingKg: 460,
    });
    expect(simulateBatch(r, { packaging: undefined })).toMatchObject({
      trips: 2,
      containers: 5,
      filmStart: 1695,
    });
    expect(
      simulateBatch(r, { packaging: mouldPacking, split: false }),
    ).toMatchObject({ trips: 1, containers: 2, filmStart: 1620, usedKg: 40 });
    expect(r.mixRecipe.packaging).toEqual(drumPacking);
  });
  it("uses pallet slots through the entire route and observes occupied space", () => {
    const r = route();
    r.freezer.capacity = 4;
    r.thaw.capacity = 4;
    r.outbound.place!.occupied = 1;
    expect(simulateBatch(r, { packaging: drumPacking })).toMatchObject({
      status: "complete",
      trips: 2,
    });
    expect(
      simulateBatch(r, { packaging: drumPacking, split: false }).status,
    ).toBe("blocked");
    expect(
      simulateBatch(r, { packaging: mouldPacking, split: false }).trips,
    ).toBe(1);
    r.thaw.capacity = 3;
    expect(simulateBatch(r, { packaging: drumPacking }).status).toBe("blocked");
    expect(simulateBatch(r, { packaging: mouldPacking }).status).toBe(
      "complete",
    );
  });
  it("prevents a false production gain when the lab is critical", () => {
    const r = route();
    const late = simulateBatch(r, { labWait: 1260 });
    expect(late).toMatchObject({ filmStart: 1750, labHold: 55 });
    const crates = simulateBatch(r, { labWait: 1260, packaging: mouldPacking });
    expect(crates).toMatchObject({ filmStart: 1750, labHold: 130 });
    expect(crates.mixerFree).toBe(late.mixerFree! - 75);
  });
  it("rejects fractional pallet counts and non-physical capacities", () => {
    for (const v of [
      null,
      {},
      { kind: "moulds", kgPerBox: Infinity },
      { ...drumPacking, drumsPerPallet: 1.5 },
      { ...drumPacking, kgPerDrum: 0 },
    ])
      expect(validPackaging(v)).toBe(false);
  });
});

it("distinguishes vehicle capacity from available floor space", () => {
  const r = route();
  const vehicleSlots = 2;
  for (const slots of [4, 5]) {
    const drums = simulateBatch(r, {
      packaging: drumPacking,
      vehicleSlots,
      slots,
    });
    const boxes = simulateBatch(r, {
      packaging: mouldPacking,
      vehicleSlots,
      slots,
    });
    expect(drums).toMatchObject({ trips: 2, filmStart: 1695 });
    expect(boxes).toMatchObject({ trips: 1, filmStart: 1620 });
  }
  expect(
    simulateBatch(r, { packaging: drumPacking, vehicleSlots, split: false })
      .status,
  ).toBe("blocked");
});
