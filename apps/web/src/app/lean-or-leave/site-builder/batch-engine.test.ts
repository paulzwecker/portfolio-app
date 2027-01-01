import { describe, expect, it } from "vitest";
import { exposureAt, fillingTrials, simulateBatch } from "./batch-engine";
import { batchRoutes } from "./batch-routes";
import { exampleSite } from "./example";

function exampleRoute() {
  const site = exampleSite();
  return batchRoutes(site, site.products[0]).routes[0];
}

describe("one resin batch from M3 to F1", () => {
  it("matches the weekly mixer clock when a dose must be corrected and checked again", () => {
    const route = exampleRoute();
    const [a, b] = route.mixRecipe.inputs;
    route.mixRecipe.phases = [
      {
        name: "Feed A",
        attendance: "manual",
        minutes: 10,
        charge: a.materialId!,
      },
      { name: "Blend", attendance: "automatic", minutes: 40 },
      {
        name: "Feed B",
        attendance: "manual",
        minutes: 5,
        charge: b.materialId!,
      },
      {
        name: "Verify",
        attendance: "manual",
        minutes: 5,
        check: { materialId: b.materialId!, shortfall: 2, topUpMinutes: 4 },
      },
    ];
    const run = simulateBatch(route);
    expect(run.batchEnd).toBe(69);
    expect(
      run.events
        .filter((e) => e.lane === "mixer" && e.kind === "work")
        .map((e) => e.name)
        .slice(-3),
    ).toEqual([
      "Check · " + b.name + " · 2 kg short",
      "Top up · " + b.name + " · 2 kg",
      "Recheck · " + b.name + " · Passed",
    ]);
    route.mixRecipe.phases[3].check!.shortfall = 0;
    expect(simulateBatch(route).batchEnd).toBe(60);
  });
  it("replays the same chronological history without changing the source", () => {
    const route = exampleRoute();
    const before = structuredClone(route);
    const run = simulateBatch(route);
    expect(run).toMatchObject({
      status: "complete",
      containers: 5,
      trips: 2,
      batchEnd: 420,
      labEnd: 490,
      labHold: 0,
      pickupWait: 75,
      mixerFree: 495,
      lastArrival: 555,
      filmStart: 1695,
      filmEnd: 1750,
      remainingAtStart: 4725,
      usedKg: 40,
      remainingKg: 460,
    });
    const starts = run.events.map((e) => e.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(
      run.events.every(
        (e) => 0 <= e.start && e.start <= e.end && e.end <= run.end,
      ),
    ).toBe(true);
    expect(simulateBatch(route)).toEqual(run);
    expect(route).toEqual(before);
  });

  it("matches the hand calculation with five free spaces and no second trip", () => {
    const route = exampleRoute();
    const run = simulateBatch(route, { slots: 5, split: false });
    // 7 h mixing, two 1 h transports and 18 h thawing. Mon 06:00 to Tue 09:00.
    expect(run).toMatchObject({
      status: "complete",
      trips: 1,
      filmStart: 27 * 60,
      remainingAtStart: 80 * 60,
    });
    expect(
      simulateBatch(route, { slots: 5, returnMinutes: 40 }).filmStart,
    ).toBe(run.filmStart);
  });

  it("reserves existing stock and returns for every additional partial load", () => {
    const route = exampleRoute();
    route.outbound.place!.occupied = 1;
    const run = simulateBatch(route, { slots: 3, returnMinutes: 30 });
    expect(run).toMatchObject({ trips: 3, filmStart: 1620 + 2 * (60 + 30) });
    expect(run.usedKg + run.remainingKg).toBe(500);
  });

  it("counts time in transit and at room temperature but pauses the clock in cold storage", () => {
    const route = exampleRoute();
    // Two full days in storage leave the last group's exposure unchanged.
    expect(simulateBatch(route, { coldMinutes: 2880 })).toMatchObject({
      status: "complete",
      filmStart: 1695 + 2880,
      remainingAtStart: 4725,
    });
    route.material.warm = 1.5;
    route.feed = 10;
    expect(simulateBatch(route)).toMatchObject({
      filmStart: 1795,
      remainingAtStart: 4625,
    });
  });

  it("requires simultaneous capacity only when the whole batch must fit", () => {
    const route = exampleRoute();
    expect(simulateBatch(route, { split: false })).toMatchObject({
      status: "blocked",
      usedKg: 0,
    });
    route.outbound.place!.occupied = route.outbound.capacity;
    expect(simulateBatch(route)).toMatchObject({
      status: "blocked",
      usedKg: 0,
    });
  });

  it.each(["freezer", "thaw"] as const)(
    "blocks at insufficient %s capacity without consuming resin",
    (kind) => {
      const route = exampleRoute();
      route[kind].capacity = 4;
      expect(simulateBatch(route)).toMatchObject({
        status: "blocked",
        usedKg: 0,
        remainingKg: 500,
      });
    },
  );

  it("separates a faster lab result from an earlier film start", () => {
    const route = exampleRoute();
    route.sample!.notification = 10;
    expect(simulateBatch(route)).toMatchObject({
      labEnd: 485,
      filmStart: 1695,
    });
    expect(simulateBatch(route, { earlyPlanning: true })).toMatchObject({
      labEnd: 480,
      filmStart: 1695,
    });
    // A delay of 1220 min now puts the lab on the critical path.
    expect(simulateBatch(route, { labWait: 1220 })).toMatchObject({
      labEnd: 1705,
      labHold: 10,
      filmStart: 1705,
    });
    expect(
      simulateBatch(route, { labWait: 1220, earlyPlanning: true }),
    ).toMatchObject({ labEnd: 1700, labHold: 5, filmStart: 1700 });
  });

  it("charges a repeat sample twice and stops the entire lot at a rejection", () => {
    const route = exampleRoute();
    expect(
      simulateBatch(route, { verdict: "repeat", labWait: 10 }),
    ).toMatchObject({ labEnd: 580, filmStart: 1695 });
    const rejected = simulateBatch(route, { verdict: "reject" });
    expect(rejected).toMatchObject({
      status: "rejected",
      end: 490,
      trips: 1,
      pickupWait: 70,
      usedKg: 0,
      remainingKg: 500,
    });
    expect(rejected.filmStart).toBeUndefined();
    expect(rejected.events.every((e) => e.end <= 490)).toBe(true);
  });

  it("stops exposure in the freezer even when the lab rejects the lot there", () => {
    const run = simulateBatch(exampleRoute(), {
      verdict: "reject",
      coldMinutes: 600,
      labWait: 200,
    });
    expect(run).toMatchObject({
      status: "rejected",
      end: 690,
      lastArrival: 555,
    });
    expect(exposureAt(run, run.end)).toBe(135);
  });

  it("stops at expiry if the negative result has not arrived yet", () => {
    const route = exampleRoute();
    route.material.outtime = 1;
    const run = simulateBatch(route, { verdict: "reject" });
    expect(run).toMatchObject({ status: "expired", end: 480, trips: 1 });
    expect(run.labEnd).toBeUndefined();
  });

  it("checks expiry before transfer to film and during the first film run", () => {
    const route = exampleRoute();
    route.material.outtime = 21;
    const expired = simulateBatch(route);
    expect(expired).toMatchObject({ status: "expired", usedKg: 0, end: 1680 });
    expect(expired.filmStart).toBeUndefined();
    route.material.outtime = 22;
    const inProcess = simulateBatch(route);
    expect(inProcess).toMatchObject({
      status: "expired",
      usedKg: 40,
      remainingKg: 460,
      filmStart: 1695,
      end: 1740,
    });
    expect(inProcess.filmEnd).toBeUndefined();
  });
});

it("stops a simultaneous departure when the lab blocks the lot", () => {
  const run = simulateBatch(exampleRoute(), {
    verdict: "reject",
    returnMinutes: 10,
  });
  expect(run.trips).toEqual(1);
  expect(run.events.filter((e) => e.lane === "pickup")).toHaveLength(1);
  expect(run.mixerFree).toBeUndefined();
});

describe("progressive filling and pickup", () => {
  function fixture() {
    const site = exampleSite();
    const route = batchRoutes(site, site.products[0]).routes[0];
    route.unload = 5;
    route.material.quantity = 80;
    route.material.containersPerSlot = 2;
    route.material.packVariants = [{ container: "Crate", quantity: 250 }];
    route.mixRecipe.phases = [
      { name: "Mix", minutes: 40 },
      { name: "Fill containers", minutes: 99 },
      { name: "Cleaning", minutes: 25 },
    ];
    route.mixRecipe.filling = { minutesPerContainer: 4, minutesPerSlot: 2 };
    return { site, route };
  }

  it("uses the material pack and charges the last partial drum once", () => {
    const { route } = fixture();
    const run = simulateBatch(route, { slots: 4, split: false });
    expect(run).toMatchObject({
      status: "complete",
      batchEnd: 40,
      labEnd: 110,
      packing: { slots: 4, containers: 7, lastKg: 20 },
      trips: 1,
      lastPickup: 81,
      mixerFree: 106,
      lastArrival: 141,
      pickupWait: 0,
    });
    expect(run.filled?.map((u) => [u.kg, u.containers, u.ready])).toEqual([
      [160, 2, 55],
      [160, 2, 65],
      [160, 2, 75],
      [20, 1, 81],
    ]);
    expect(
      run.events.filter((e) => e.name === "Cleaning" && e.lane === "mixer"),
    ).toMatchObject([{ start: 81, end: 106 }]);
    expect(run.events.some((e) => e.name === "Fill containers")).toBe(false);
    expect(run.filled?.reduce((kg, u) => kg + u.kg, 0)).toEqual(route.kg);
    expect(
      simulateBatch(route, { packaging: { kind: "moulds", kgPerBox: 900 } })
        .status,
    ).toBe("blocked");
  });

  it("reuses each slot at pickup, mixing neither transport nor cleaning into the wait", () => {
    const { route } = fixture();
    route.outbound.place!.occupied = 1;
    const run = simulateBatch(route, { slots: 2 });
    expect(run).toMatchObject({
      batchEnd: 40,
      lastPickup: 280,
      mixerFree: 305,
      lastArrival: 340,
      pickupWait: 199,
      trips: 4,
    });
    expect(run.filled?.map((u) => [u.ready, u.pickup])).toEqual([
      [55, 55],
      [65, 130],
      [140, 205],
      [211, 280],
    ]);
    const moreSpace = simulateBatch(route, { slots: 5, vehicleSlots: 1 });
    expect(moreSpace.filled?.map((u) => u.ready)).toEqual([55, 65, 75, 81]);
    expect(moreSpace.mixerFree).toEqual(run.mixerFree);
    expect(simulateBatch(route, { slots: 2, split: false }).filled).toEqual([]);
  });

  it("compares compatible material variants without changing the saved recipe", () => {
    const { site, route } = fixture();
    const before = structuredClone(route);
    const trials = fillingTrials(site, route);
    expect(trials.map((t) => t.container)).toEqual(["Drum", "Crate"]);
    expect(simulateBatch(trials[1].route)).toMatchObject({
      status: "complete",
      containers: 2,
      trips: 1,
      lastPickup: 57,
      mixerFree: 82,
    });
    expect(route).toEqual(before);
    route.material.packVariants![0].carrier = {
      kind: "custom",
      widthMm: 99999,
      depthMm: 99999,
      heightMm: 99999,
      grossKg: 280,
    };
    const oversize = fillingTrials(site, route)[1].route;
    expect(simulateBatch(oversize, { slots: 100 }).status).toBe("blocked");
    route.mixRecipe.filling!.container = "Removed pack";
    expect(simulateBatch(route)).toMatchObject({ status: "blocked", trips: 0 });
  });

  it("waits for the entire next vehicle group when only one empty slot remains", () => {
    const { route } = fixture();
    route.material.containersPerSlot = 1;
    const run = simulateBatch(route, { slots: 3, vehicleSlots: 2 });
    // Two full slots leave at minute 57. At 69 two more loads are ready,
    // but no new group of two fits until the vehicle returns at 132.
    expect(run.filled?.map((row) => row.ready)).toEqual([
      51, 57, 63, 69, 138, 144, 150,
    ]);
    expect(
      run.events.filter((e) => e.name === "Prepare load unit"),
    ).toHaveLength(7);
    expect(
      run.events.find((e) => e.name === "Pickup slots full"),
    ).toMatchObject({
      start: 69,
      end: 132,
    });
  });

  it("keeps the replay open for cleaning after the film finishes without aging consumed resin", () => {
    const { route } = fixture();
    route.mixRecipe.phases.at(-1)!.minutes = 7000;
    const run = simulateBatch(route, { slots: 4 });
    expect(run).toMatchObject({
      status: "complete",
      mixerFree: 7081,
      end: 7081,
    });
    expect(exposureAt(run, run.end)).toBe(exposureAt(run, run.filmEnd!));
  });

  it("removes future loads and counts only elapsed waiting at a lab hold or expiry", () => {
    const { route } = fixture();
    const rejected = simulateBatch(route, { slots: 1, verdict: "reject" });
    expect(rejected).toMatchObject({
      status: "rejected",
      end: 110,
      pickupWait: 45,
      trips: 1,
    });
    expect(rejected.filled).toHaveLength(2);
    expect(rejected.filled![1].pickup).toBeUndefined();
    expect(rejected.lastPickup).toBeUndefined();
    expect(rejected.mixerFree).toBeUndefined();
    route.material.outtime = 0.3;
    const expired = simulateBatch(route, { slots: 1 });
    expect(expired).toMatchObject({
      status: "expired",
      end: 58,
      pickupWait: 0,
      trips: 1,
    });
    expect(expired.filled).toHaveLength(1);
    expect(expired.events.every((e) => e.end <= 58)).toBe(true);
  });
});
