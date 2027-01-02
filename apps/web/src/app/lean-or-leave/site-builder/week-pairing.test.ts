import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { simulateWeek } from "./week-engine";
import { weekRoutes } from "./week-routes";

function fixture(filmM: number) {
  const { site, plan, options } = baselineV7Study();
  const [order] = plan.orders;
  plan.orders = [order];
  delete order.target;
  delete order.tolerance;
  order.batches = 2;
  order.filmM = filmM;
  order.filmRolls = {
    dailyM: 12000,
    packMinutes: 5,
    labelMinutes: 2,
    directMinutes: 60,
  };
  order.filmCampaign = {
    mode: "fixed",
    setSize: 4,
    minLeadMinutes: 60,
    crossBatch: true,
    rollChangeMinutes: 3,
  };
  const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
  function run() {
    const result = simulateWeek(site, plan, options);
    expect(result.issues).toEqual([]);
    const lots = result.lots;
    const tape = lots.flatMap((l) => l.tapeRuns ?? []);
    const rows = lots.flatMap((l) => l.items);
    const parents = tape.flatMap((t) => t.parents);
    expect(new Set(parents).size).toBe(parents.length);
    for (const job of tape) {
      const inputs = job.parents.map((id) => rows.find((r) => r.id === id)!);
      expect(inputs.map((i) => i.kind)).toEqual(["upper", "lower"]);
      expect(job.started).toBeGreaterThanOrEqual(
        Math.max(
          job.creelAt,
          ...inputs.flatMap((i) => [i.release!, i.available!]),
        ),
      );
      for (const row of inputs) {
        expect(job.draws.at(-1)!.end).toBeLessThanOrEqual(row.expires);
        if (job.finished) expect(row.consumed).toBe(job.wound.at(-1));
      }
    }
    return { lots, tape, rows };
  }
  return { order, route, options, run };
}

describe("Pair physical films at the tape line", () => {
  it("uses the last available bottom film in the donor lot after another slot took its original partner", () => {
    const { lots, tape } = fixture(1200).run();
    expect(lots.map((l) => [l.status, l.usedKg, l.area])).toEqual([
      ["complete", 225, 2000],
      ["complete", 225, 1000],
    ]);
    expect(tape.map((t) => t.parents)).toEqual([
      ["A01-1-O1", "A01-1-U1"],
      ["A01-1-O2", "A01-2-U1"],
      ["A01-2-O1", "A01-2-U2"],
    ]);
    expect(tape.flatMap((t) => t.returns ?? [])).toHaveLength(6);
    expect(
      tape
        .flatMap((t) => t.returns ?? [])
        .every((r) => r.metres === 200 && r.status === "frozen"),
    ).toBe(true);
  });

  it.each([true, false])(
    "honours both the booking and the exchange permission (%s)",
    (allow) => {
      const { order, route, run } = fixture(1000);
      order.filmRolls!.directMinutes = 9000;
      order.filmCampaign!.crossBatch = allow;
      order.bookings = [
        { assetId: route.upper.film.id, step: "U1", batch: 1, at: 2913 },
        { assetId: route.upper.film.id, step: "U2", batch: 1, at: 2881 },
        { assetId: route.upper.film.id, step: "U1", batch: 2, at: 2949 },
        { assetId: route.upper.film.id, step: "O2", batch: 2, at: 3000 },
      ];
      const { lots, tape } = run();
      expect(lots.map((l) => l.status)).toEqual(["complete", "complete"]);
      expect(tape).toHaveLength(4);
      for (const b of order.bookings) {
        const id = "A01-" + b.batch + "-" + b.step;
        expect(
          lots[b.batch - 1].filmRuns!.find((r) => r.id === id)!.started,
        ).toBeGreaterThanOrEqual(b.at);
      }
      if (allow) {
        expect(tape.find((t) => t.id === "A01-1-T1")?.parents).toEqual([
          "A01-1-O1",
          "A01-2-U2",
        ]);
        expect(tape.find((t) => t.id === "A01-2-T2")?.parents).toEqual([
          "A01-2-O2",
          "A01-2-U1",
        ]);
      } else {
        for (const t of tape)
          expect(t.parents).toEqual([
            t.id.replace("-T", "-O"),
            t.id.replace("-T", "-U"),
          ]);
      }
    },
  );

  it.each([true, false])(
    "stops a running tape when its borrowed bottom roll expires (isolation %s)",
    (isolate) => {
      const { route, options, run } = fixture(2500);
      options.isolateExpiredRolls = isolate;
      route.lowerMaterial.outtime = 194 / 60;
      const {
        lots,
        tape: [job],
        rows,
      } = run();
      const [owner, donor] = lots;
      const lower = donor.items.find((i) => i.kind === "lower")!;
      expect(job.parents).toEqual(["A01-1-O1", lower.id]);
      expect(lower.removedAt).toBe(lower.expires);
      expect(lower.consumed).toBeUndefined();
      expect(job.wound).toHaveLength(2);
      expect(job.draws.at(-1)!.end).toBe(lower.expires);
      expect(job.upperUsedM).toBeGreaterThan(1000);
      expect(job.upperUsedM).toBeLessThan(1500);
      expect(job.finished).toBeUndefined();
      const output = rows.filter((i) => i.kind === "tape");
      expect(output.map((i) => i.at)).toEqual(job.wound);
      expect(output.every((i) => i.expires === lower.expires)).toBe(true);
      expect(owner.status).toBe("expired");
      expect(donor.status).toBe("expired");
      if (isolate) {
        expect(
          owner.rollLosses!.find((l) => l.itemId === lower.id)?.bundles,
        ).toBe(3);
        expect(owner.rollLosses!.reduce((sum, l) => sum + l.area, 0)).toBe(
          owner.plannedArea,
        );
      }
    },
  );
});
