import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { plannedPurchases } from "./material-needs";
import { scheduleRules } from "./planning-rules";
import { bookingIssues } from "./week-bookings";
import { forecastOperations, plannedOperations } from "./week-capacity";
import { simulateWeek } from "./week-engine";
import { WeekProcessEditor } from "./week-process-editor";
import { weekRoutes } from "./week-routes";
import { validPlan } from "./week-study";
import type { FilmCampaign } from "./week-model";

function campaign(mode: FilmCampaign["mode"] = "fixed") {
  const { site, plan, options } = baselineV7Study();
  const [order] = plan.orders;
  plan.orders = [order];
  order.batches = 2;
  order.filmM = 2500;
  delete order.target;
  delete order.tolerance;
  order.filmRolls = {
    dailyM: 12000,
    packMinutes: 5,
    labelMinutes: 2,
    directMinutes: 90,
  };
  order.filmCampaign = {
    mode,
    setSize: 3,
    minLeadMinutes: 60,
    crossBatch: true,
    rollChangeMinutes: 5,
  };
  const gap = { unit: "hours" as const, value: 0 };
  plan.rules = { film: gap, tape: gap, slit: gap, cadence: gap };
  const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
  return {
    site,
    plan,
    options,
    order,
    route,
    schedule: () => scheduleRules(site, [plan], options),
  };
}

describe("Campaign planning and physical batch ownership", () => {
  it("uses the donor's film release, consumes material once and reserves all tape roll changes", () => {
    const { site, order, schedule, options, route } = campaign();
    const pin = { batch: 2, step: "U1", assetId: "F2", at: 3000 };
    order.bookings = [pin];
    const { plans, targets } = schedule();
    expect(targets.map((t) => [t.batch, t.step])).toEqual([
      [1, "O1"],
      [2, "U1"],
      [1, "T1"],
    ]);
    const [compiled] = plans[0].orders;
    expect(bookingIssues(compiled, route)).toEqual([]);
    expect(compiled.bookings).toContainEqual(pin);
    expect(targets[2].predecessor).toBeGreaterThan(pin.at + 300);
    expect(targets[2].at).toBe(targets[2].predecessor);
    const { reservations } = plannedPurchases(site, plans);
    expect(reservations.has("A01-1-U1")).toBe(false);
    expect(reservations.has("A01-2-T1")).toBe(false);
    expect(reservations.get("A01-2-U1")).toContainEqual(
      expect.objectContaining({ materialId: "paper-lower", need: pin.at }),
    );
    const run = simulateWeek(site, plans[0], options);
    expect(run.issues).toEqual([]);
    const [a, b] = run.lots;
    expect(a.tapeRuns![0]).toMatchObject({
      parents: ["A01-1-O1", "A01-2-U1"],
      changes: 4,
      changeMinutes: 20,
    });
    expect(b.tapeRuns).toBeUndefined();
    const measures = forecastOperations(site, plans, options, run);
    const t = measures.find((o) => o.step === "T1")!;
    expect(t.complete).toBe(true);
    order.filmCampaign!.rollChangeMinutes = 0;
    const direct = forecastOperations(site, schedule().plans, options).find(
      (o) => o.step === "T1",
    )!;
    expect(t.plannedEnd - direct.plannedEnd).toBe(20);
  });

  it("adds a shared pair after two local pairs and allocates an independent seed per produced tape roll", () => {
    const { order, schedule, plan, site, route } = campaign();
    order.filmM = 1200;
    order.bookings = [{ batch: 2, step: "U2", assetId: "F2", at: 3300 }];
    const tape = schedule().targets.filter((t) => /^T/.test(t.step));
    expect(tape.map((t) => [t.batch, t.step])).toEqual([
      [1, "T1"],
      [2, "T1"],
      [1, "T2"],
    ]);
    expect(tape.at(-1)!.predecessor).toBeGreaterThan(3300);
    order.process = {
      stage: "tape",
      seed: 15,
      modelId: "qc",
      releaseId: "approve",
    };
    site.workflows = [
      {
        id: "qc",
        name: "QC",
        graph: {
          blocks: [{ id: "approve", name: "Released", kind: "event" }],
          groups: [],
          edges: [],
        },
      },
    ];
    const html = renderToStaticMarkup(
      createElement(WeekProcessEditor, {
        site,
        plan,
        order,
        routes: [route],
        choices: ["film"],
        initialModel: { id: "qc" },
        apply: () => {},
        cancel: () => {},
      }),
    );
    expect(html).toMatch(/Process seed<input[^>]*value="21"/);
  });

  it.each([
    ["fixed", 0, "O1 O2 O3 U1 U2 U3 O4 U4", 3],
    ["adaptive", 0, "O1 U1 O2 U2 O3 U3 O4 U4", 7],
    ["adaptive", 4400, "O1 O2 O3 U1 U2 U3 O4 U4", 3],
  ] as const)(
    "keeps %s dispatch flexible with tape booked at %i",
    (mode, at, sequence, changes) => {
      const { site, order, plan, schedule, options } = campaign(mode);
      order.batches = 1;
      order.filmM = 1000;
      order.filmRolls!.dailyM = 24000;
      for (const m of site.materials ?? [])
        if (m.id.startsWith("paper")) m.quantity = 6000;
      if (at)
        order.bookings = Array.from({ length: 4 }, (_, i) => ({
          assetId: "T2",
          batch: 1,
          step: "T" + (i + 1),
          at: at + i * 80,
        }));
      const { plans, targets } = schedule();
      expect(validPlan(plan)).toBe(true);
      expect(validPlan(plans[0])).toBe(false); // A computed window is never a user pin.
      const film = targets.filter((t) => t.assetId === "F2");
      expect(film.every((t) => t.filmWindow === film[0].at)).toBe(true);
      expect(new Set(film.map((t) => t.at)).size).toBe(8);
      if (mode === "fixed")
        expect(film.map((t) => t.step).join(" ")).toBe(sequence);
      const { reservations } = plannedPurchases(site, plans);
      expect(reservations.get("A01-1-U4")).toContainEqual(
        expect.objectContaining({ need: film[0].at }),
      );
      const run = simulateWeek(site, plans[0], options);
      expect(run.issues).toEqual([]);
      const actual = run.lots[0]
        .filmRuns!.slice()
        .sort((a, b) => a.started! - b.started!);
      expect(actual.map((r) => r.id.slice(-2)).join(" ")).toBe(sequence);
      expect(run.paperChanges).toBe(changes);
    },
  );

  it("keeps a running tape operation incomplete and budgets only the remaining roll changes", () => {
    const { site, order, options, schedule } = campaign();
    order.bookings = [{ assetId: "T2", batch: 1, step: "T1", at: 10008 }];
    const { plans } = schedule();
    const run = simulateWeek(site, plans[0], options);
    expect(run.issues).toEqual([]);
    const t = run.lots[0].tapeRuns![0];
    expect(t.wound.length).toBeGreaterThan(0);
    expect(t.changeMinutes).toBeGreaterThan(0);
    expect(t.finished).toBeUndefined();
    const job = plannedOperations(site, plans, run, run, options).find(
      (o) => o.step === "T1",
    )!;
    expect(job.complete).toBe(false);
    expect(job.estimated).toBe(true);
    expect(job.plannedEnd - job.plannedStart).toBe(245);
  });
});
