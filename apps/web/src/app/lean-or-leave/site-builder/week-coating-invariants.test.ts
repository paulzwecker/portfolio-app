import { describe, expect, it } from "vitest";
import { simulateWeek } from "./week-engine";
import { chainStudy } from "./week-resin-chain.fixture";
import { weekRoutes } from "./week-routes";
import { parseStudy, serializeStudy } from "./week-study";

function example(quantity: number, changeMinutes = 4) {
  const study = chainStudy();
  const { material } = weekRoutes(study.site).routes[0].upper;
  material.packVariants![0].quantity = quantity;
  material.thaw = 2;
  study.options.thawSlots = 6;
  study.options.freezerSlots = 34;
  study.plan.orders[0].filmTrial = { changeMinutes, stagingMinutes: 0 };
  return study;
}
function run(study: ReturnType<typeof example>) {
  const week = simulateWeek(study.site, study.plan, study.options);
  expect(week.issues).toEqual([]);
  return week;
}
describe("Film container ledger", () => {
  it("empties a barrel before switching, including a non-integral boundary and a pallet change on the next film", () => {
    const study = example(25);
    const {
      lots: [lot],
    } = run(study);
    const [upper, lower] = lot.filmRuns!;
    const [one, two] = lot.units;
    const at = upper.coatingAt!;
    expect(upper.draws).toEqual([
      {
        unitId: one.id,
        first: 1,
        last: 1,
        start: at,
        end: at + 19,
        kg: 25,
        leftKg: 0,
      },
      {
        unitId: one.id,
        first: 2,
        last: 2,
        start: at + 23,
        end: at + 34,
        kg: 15,
        leftKg: 10,
      },
    ]);
    expect(upper).toMatchObject({
      changes: 1,
      coatingMinutes: 30,
      changeMinutes: 4,
      usedKg: 40,
    });
    expect(lower.draws).toMatchObject([
      { unitId: one.id, first: 2, last: 2, kg: 10, leftKg: 0 },
      { unitId: two.id, first: 1, last: 1, kg: 25, leftKg: 0 },
      { unitId: two.id, first: 2, last: 2, kg: 5, leftKg: 20 },
    ]);
    expect(one.consumed).toBe(lower.draws[0].end);
    expect(lower).toMatchObject({
      changes: 2,
      coatingMinutes: 30,
      changeMinutes: 8,
      usedKg: 40,
    });
    expect(lot.items.find((item) => item.id === lower.id)!.parents).toEqual([
      one.id,
      two.id,
    ]);
    for (const task of lot.filmRuns!) {
      for (const [i, draw] of task.draws.entries()) {
        expect(draw.end).toBeGreaterThan(draw.start);
        if (i) expect(draw.start - task.draws[i - 1].end).toBe(4);
      }
    }
    expect(lot.filmRuns!.reduce((sum, r) => sum + r.changes, 0)).toBe(19);
  });
  it("respects a rounded container boundary when two coating phases are separated by an inspection", () => {
    const study = example(25);
    const { film, filmRecipe } = weekRoutes(study.site).routes[0].upper;
    film.recipes = [
      {
        ...filmRecipe,
        phases: [
          { name: "Setup", minutes: 15 },
          { name: "Production", minutes: 19 },
          { name: "Inspection", minutes: 10 },
          { name: "Produktion", minutes: 11 },
          { name: "Cleaning", minutes: 10 },
        ],
      },
    ];
    const {
      lots: [lot],
      events,
    } = run(study);
    const first = lot.filmRuns![0];
    expect(first).toMatchObject({
      coatingMinutes: 30,
      changeMinutes: 4,
      usedKg: 40,
      changes: 1,
    });
    const starts = first.coatingAt!;
    expect(first.draws).toMatchObject([
      { kg: 25, first: 1, last: 1, start: starts, end: starts + 19, leftKg: 0 },
      {
        kg: 15,
        first: 2,
        last: 2,
        start: starts + 33,
        end: starts + 44,
        leftKg: 10,
      },
    ]);
    const waits = events.filter(
      (e) =>
        e.itemId === first.id &&
        e.kind === "work" &&
        /Inspection|Container change/.test(e.label),
    );
    expect(waits).toHaveLength(2);
    expect(waits[0].start).toBe(starts + 19);
    expect(waits[1].end).toBe(starts + 33);
  });
  it("resumes a paused container change without charging for the pause or drawing from the new container early", () => {
    const study = example(68);
    const base = run(study).lots[0].filmRuns![1];
    const at = base.draws[0].end;
    study.options.outageAsset = "F1";
    study.options.outageStart = at + 1;
    study.options.outageMinutes = 17;
    const {
      lots: [lot],
      events,
    } = run(study);
    const lower = lot.filmRuns![1];
    expect(lower).toMatchObject({
      changes: 1,
      coatingMinutes: 30,
      changeMinutes: 4,
      usedKg: 40,
      finished: base.finished! + 17,
    });
    expect(lower.draws).toMatchObject([
      { kg: 28, leftKg: 0, end: at },
      { kg: 12, leftKg: 56, start: at + 21 },
    ]);
    expect(
      events.filter(
        (e) => e.itemId === lower.id && e.label.includes("Container change"),
      ),
    ).toMatchObject([
      { start: at, end: at + 1 },
      { start: at + 18, end: at + 21 },
    ]);
    const reopened = run(parseStudy(serializeStudy(study))).lots[0];
    expect(reopened.filmRuns).toEqual(lot.filmRuns);
  });
  it("keeps a sub-minute draw inside the coating window when the exchange takes no time", () => {
    const upper = run(example(39.99, 0)).lots[0].filmRuns![0];
    expect(upper).toMatchObject({
      changes: 1,
      coatingMinutes: 30,
      changeMinutes: 0,
      usedKg: 40,
    });
    expect(upper.draws).toMatchObject([
      { first: 1, kg: 39.99, leftKg: 0, end: upper.coatedAt },
      { first: 2, start: upper.coatedAt! - 1, end: upper.coatedAt },
    ]);
    expect(upper.draws[1].kg).toBeCloseTo(0.01, 8);
    expect(upper.draws[1].leftKg).toBeCloseTo(39.98, 8);
  });
  it.each([0, 4])(
    "retains the actual remainder of a partially filled final barrel with %i minutes per change",
    (changeMinutes) => {
      const {
        lots: [lot],
        remainders,
      } = run(example(68, changeMinutes));
      expect(lot.status).toBe("complete");
      const final = lot.units.at(-1)!;
      expect(final.fill).toMatchObject({ containers: 2, lastKg: 24 });
      expect(final).toMatchObject({ kg: 92, usedKg: 72 });
      expect(final.consumed).toBeUndefined();
      expect(lot.filmRuns!.at(-1)!.draws.at(-1)).toMatchObject({
        unitId: final.id,
        first: 2,
        last: 2,
        kg: 4,
        leftKg: 20,
      });
      expect(lot.filmRuns!.reduce((sum, r) => sum + r.changes, 0)).toBe(7);
      expect(lot.filmRuns!.reduce((sum, r) => sum + r.changeMinutes, 0)).toBe(
        7 * changeMinutes,
      );
      expect(lot.usedKg).toBe(480);
      expect(remainders).toEqual([
        { materialId: "h1", unit: "kg", kept: 20, scrap: 0 },
      ]);
    },
  );
});
