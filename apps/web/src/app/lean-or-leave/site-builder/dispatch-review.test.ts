import { staggeredTrial } from "./legacy-schedule.fixture";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { dispatchWeek, streamCategory } from "./dispatch-review";
import { planningReport } from "./production-plan";
import { planningRoutes } from "./week-defaults";
import { tripProgress, WeekMap } from "./week-map";
import { WEEK, type WeekEvent } from "./week-model";
import {
  deliveryEvidence,
  focusedEvent,
  precedingUse,
  replayPoint,
  shiftAt,
  shiftLog,
} from "./week-review";

describe("Dispatch review", () => {
  it("reconciles all weeks with the planning run, keeping defect cuts separate from productive work", () => {
    const study = baselineV7Study();
    study.plan.orders = study.plan.orders.slice(0, 1);
    const trial = staggeredTrial(study, planningRoutes(study.site).routes);
    const report = planningReport({ ...trial, weeks: 3, backlog: false });
    expect(report.issues).toEqual([]);
    const summaries = [1, 2, 3].map((week) => dispatchWeek(report, week));
    const total = (
      key: "work" | "stop" | "setup" | "loaded" | "empty" | "handling",
    ) => summaries.reduce((n, row) => n + row[key], 0);
    const minutes = (events: WeekEvent[]) =>
      events.reduce((n, e) => n + e.end - e.start, 0);
    expect(total("work") + total("stop") + total("setup")).toBe(
      minutes(report.operations.flatMap((op) => op.actual)),
    );
    expect(total("stop")).toBeGreaterThan(0);
    expect(total("stop")).toBe(
      minutes(report.run.events.filter((e) => e.stopIndex !== undefined)),
    );
    expect(total("loaded") + total("empty") + total("handling")).toBe(
      minutes(report.run.events.filter((e) => e.transportPhase)),
    );
    const [lot] = report.run.lots;
    for (const week of summaries) {
      const entry = week.lots.find((row) => row.lot.id === lot.id)!;
      expect(entry.due).toBe(trial.plan.orders[0].due);
      expect(entry.missed).toBe(
        lot.status !== "complete" || lot.end! > entry.due!,
      );
    }
    const empty = summaries[2].events
      .get(lot.id)!
      .find((e) => e.transportPhase === "empty")!;
    expect(streamCategory(empty)).toBe("empty");
    const point = replayPoint(lot, empty);
    expect(focusedEvent(structuredClone(report.run.events), point)).toEqual(
      empty,
    );
    expect(
      focusedEvent(report.run.events, { ...point, lotId: "unrelated" }),
    ).toBeUndefined();
    const html = renderToStaticMarkup(
      createElement(WeekMap, {
        site: study.site,
        run: report.run,
        week: 3,
        minute: empty.start,
        initialStation: empty.assetId,
        focus: empty,
        seek: () => {},
      }),
    );
    expect(html).toContain('min="' + 2 * WEEK + '" max="' + 3 * WEEK + '"');
    expect(html).toContain("Empty approach");
    expect(html).toContain(empty.driverId);
    expect(html).not.toContain("returning empty");
  });
  it("preserves position when a loaded trip resumes after a shutdown", () => {
    const a: WeekEvent = {
      lotId: "A",
      assetId: "M1",
      kind: "move",
      label: "To freezer",
      start: 0,
      end: 5,
      progressStart: 0,
      progressEnd: 0.25,
    };
    const b = {
      ...a,
      start: 1445,
      end: 1460,
      progressStart: 0.25,
      progressEnd: 1,
    };
    expect(tripProgress(a, a.end)).toBe(tripProgress(b, b.start));
    expect(tripProgress(b, 1450)).toBe(0.5);
    expect(tripProgress(b, 1460)).toBe(1);
  });
  it("traces driver contention even when the previous assignment used another truck", () => {
    const study = baselineV7Study();
    const { site } = study;
    const run = planningReport({ ...study, weeks: 1, backlog: false }).run;
    const wait: WeekEvent = {
      lotId: "W",
      assetId: "M2",
      label: "Driver busy",
      kind: "wait",
      start: 0,
      end: 15,
      service: "logistics",
    };
    const drive: WeekEvent = {
      ...wait,
      label: "Empty trip",
      kind: "move",
      assetId: "F1",
      from: "F1",
      to: "M2",
      units: 0,
      start: 15,
      end: 20,
      transportPhase: "empty",
      resource: "Vehicle 2",
      driverId: "Driver 1",
      crew: ["Driver 1"],
    };
    const prior: WeekEvent = {
      ...drive,
      start: 1,
      end: 15,
      assetId: "F2",
      lotId: "A",
      transportPhase: "dropoff",
      resource: "Vehicle 1",
    };
    const parallel: WeekEvent = {
      ...prior,
      resource: "Vehicle 2",
      lotId: "B",
      driverId: "Driver 2",
      crew: ["Driver 2"],
    };
    run.events = [wait, parallel, prior, drive];
    expect(deliveryEvidence(run.events, 10)).toEqual(wait);
    expect(precedingUse(wait, run.events, site)).toEqual(prior);
    expect(
      precedingUse({ ...wait, label: "Vehicle busy" }, run.events, site),
    ).toEqual(parallel);
    const log = shiftLog(site, run, shiftAt(10), "warehouse", "Driver 1");
    expect(log.minutes).toBe(19);
    expect(
      shiftLog(site, run, 0, "warehouse", "Driver 1", "Vehicle 2").minutes,
    ).toBe(5);
    expect(
      streamCategory({
        ...drive,
        kind: "work",
        signal: true,
        transportPhase: undefined,
      }),
    ).toBe("signal");
    expect(log.parallel).toHaveLength(0);
  });
});
