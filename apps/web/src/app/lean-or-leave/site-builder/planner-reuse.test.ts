import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { releasedOee } from "./baseline-v7";
import { departmentStaff } from "./department-staff";
import { PlannerLog } from "./planner-log";
import { CapacityTable, ColdChain } from "./planning-results";
import { Schedule } from "./planning-schedule";
import { planningReport } from "./production-plan";
import { defaultSupport } from "./support";
import { machineCapacity, plannedOperations } from "./week-capacity";
import { planningRoutes } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { filmReuseStudy } from "./week-reuse.fixture";

function example() {
  const study = filmReuseStudy();
  const { site, plan, options } = study;
  site.planner = {
    minutes: 30,
    sequence: "due",
    recovery: "review",
    reviewMinutes: 10,
  };
  site.support = { ...defaultSupport(), enabled: false };
  site.departmentStaff = departmentStaff(site);
  const [first, second] = plan.orders;
  second.filmReuse = { mode: "prefer", changeMinutes: 7, beforeMix: true };
  const input = { ...study, weeks: 1, backlog: false };
  const run = () => {
    const report = planningReport(input);
    expect(report.issues).toEqual([]);
    return report;
  };
  return { input, site, plan, options, first, second, run };
}

describe("Planning with returned film", () => {
  it.each([
    { length: 600, target: 600, coated: 3200, skipped: 2 },
    { length: 500, target: 1000, coated: 5200, skipped: 0 },
    { length: 800, target: 800, coated: 5200, skipped: 0 },
  ])(
    "counts only physical coating and winding at $length m per roll",
    ({ length, target, coated, skipped }) => {
      const { input, second, run } = example();
      delete second.filmReuse!.beforeMix;
      Object.assign(second, { tapeM: length, target });
      const { run: result, operations } = run();
      expect(result.lots[1].status).toBe("complete");
      const lines = releasedOee(input, result);
      expect(lines.find((line) => line.id === "F2")!.metres).toBe(coated);
      expect(lines.find((line) => line.id === "T2")!.metres).toBe(900 + target);
      expect(operations.filter((o) => o.skipped)).toHaveLength(skipped);
      expect(
        operations.find((o) => o.orderId === second.id && o.step === "mix")!
          .work,
      ).toBeGreaterThan(0);
    },
  );
  it("keeps skipped targets without assigning any mixer or coating time", () => {
    const { site, options, second, run } = example();
    const report = run();
    const { run: result, operations } = report;
    const [source, supplied] = result.lots;
    expect(supplied.mixCheck?.skipped).toBe(true);
    expect(supplied.batchEnd).toBeUndefined();
    expect(supplied.labEnd).toBeUndefined();
    expect(supplied.status).toBe("complete");
    const slot = result.planning!.slots.find((s) => s.lotId === supplied.id)!;
    expect(slot).toMatchObject({ manual: false, releasedAt: second.release });
    expect(slot.readyAt).toBeUndefined();
    expect(
      result.planning!.decisions.filter((d) => d.lotId === supplied.id),
    ).toEqual([
      expect.objectContaining({
        at: second.release,
        action: "Release mixer slot",
      }),
    ]);
    const skipped = operations.filter((o) => o.skipped);
    expect(skipped.map((o) => o.step).sort()).toEqual(["O1", "U1", "mix"]);
    for (const op of skipped) {
      expect(op.complete).toBe(true);
      expect(op.actualStart).toBeUndefined();
      expect(op.actual).toEqual([]);
      expect(op.plannedEnd).toBeGreaterThan(op.plannedStart);
    }
    const retro = plannedOperations(
      site,
      report.plans,
      result,
      result,
      options,
    );
    expect(
      retro
        .filter((o) => o.skipped)
        .every((o) => o.plannedEnd > o.plannedStart),
    ).toBe(true);
    expect(
      result.events.filter(
        (e) => e.lotId === supplied.id && ["M2", "F2"].includes(e.assetId),
      ),
    ).toEqual([]);
    const rows = machineCapacity(site, options, result, operations, 0, WEEK);
    const mixer = rows.find((row) => row.asset.id === "M2")!;
    expect(mixer.work).toBe(source.batchEnd! - source.start!);
    expect(mixer.booked).toBeGreaterThan(mixer.work);
    const before = operations.map((o) => o.planned);
    delete second.filmReuse!.beforeMix;
    expect(run().operations.map((o) => o.planned)).toEqual(before);
  });

  it("identifies skipped work in the schedule, planning log and stock views", () => {
    const { input, site, options, plan, run } = example();
    const report = run();
    const { run: result, operations } = report;
    const [, supplied] = result.lots;
    const rows = machineCapacity(site, options, result, operations, 0, WEEK);
    const noop = () => {};
    const text = (element: ReactElement) =>
      renderToStaticMarkup(element)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
    expect(
      text(createElement(PlannerLog, { site, run: result, inspect: noop })),
    ).toContain("1 freed by returned film");
    expect(
      text(createElement(CapacityTable, { input, report, open: noop })),
    ).toContain("2 skipped");
    const schedule = text(
      createElement(Schedule, {
        site,
        plan,
        report,
        rows,
        asset: "M2",
        week: 1,
        selection: operations.find((o) => o.skipped && o.step === "mix")!.id,
        showRun: true,
        production24: false,
        filterState: { day: -1 },
        edit: noop,
        pick: noop,
        choose: noop,
        inspect: noop,
        cold: noop,
        setFilter: noop,
        review: noop,
        clearTrace: noop,
        toggleOverlay: noop,
      }),
    );
    expect(schedule).toContain("Simulated · Skipped Returned film");
    expect(schedule).not.toContain("No start");
    const cold = text(
      createElement(ColdChain, {
        site,
        options,
        report,
        routes: planningRoutes(site).routes,
        week: 1,
        frozen: false,
        view: { lotId: supplied.id },
        setView: noop,
        open: noop,
        openOrder: noop,
        change: noop,
      }),
    );
    expect(cold).toContain("Mix skipped");
    expect(cold).not.toContain("Lab release Pending");
  });

  it("brings a prepared batch into a released slot only after a staffed review", () => {
    const { site, plan, options, first, second } = example();
    plan.orders.push({ ...first, id: "C", release: second.release, due: 9500 });
    const gap = { unit: "hours" as const, value: 0 };
    plan.rules = {
      film: gap,
      tape: gap,
      slit: gap,
      cadence: { ...gap, value: 1 },
    };
    const result = simulateWeek(site, plan, options);
    expect(result.issues).toEqual([]);
    const [, skipped, next] = result.lots;
    const slot = result.planning!.slots.find((s) => s.lotId === next.id)!;
    expect(skipped.mixCheck?.skipped).toBe(true);
    expect(next.start).toBe(second.release + site.planner!.reviewMinutes);
    expect(slot.revision).toBe(next.start);
    expect(slot.at).toBeGreaterThan(next.start!);
    expect(
      result.planning!.decisions.find((d) => d.to !== undefined),
    ).toMatchObject({
      lotId: next.id,
      at: second.release,
      finished: next.start,
      action: "Bring prepared batch forward",
    });
    site.planner!.recovery = "fixed";
    const fixed = simulateWeek(site, plan, options);
    expect(fixed.lots[2].start).toBe(slot.at);
    expect(fixed.planning!.slots[1].releasedAt).toBe(second.release);
  });

  it("never treats film retrieval as a mixer interrupted by an outage", () => {
    const { plan, first, second, run, options } = example();
    plan.orders.push({
      ...first,
      id: "C",
      release: second.release + 200,
      due: 9500,
    });
    Object.assign(options, {
      outageAsset: "M2",
      outageStart: second.release + 20,
      outageMinutes: 60,
    });
    const { run: result } = run();
    const [, supplied] = result.lots;
    expect(supplied.mixCheck?.skipped).toBe(true);
    expect(supplied.start).toBeLessThan(options.outageStart!);
    expect(supplied.end).toBeGreaterThan(
      options.outageStart! + options.outageMinutes!,
    );
    expect(
      result.planning!.decisions.some(
        (d) => d.reason === "Review after mixer restart",
      ),
    ).toBe(false);
  });

  it("honours an explicit mixer appointment even when both films can be replaced", () => {
    const { second, run } = example();
    second.bookings = [{ batch: 1, step: "mix", assetId: "M2", at: 3000 }];
    const { run: result, operations } = run();
    const slot = result.planning!.slots[1];
    expect(slot.manual).toBe(true);
    expect(slot.releasedAt).toBeUndefined();
    expect(result.lots[1].start).toBeGreaterThanOrEqual(3000);
    expect(
      operations.find((o) => o.orderId === second.id && o.step === "mix")!.work,
    ).toBeGreaterThan(0);
  });

  it("counts real coating when retrieval takes longer than making fresh film", () => {
    const { second, run } = example();
    second.filmReuse!.mode = "economic";
    second.filmReuse!.changeMinutes = 500;
    const { run: result, operations } = run();
    const batch = result.lots[1];
    expect(batch.mixCheck?.skipped).toBe(false);
    for (const film of batch.filmRuns!) {
      expect(film.reuse?.replacesFilm).toBe(true);
      expect(film.reuse?.reserved).toBeUndefined();
    }
    expect(operations.some((o) => o.skipped)).toBe(false);
    expect(
      operations
        .filter((o) => o.orderId === second.id && o.assetId === "F2")
        .every((o) => o.complete && o.work > 0),
    ).toBe(true);
  });
});
