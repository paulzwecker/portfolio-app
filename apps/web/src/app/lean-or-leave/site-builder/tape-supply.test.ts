import { describe, expect, it } from "vitest";
import { tapeStudy } from "./tape-supply.fixture";
import {
  readySets,
  scrapTotals,
  tapeAnswer,
  tapeSupplies,
} from "./tape-supply";
import { simulateWeek } from "./week-engine";
import { parseStudy, serializeStudy } from "./week-study";
import { routeForOrder, plannedQuantity } from "./commitment";
import { weekRoutes } from "./week-routes";
import { projectBom } from "./bom";
import { storedRecipe } from "./recipes";
import { productionRecipe, resizeProduction } from "./web-scrap";

function run(study: ReturnType<typeof tapeStudy>) {
  const { site, plan, options } = parseStudy(serializeStudy(study));
  const result = simulateWeek(site, plan, options);
  expect(result.issues).toEqual([]);
  const rows = tapeSupplies(result);
  return { result, rows, row: rows[0], lot: result.lots[0] };
}
describe("Tape line supply and headroom", () => {
  it.each([
    [undefined, 0, 3955, 4000, 1, "Fibre delivery"],
    [undefined, 45, 4000, 4000, 1, "Fibre delivery"],
    [undefined, 46, 4001, 4001, 1, "Fibre delivery"],
    ["O1", 0, 4085, 4085, 0, "Top film"],
    ["U1", 0, 4085, 4085, 0, "Bottom film"],
    ["U1", 130, 4085, 4085, 0, "Bottom film + Fibre delivery"],
    ["U1", 160, 4115, 4115, 0, "Fibre delivery"],
  ] as const)(
    "isolates film %s, creeler +%i min",
    (side, delay, ready, started, sets, last) => {
      const { row, rows, result, lot } = run(tapeStudy(side, delay));
      expect(readySets(rows, row)).toBe(sets);
      expect(row.last.join(" + ")).toBe(last);
      expect(row.ready).toBe(ready);
      expect(row.call.working).toBe(started);
      expect(row.gap).toBe(ready - 4000);
      expect(lot.tapeRuns![0].started).toBe(started);
      expect(result.area).toBe(1000);
      expect(result.support!.creelJobs[0]).toMatchObject({
        requested: 3850,
        start: 3850,
        loaded: 3895,
        arrived: 3955 + delay,
        station: 1,
        slots: [row.call.id],
      });
      expect(tapeAnswer(row, sets)).toContain(last);
    },
  );
  it.each([3764, 3765, 3766])(
    "lets a film use only the remaining margin at %i",
    (at) => {
      const { row, rows } = run(tapeStudy("U1", 0, false, at));
      expect(row.gap).toBe(at - 3765);
      expect(readySets(rows, row)).toBe(at <= 3765 ? 1 : 0);
      expect(row.call.working).toBe(Math.max(4000, at + 235));
    },
  );
  it("counts two delivered pairs once each, even with one shared creel", () => {
    const study = tapeStudy();
    const [order] = study.plan.orders;
    order.filmM = 1000;
    order.target = 2000;
    order.bookings!.push({ ...order.bookings![0], step: "T2", at: 4000 });
    const { rows } = run(study);
    expect(rows).toHaveLength(2);
    const [first, second] = [...rows].sort(
      (a, b) => a.call.working! - b.call.working!,
    );
    expect(readySets(rows, first)).toBe(2);
    expect(readySets(rows, second)).toBe(1);
    expect(second.need).toBe(first.call.finished);
    expect(second.jobs[0]).toBe(first.jobs[0]);
  });
  it("uses a full pair only once and keeps creeling independent of a late first film", () => {
    const study = tapeStudy("O1", 0, false, 4080);
    const [order] = study.plan.orders;
    order.bookings!.push({ ...order.bookings![1], step: "U1", at: 4300 });
    const { row, lot } = run(study);
    expect(row.call.fibreAt).toBeLessThan(lot.filmStart!);
    expect(row.call.working).toBeGreaterThanOrEqual(row.call.bottom!.at);
    expect(row.call.working).toBeGreaterThanOrEqual(row.call.top!.at);
    expect(lot.tapeRuns![0].parents).toEqual([
      row.call.top!.id,
      row.call.bottom!.id,
    ]);
  });
  it("shows a missing creel at cutoff without making rolls or booking an arrival", () => {
    const { row, lot, result } = run(tapeStudy(undefined, 9000));
    expect(row.ready).toBeUndefined();
    expect(row.last).toEqual(["Fibre delivery"]);
    expect(row.call.working).toBeUndefined();
    expect(lot.tapeRuns).toBeUndefined();
    expect(result.area).toBe(0);
    expect(result.support!.creelJobs[0].arrived).toBeUndefined();
  });
});
describe("Recipe loss across a complete order", () => {
  it("keeps all inputs and outputs on their own physical basis", () => {
    const study = tapeStudy(undefined, 0, true);
    const { site, plan } = study;
    const r = weekRoutes(site).routes.find(
      (a) => a.id === plan.orders[0].routeId,
    )!;
    const route = routeForOrder(r, plan.orders[0])!;
    expect(plannedQuantity(route, plan.orders[0])).toBe(980);
    const { lot, result, row } = run(study);
    expect(serializeStudy(study)).toEqual(
      serializeStudy(parseStudy(serializeStudy(study))),
    );
    expect(lot.kg).toBe(245);
    expect(lot.units.reduce((n, u) => n + u.kg, 0)).toBe(245);
    expect(lot.usedKg).toBeCloseTo((2 * 1230 * 750) / 12000);
    for (const f of lot.filmRuns!) {
      expect(f.webDraw).toMatchObject({
        goodM: 1200,
        startupM: 20,
        changeoverM: 10,
      });
      expect(f.inputs.find((i) => i.unit === "m")!.amount).toBeCloseTo(1230);
      expect(f.inputs.find((i) => i.unit === "pcs")!.amount).toBe(1);
    }
    const [t] = lot.tapeRuns!;
    expect(t).toMatchObject({
      rolls: 2,
      upperUsedM: 1050,
      lowerUsedM: 1050,
      fibreUsedM: 1050,
      startupScrapM: 20,
      changeoverScrapM: 30,
    });
    expect(t.fibreUsedKg).toBeCloseTo(168);
    expect(t.returns!.map((r) => r.metres)).toEqual([150, 150]);
    expect(
      lot.items.filter((r) => r.kind === "tape").map((r) => r.area),
    ).toEqual([500, 500]);
    expect(result.plannedArea).toBe(980);
    expect(result.area).toBe(980);
    expect(
      scrapTotals([lot]).map((s) => [s.name, s.startup, s.changeover]),
    ).toEqual([
      ["Mixing", 2, 3],
      ["Slitting", 10, 10],
      ["Film", 40, 20],
      ["Tape", 20, 30],
    ]);
    expect(tapeAnswer(row)).toContain(
      "Film · Lot scrap 40 m startup + 20 m changeover",
    );
  });
  it("uses the ordered film length if the reference is too short for the two ends", () => {
    const study = tapeStudy();
    const [order] = study.plan.orders;
    const find = () =>
      weekRoutes(study.site).routes.find((r) => r.id === order.routeId)!;
    const r = find();
    const tape = storedRecipe(r.tape, r.upper.product.id, r.tapeStep.id)!;
    Object.assign(
      tape,
      projectBom(tape, { ...tape.web!, lengthM: 1000, rolls: 1 }),
      { startupScrapM: 10, changeoverScrapM: 5 },
    );
    const slit = storedRecipe(r.slitter, r.upper.product.id, r.slitStep.id)!;
    slit.inputs.find((i) => i.materialId === r.rollMaterial.id)!.amount = 1000;
    const route = find();
    expect(route).toBeDefined();
    expect(
      routeForOrder(route, {
        ...order,
        filmM: undefined,
        filmRolls: undefined,
        filmCampaign: undefined,
      }),
    ).toBeUndefined();
    expect(routeForOrder(route, { ...order, filmM: 1014 })).toBeUndefined();
    order.filmM = 1500;
    const { lot, result } = run(study);
    const [roll] = lot.tapeRuns!;
    expect(roll.rolls).toBe(1);
    expect(roll.upperUsedM).toBeCloseTo(1015, 8);
    expect(roll.lowerUsedM).toBeCloseTo(1015, 8);
    expect(result.area).toBe(1000);
  });
  it("cannot wind a second 500 m roll when the pair lacks the two ends", () => {
    const study = tapeStudy(undefined, 0, true);
    const order = study.plan.orders[0];
    order.filmM = 1049;
    order.target = 490;
    const short = run(study);
    expect(short.lot.tapeRuns![0].rolls).toBe(1);
    expect(short.result.area).toBe(490);
    order.filmM = 1050;
    order.target = 980;
    expect(run(study).result.area).toBe(980);
  });
  it("resizes active production once without stretching fixed phases or per-roll items", () => {
    const { site, plan } = tapeStudy(undefined, 0, true);
    const route = weekRoutes(site).routes.find(
      (a) => a.id === plan.orders[0].routeId,
    )!;
    const raw = structuredClone(
      storedRecipe(route.tape, route.upper.product.id, route.tapeStep.id)!,
    );
    delete raw.speedMPerMinute;
    raw.phases = [
      { name: "Setup", minutes: 10 },
      { name: "Wind", minutes: 100 },
      { name: "Cleaning", minutes: 5 },
    ];
    const projected = resizeProduction(productionRecipe(raw), {
      ...raw.web!,
      rolls: 3,
    });
    expect(projected.phases.map((p) => p.minutes)).toEqual([10, 155, 5]);
    expect(projected.inputs.find((i) => i.unit === "m")!.amount).toBeCloseTo(
      1550,
    );
    expect(projected.inputs.find((i) => i.unit === "pcs")!.amount).toBe(3);
  });
});
