import { describe, expect, it } from "vitest";
import { standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import {
  WEEK,
  type WeekEvent,
  type WeekOptions,
  type WeekOrder,
  type WeekRoute,
} from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";

// Monday 06:00 is minute zero.
const sat22 = 5 * 1440 + 16 * 60,
  sun22 = sat22 + 1440;

function fixture() {
  const site = weekExample();
  const routes = weekRoutes(site).routes;
  const route = (resin: string, mixer: string, film: string) =>
    routes.find(
      (r) =>
        r.resin === resin &&
        r.upper.mixer.id === mixer &&
        r.upper.film.id === film,
    )!;
  const a = route("H1", "M2", "F2");
  const b = route("H2", "M2", "F2");
  const c = route("H1", "M3", "F1");
  function run(
    orders: WeekOrder[],
    options: Partial<WeekOptions> = {},
    campaign = 1,
  ) {
    return simulateWeek(
      site,
      { orders, campaign },
      {
        ...standardWeek(),
        production24: true,
        lab24: true,
        logistics24: true,
        crewBonus: 0,
        vehicles: 1,
        vehicleSlots: 4,
        returnMinutes: 15,
        labSlots: 1,
        packaging: "recipe",
        width: 1,
        coldMinutes: 0,
        ...options,
      },
    );
  }
  return { site, routes, a, b, c, run };
}

function order(
  route: WeekRoute,
  id = "A",
  patch: Partial<WeekOrder> = {},
): WeekOrder {
  return {
    id,
    routeId: route.id,
    batches: 1,
    release: 0,
    due: WEEK,
    priority: 2,
    ...patch,
  };
}

// Positive-length intervals are half-open. Adjacent shifts can hand off at exactly the same minute.
function assertExclusive(
  events: WeekEvent[],
  keys: (e: WeekEvent) => string[],
) {
  const until = new Map<string, number>();
  for (const e of events) {
    if (e.start === e.end) continue;
    for (const key of keys(e)) {
      expect(
        e.start,
        key + " at " + e.start + " for " + e.lotId,
      ).toBeGreaterThanOrEqual(until.get(key) ?? 0);
      until.set(key, e.end);
    }
  }
  expect(until.size).toBeGreaterThan(0);
}

describe("weekly plant schedule", () => {
  it("replays the plan without changing the editable plant, orders or scenario", () => {
    const { site, routes } = fixture();
    const plan = weekPlan(routes),
      options = standardWeek();
    const before = structuredClone({ site, plan, options });
    const result = simulateWeek(site, plan, options);
    expect(result.area).toBeGreaterThan(0);
    expect(result.area).toBeLessThanOrEqual(result.plannedArea);
    expect(result.lots).toHaveLength(
      plan.orders.reduce((n, o) => n + o.batches, 0),
    );
    expect(result.area).toBe(result.lots.reduce((sum, l) => sum + l.area, 0));
    expect(
      result.events.every(
        (e, i, events) =>
          e.start >= 0 &&
          e.start <= e.end &&
          e.end <= WEEK &&
          (i === 0 || events[i - 1].start <= e.start),
      ),
    ).toBe(true);
    expect(simulateWeek(site, plan, options)).toEqual(result);
    expect({ site, plan, options }).toEqual(before);
  });

  it("dispatches the next thaw transfer as soon as the last resin draw frees space", () => {
    const { site, routes } = fixture();
    const result = simulateWeek(site, weekPlan(routes), standardWeek());
    const first = result.lots[0];
    expect(first.units[0].exit).toBe(2020);
    expect(first.ready).toBe(3235);
    expect(first.items.find((item) => item.kind === "slit")?.release).toBe(
      3669,
    );
  });

  it("shortens recipe times at the chosen film line without changing the resin switch", () => {
    const { a, b, run } = fixture();
    const orders = [order(a, "A"), order(b, "B")];
    const total = (events: WeekEvent[], asset: string, kind: string) =>
      events
        .filter((e) => e.assetId === asset && e.kind === kind)
        .reduce((n, e) => n + e.end - e.start, 0);
    const original = run(orders).events;
    const trial = run(orders, { fasterAsset: "F2" }).events;
    expect(total(trial, "F2", "work")).toBeLessThan(
      total(original, "F2", "work"),
    );
    expect(total(trial, "M2", "work")).toBe(total(original, "M2", "work"));
    expect(total(trial, "F2", "setup")).toBeGreaterThan(0);
    expect(total(trial, "F2", "setup")).toBe(total(original, "F2", "setup"));
  });

  it("only credits released slit tapes and traces them to both films of the right lot", () => {
    const { a, run } = fixture();
    const result = run([order(a)]);
    // 350 kg yield four 40+40 kg film pairs, each feeding two 500 m × 1 m slit runs.
    expect(result).toMatchObject({
      area: 4000,
      plannedArea: 4000,
      totalOrders: 1,
      onTime: 1,
    });
    const lot = result.lots[0];
    expect(lot).toMatchObject({ status: "complete", kg: 350, usedKg: 320 });
    expect(lot.units.reduce((n, u) => n + u.kg, 0)).toBeCloseTo(350);
    expect(lot.units.reduce((n, u) => n + u.usedKg, 0)).toBeCloseTo(320);
    expect(lot.units.reduce((n, u) => n + u.slots, 0)).toBe(3);
    for (const unit of lot.units) {
      expect(unit.usedKg).toBeGreaterThanOrEqual(0);
      expect(unit.usedKg).toBeLessThanOrEqual(unit.kg);
      expect(unit.pickup!).toBeGreaterThanOrEqual(lot.batchEnd!);
      expect(unit.frozen!).toBeGreaterThanOrEqual(unit.pickup! + 60);
      expect(unit.exit!).toBeGreaterThanOrEqual(unit.frozen!);
      expect(unit.arrived!).toBeGreaterThanOrEqual(unit.exit! + 60);
      expect(lot.filmStart!).toBeGreaterThanOrEqual(unit.arrived! + 18 * 60);
    }
    expect(lot.filmStart!).toBeGreaterThanOrEqual(lot.labEnd!);
    expect(lot.filmStart!).toBeGreaterThanOrEqual(lot.ready!);
    const products = new Map(lot.items.map((item) => [item.id, item]));
    const slit = lot.items.filter((item) => item.kind === "slit");
    expect(slit).toHaveLength(8);
    expect(new Set([...lot.units, ...lot.items].map((x) => x.id)).size).toBe(
      lot.units.length + lot.items.length,
    );
    for (const cut of slit) {
      expect(cut.parents).toHaveLength(1);
      expect(cut.area).toBe(500);
      expect(cut.release!).toBeGreaterThanOrEqual(cut.at);
      expect(cut.release!).toBeLessThanOrEqual(cut.expires);
      const tape = products.get(cut.parents[0])!;
      expect(tape.kind).toBe("tape");
      expect(cut.at).toBeGreaterThanOrEqual(tape.release! + a.rollMove);
      const films = tape.parents.map((id) => products.get(id)!);
      expect(films.map((f) => f.kind).sort()).toEqual(["lower", "upper"]);
      for (const film of films) {
        expect(tape.at).toBeGreaterThanOrEqual(film.release! + a.filmMove);
        expect(film.assetId).toBe(a.upper.film.id);
        expect(film.parents.length).toBeGreaterThan(0);
        expect(
          film.parents.every((id) => lot.units.some((u) => u.id === id)),
        ).toBe(true);
      }
    }
  });

  it("shares equipment and workers without simultaneous assignments across lines", () => {
    const { a, c, site, run } = fixture();
    const result = run([
      order(a, "A", { batches: 2 }),
      order(c, "C", { batches: 2 }),
    ]);
    const operations = result.events.filter(
      (e) => e.kind === "work" || e.kind === "setup",
    );
    assertExclusive(operations, (e) => [e.assetId]);
    assertExclusive(operations, (e) => e.crew ?? []);
    assertExclusive(
      result.events.filter((e) => e.kind === "lab" || e.kind === "move"),
      (e) => (e.resource ? [e.resource] : []),
    );
    for (const e of operations) {
      expect(e.crew?.length).toBeGreaterThanOrEqual(
        site.assets.find((x) => x.id === e.assetId)!.crew,
      );
      for (const worker of e.crew!) {
        const person = site.people.find((p) => p.id === worker)!;
        expect(person.skills).toContain(e.assetId);
        expect(person.shift).toBe(
          ["Früh", "Spät", "Nacht"][Math.floor(e.start / 480) % 3],
        );
      }
    }
    const ids = result.lots.flatMap((l) => [
      l.id,
      ...l.units.map((u) => u.id),
      ...l.items.map((i) => i.id),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [id, max] of Object.entries(result.capacity)) {
      expect(result.peak[id] ?? 0).toBeLessThanOrEqual(max);
    }
  });

  it("distinguishes scheduled work from meeting an order deadline", () => {
    const { a, run } = fixture();
    const late = run([order(a, "A", { due: 480 })]);
    expect(late.area).toBe(4000);
    expect(late.onTime).toBe(0);
    const waiting = run([order(a, "A", { release: WEEK - 30 })]);
    expect(waiting.area).toBe(0);
    expect(waiting.events.every((e) => e.start >= WEEK - 30)).toBe(true);
  });

  it("credits only the first 500 m² at the exact quality handoff, even in an unfinished lot", () => {
    const { a, run } = fixture();
    // 7 h mixing, 60 + 15 + 60 min truck, 18 h thawing, two 55 min films,
    // three 15 min inspections, two 60 min moves, 119 min impregnation and 40 min slitting.
    const firstRelease =
      420 + 60 + 15 + 60 + 1080 + 110 + 3 * 15 + 2 * 60 + 119 + 40;
    const release = WEEK - firstRelease;
    const exact = run([order(a, "A", { release })]);
    const short = run([order(a, "A", { release: release + 1 })]);
    expect(exact.lots[0]).toMatchObject({ status: "open", area: 500 });
    expect(exact.onTime).toBe(0);
    expect(short.lots[0].items.find((i) => i.kind === "slit")?.at).toBe(
      WEEK - 14,
    );
    expect(short.area).toBe(0);
  });

  it("rechecks machine qualifications instead of running a stale order on another line", () => {
    const { a, run } = fixture();
    const jobs = [order(a)];
    a.tapeStep.machines = a.tapeStep.machines.filter((id) => id !== a.tape.id);
    const stale = run(jobs);
    expect(stale.area).toBe(0);
    expect(stale.events).toHaveLength(0);
    expect(stale.issues.length).toBeGreaterThan(0);
  });

  it("pauses outtime in storage, including the empty return before withdrawal", () => {
    const { a, run } = fixture();
    const orders = [order(a)];
    const immediate = run(orders).lots[0],
      stored = run(orders, { coldMinutes: 600 }).lots[0];
    expect(stored.filmStart! - immediate.filmStart!).toBe(600 - 15);
    expect(stored.expires! - stored.filmStart!).toBe(80 * 60);
    expect(immediate.expires! - immediate.filmStart!).toBe(80 * 60);
  });

  it("queues concurrent batches for the same vehicle and laboratory", () => {
    const { a, c, site, run } = fixture();
    site.people.find((p) => p.id === "F06")!.skills.push("M3");
    const orders = [order(a, "A"), order(c, "C")];
    const scarce = run(orders),
      parallel = run(orders, { vehicles: 2, labSlots: 2 });
    const last = (lots: typeof scarce.lots) =>
      Math.max(...lots.map((l) => l.labEnd!));
    expect(last(scarce.lots)).toBeGreaterThan(last(parallel.lots));
    const firstLoads = (lots: typeof scarce.lots) =>
      lots.map((l) => Math.min(...l.units.map((u) => u.pickup!)));
    expect(new Set(firstLoads(scarce.lots)).size).toBe(2);
    expect(new Set(firstLoads(parallel.lots)).size).toBe(1);
    a.upper.lab!.capacity = 1;
    expect(last(run(orders, { labSlots: 2 }).lots)).toBe(last(scarce.lots));
  });

  it("releases the thaw area between batches and honors concurrent occupancy", () => {
    const { a, c, run } = fixture();
    const orders = [order(a, "A"), order(c, "C")];
    const limited = run(orders, { thawSlots: 5 });
    const normal = run(orders, { thawSlots: 8 });
    const id = a.upper.thaw.id;
    expect(limited.peak[id]).toBe(5);
    expect(normal.peak[id]).toBe(8);
    expect(limited.lots.every((l) => l.status === "complete")).toBe(true);
    const lastReady = (lots: typeof normal.lots) =>
      Math.max(...lots.map((l) => l.ready!));
    expect(lastReady(limited.lots)).toBeGreaterThan(lastReady(normal.lots));
  });

  it("holds the mixer for successive pickups when occupied spaces limit vehicle loads", () => {
    const { a, run } = fixture();
    const orders = [order(a)];
    const original = run(orders).lots[0];
    const pickup = a.upper.outbound;
    pickup.place!.occupied = pickup.capacity - 1;
    const partial = run(orders).lots[0];
    // Three pallets instead of one pickup require two more 60 min trips and 15 min returns.
    expect(partial.mixerFree! - original.mixerFree!).toBe(150);
    pickup.place!.occupied = pickup.capacity;
    const full = run(orders);
    expect(full.area).toBe(0);
    expect(full.lots[0].filmStart).toBeUndefined();
  });

  it.each(["freezerSlots", "thawSlots"] as const)(
    "requires capacity for all pallets in %s",
    (key) => {
      const { a, run } = fixture();
      const orders = [order(a)];
      const blocked = run(orders, { [key]: 2 });
      expect(blocked.area).toBe(0);
      expect(blocked.lots[0].filmStart).toBeUndefined();
      expect(run(orders, { [key]: 3 }).area).toBe(4000);
      expect(run(orders, { [key]: 2, packaging: "moulds" }).area).toBe(4000);
    },
  );

  it("respects a person's machine assignment even while their machine is idle", () => {
    const { c, site, run } = fixture();
    const operator = site.people.find((p) => p.id === "F06")!;
    operator.skills.push("M3");
    expect(run([order(c)]).lots[0].start).toBe(0);
    operator.assignment = "M1";
    expect(run([order(c)]).lots[0].start).toBe(480);
    operator.assignment = "M3";
    expect(run([order(c)]).lots[0].start).toBe(0);
  });

  it("keeps the third mixer idle until the skilled staff arrive", () => {
    const { c, run } = fixture();
    const orders = [order(c)];
    const gap = run(orders);
    expect(gap.lots[0].start).toBe(480);
    expect(run(orders, { crewBonus: 1 }).lots[0].start).toBe(0);
  });

  it("applies the Sat 22 to Sun 22 closure to production but keeps the mixers operating", () => {
    const { a, c, run } = fixture();
    const orders = [
      order(a, "A", { release: sat22 - 32 * 60 }),
      order(c, "C", { release: sat22 }),
    ];
    const closed = run(orders, { production24: false });
    const open = run(orders, { production24: true });
    const inStop = (e: WeekEvent) =>
      e.start < sun22 && e.end > sat22 && e.kind === "work";
    const operations = closed.events.filter(inStop);
    expect(operations.some((e) => e.assetId === "M3")).toBe(true);
    expect(
      operations.every((e) => e.assetId === "M3" || e.assetId === "M2"),
    ).toBe(true);
    expect(open.events.some((e) => inStop(e) && e.assetId === "S2")).toBe(true);
  });

  it("keeps laboratory and logistics calendars independent at the weekend", () => {
    const { a, run } = fixture();
    const orders = [order(a, "A", { release: sat22 })];
    // M2 finishes on Sunday morning, inside the 24-hour service closure.
    const labOnly = run(orders, { logistics24: false }).lots[0];
    const truckOnly = run(orders, { lab24: false }).lots[0];
    expect(labOnly.labEnd!).toBeLessThan(sun22);
    expect(labOnly.units[0].pickup!).toBeGreaterThanOrEqual(sun22);
    expect(truckOnly.units[0].pickup!).toBeLessThan(sun22);
    expect(truckOnly.labEnd!).toBeGreaterThanOrEqual(sun22);
  });

  it("batches equal-priority orders by resin and respects higher priority work", () => {
    const { a, b, run } = fixture();
    const jobs = [order(a, "A"), order(b, "B"), order(a, "C")];
    const byStart = (campaign: number) =>
      run(jobs, {}, campaign)
        .lots.sort((x, y) => x.start! - y.start!)
        .map((l) => l.orderId);
    expect(byStart(1)).toEqual(["A", "B", "C"]);
    expect(byStart(2)).toEqual(["A", "C", "B"]);
    jobs[1].priority = 1;
    expect(byStart(2)[0]).toBe("B");
  });

  it("charges the selected directional changeover rule only on its own machine", () => {
    const { a, b, run } = fixture();
    const jobs = [order(a, "A"), order(b, "B")];
    const mixer = a.upper.mixer;
    const rule = mixer.changeovers!.find(
      (r) => r.from === "H1" && r.to === "H2" && r.people === mixer.crew,
    )!;
    const before = run(jobs).lots.find((l) => l.orderId === "B")!;
    rule.cleaning += 37;
    const after = run(jobs).lots.find((l) => l.orderId === "B")!;
    expect(after.batchEnd! - before.batchEnd!).toBe(37);
  });

  it("cancels both service requests if the resin expires during the weekend stop", () => {
    const { a, b, run } = fixture();
    a.upper.material.outtime = 2;
    const result = run(
      [order(a, "A", { release: sat22 }), order(b, "B", { release: sat22 })],
      { logistics24: false, lab24: false },
    );
    // H1 expires 7 + 2 h into the stop. H2 finishes before the two services reopen.
    const [expired, waiting] = result.lots;
    expect(expired).toMatchObject({ status: "expired", end: sat22 + 9 * 60 });
    expect(
      result.events
        .filter((e) => e.lotId === expired.id && e.kind !== "loss")
        .every((e) => e.end <= expired.end!),
    ).toBe(true);
    expect(waiting.units[0].pickup).toBe(sun22);
    expect(waiting.labEnd).toBe(sun22 + 30 + 5);
  });

  it("stops a batch with insufficient outtime before film and prevents false output", () => {
    const { a, run } = fixture();
    a.upper.material.outtime = 12;
    const result = run([order(a)]);
    expect(result.area).toBe(0);
    expect(result.lots[0].status).toBe("expired");
    expect(result.lots[0].filmStart).toBeUndefined();
    expect(result.lots[0].usedKg).toBe(0);
  });
});

it("waits until a staffed shift to consume resin after a changeover at the weekend boundary", () => {
  const { a, run } = fixture();
  const r = run([order(a, "P", { release: 6070, batches: 2 })], {
    production24: false,
  });
  const lot = r.lots[1];
  const work = r.events.find(
    (e) =>
      e.kind === "work" && e.lotId === lot.id && e.assetId === a.upper.film.id,
  );
  expect(work?.start).toBe(9600);
  expect(lot.filmStart).toBe(work?.start);
});

it("retains freezer and mixer blocking intervals when the pending lot expires", () => {
  const { a, run } = fixture();
  a.upper.material.outtime = 25;
  const result = run([order(a, "P", { batches: 2 })], {
    freezerSlots: 3,
    coldMinutes: 3000,
  });
  const lot = result.lots[1];
  expect(lot.status).toBe("expired");
  const history = result.events.filter((e) => e.lotId === lot.id);
  for (const kind of ["blocked", "wait"]) {
    expect(
      history.some(
        (e) => e.kind === kind && e.start === lot.batchEnd && e.end === lot.end,
      ),
    ).toBe(true);
  }
  expect(history.find((e) => e.kind === "loss")?.assetId).toBe(
    a.upper.freezer.id,
  );
});
