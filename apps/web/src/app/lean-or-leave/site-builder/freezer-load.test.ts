import { exampleSchedule } from "./example-schedule";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { filmMargins, stockHistory } from "./buffer-history";
import { loadJourney } from "./freezer-load";
import { planningReport, storageReport } from "./production-plan";
import { WEEK } from "./week-model";
import { focusedEvent } from "./week-review";

describe("Freezer drilldown", () => {
  it("explains physical stock and follows the selected film from its peak into the next week", () => {
    const study = baselineV7Study();
    const trial = exampleSchedule(study.site, study.options);
    const report = planningReport({ ...trial, weeks: 3, backlog: false });
    const { run } = report;
    const stock = (t: number) =>
      storageReport(trial.site, trial.options, run, t)[0];
    const tuesday = stock(WEEK + 1440);
    expect(tuesday).toMatchObject({ stored: 46, booked: 51, free: 69 });
    expect(
      [...tuesday.present.values()].flatMap((ids) => [...ids]),
    ).toHaveLength(46);
    const { peak, peakAt } = stockHistory(run, tuesday.asset.id, 2);
    const at = WEEK + peakAt;
    const store = stock(at);
    expect(peak).toBe(120);
    expect(store.counts.film).toBe(peak);
    const holds = [...store.present.values()].flatMap((ids) => [...ids]);
    expect(new Set(holds).size).toBe(peak);
    const lot = run.lots.find((l) => l.id === "W1-A01-1")!;
    const id = lot.id + "-O1";
    expect(store.present.get(lot.id)).toContain(id);
    const { trip, storage, point, load } = loadJourney(
      lot,
      id,
      run.events,
      at,
      store.asset.id,
    );
    expect(storage).toMatchObject({
      kind: "storage",
      assetId: store.asset.id,
      itemId: id,
    });
    expect(stock(load!.exit!).present.get(lot.id)).not.toContain(id);
    expect(trip).toMatchObject({
      transportPhase: "loaded",
      from: "RT",
      to: "T2",
      itemId: id,
    });
    expect(point).toMatchObject({
      lotId: lot.id,
      itemId: id,
      minute: 2 * WEEK - 305,
    });
    expect(focusedEvent(run.events, point)).toBe(trip);
    const pair = filmMargins(report).get(lot.id)![0];
    expect(pair.target - pair.release!).toBe(164 * 60 + 2);
    expect(pair.target - pair.available!).toBe(4 * 60 + 3);
    const lower = loadJourney(
      lot,
      lot.id + "-U1",
      run.events,
      at,
      store.asset.id,
    );
    expect(lower.point?.itemId).toBe(lot.id + "-U1");
    expect(lower.trip).toBe(trip);
    expect(lower.trip?.itemIds).toContain(lot.id + "-U1");
    expect(focusedEvent(run.events, lower.point)).toBe(trip);
    expect(lot.status).toBe("complete");
  });
});
