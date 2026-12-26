import { staggeredTrial } from "./legacy-schedule.fixture";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { stockHistory } from "./buffer-history";
import { planningReport } from "./production-plan";
import { dailyPeaks, ordersToCheck } from "./result-links";
import { planningRoutes } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";

describe("Results drill-down", () => {
  it("counts an incomplete multi-lot order once and picks the lot explaining the status", () => {
    const { site, plan, options } = baselineV7Study();
    const run = simulateWeek(site, plan, options);
    const rows = ordersToCheck([plan], run);
    expect(rows.length).toBe(run.totalOrders - run.onTime);
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.id === "A17")?.lot.status).toBe("open");
    const late = rows.find((r) => r.id === "A22")!;
    expect(late.status).toBe("Late");
    expect(late.lot.id).toBe("A22-1");
    expect(late.lot.end! - late.due).toBe(18 * 60 + 48);
    const freezer = site.assets.find((a) => a.kind === "freezer")!;
    expect(dailyPeaks(stockHistory(run, freezer.id, 1))).toEqual([
      0, 4, 7, 4, 7, 7, 7,
    ]);
  });

  it("distinguishes releases of the same order in different weeks", () => {
    const base = baselineV7Study();
    const trial = staggeredTrial(base, planningRoutes(base.site).routes);
    const { run, plans } = planningReport({
      ...trial,
      weeks: 4,
      repeat: true,
      backlog: false,
    });
    const rows = ordersToCheck(plans, run);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    const later = rows.filter((r) => r.id.startsWith("W2-"));
    expect(later.length).toBeGreaterThan(0);
    for (const row of later) {
      expect(row.lot.orderId).toBe(row.id);
      expect(row.due).toBe(
        WEEK + plans[1].orders.find((o) => "W2-" + o.id === row.id)!.due,
      );
    }
    const freezer = base.site.assets.find((a) => a.kind === "freezer")!;
    const history = stockHistory(run, freezer.id, 2);
    expect(Math.max(...dailyPeaks(history))).toBe(history.peak);
  });

  it("uses half-open day boundaries, including short stays and overnight stock", () => {
    const span = (start: number, end: number, units: number) => ({
      start,
      end,
      segments: [{ kind: "resin" as const, level: units, units }],
    });
    expect(
      dailyPeaks({
        spans: [span(1439, 1440, 6), span(2800, 2900, 3), span(3000, 3001, 4)],
      }),
    ).toEqual([6, 3, 4, 0, 0, 0, 0]);
  });
});

it("shows a full opening balance even when no new lots can enter the freezer", () => {
  const base = baselineV7Study();
  const trial = staggeredTrial(base, planningRoutes(base.site).routes);
  const { run } = planningReport({
    ...trial,
    options: { ...trial.options, freezerOpening: 120 },
    weeks: 3,
    backlog: false,
  });
  const freezer = base.site.assets.find((a) => a.kind === "freezer")!;
  expect(stockHistory(run, freezer.id, 2)).toMatchObject({
    opening: 120,
    peakBooked: 120,
    peak: 0,
  });
});
