import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { changeTime } from "./changeover-time";
import {
  axes,
  matrixAxes,
  readCell,
  validChangeEvents,
  withChangeEvents,
  writeCell,
} from "./changeovers";
import { parseProject } from "./storage";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { weekRoutes } from "./week-routes";

function example() {
  const campus = campusSite();
  const site = {
    ...campus,
    recipeVersion: 6 as const,
    assets: campus.assets.map(withChangeEvents),
  };
  const machine = (id: string) => site.assets.find((a) => a.id === id)!;
  // Isolate each timing mode even when the example uses extra paper changes.
  machine("F1").changeEvents!.mode = {};
  return {
    site,
    film: machine("F1"),
    tape: machine("T1"),
    mixer: machine("M3"),
  };
}

describe("directed V6 matrix", () => {
  it("includes the full material catalog on blank machines, without creating durations", () => {
    const { site, mixer, tape } = example();
    const empty = {
      ...mixer,
      changeovers: [],
      changeEvents: undefined,
      recipes: [],
    };
    site.materials!.push({
      ...site.materials![0],
      id: "other",
      name: "Other output",
      resinSystem: "H10",
    });
    for (const activity of ["setup", "cleaning"] as const) {
      expect(matrixAxes(site, empty, activity)).toEqual([
        "H1",
        "H2",
        "H3",
        "H4",
        "H10",
      ]);
      expect(
        readCell(empty, activity, { from: "H1", to: "H4", people: 2 }),
      ).toBeUndefined();
    }
    expect(matrixAxes(site, tape, "fibre")).not.toContain("H10");
  });
  it("keeps blank, zero, opposite directions and crews distinct across round trips", () => {
    const { site, mixer } = example();
    const d = { from: "H1", to: "H2", people: 5 };
    expect(axes(mixer, "setup")).toEqual(["H1", "H2", "H3", "H4"]);
    const initial = JSON.stringify(mixer);
    Object.assign(mixer, writeCell(mixer, "setup", d, 0));
    expect(readCell(mixer, "cleaning", d)).toBeUndefined();
    expect(readCell(mixer, "setup", { ...d, people: 2 })).toBe(40);
    expect(
      readCell(mixer, "setup", { from: "H2", to: "H1", people: 5 }),
    ).toBeUndefined();
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    Object.assign(mixer, writeCell(mixer, "cleaning", d, 32.5));
    expect(mixer.changeEvents?.times).toEqual([]);
    expect(mixer.changeovers).toContainEqual({
      ...d,
      setup: 0,
      cleaning: 32.5,
    });
    Object.assign(mixer, writeCell(mixer, "setup", d, undefined));
    expect(readCell(mixer, "setup", d)).toBeUndefined();
    expect(readCell(mixer, "cleaning", d)).toBe(32.5);
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    expect(JSON.stringify(example().mixer)).toBe(initial);
  });

  it("rejects duplicated, invalid or machine-incompatible event times", () => {
    const { film } = example();
    const test = (rows: unknown[]) =>
      validChangeEvents({ ...film, changeEvents: { times: rows as never[] } });
    const row = film.changeEvents!.times[0];
    expect(test([row])).toBe(true);
    for (const bad of [
      { minutes: -5 },
      { people: 0 },
      { from: "" },
      { activity: "fibre" },
      { activity: "setup" },
      { activity: "other" },
    ]) {
      expect(test([{ ...row, ...bad }])).toBe(false);
    }
    expect(test([row, row])).toBe(false);
    expect(
      validChangeEvents({
        ...film,
        changeEvents: { times: [], afterIdleMinutes: 0 },
      }),
    ).toBe(false);
    expect(
      validChangeEvents({
        ...film,
        changeEvents: { times: [], mode: { fibre: "extra" } },
      }),
    ).toBe(false);
  });

  it("distinguishes a new lot from an idle restart and avoids charging two cleanings", () => {
    const { film: machine } = example();
    const run = {
      machine,
      recipe: machine.recipes![0],
      resin: "H1",
      lot: { id: "A" },
    };
    const prior = { lotId: "A", resin: "H1", ended: 100 };
    const rolls = new Map([["paper", 1000]]);
    machine.changeEvents!.afterIdleMinutes = 120;
    expect(changeTime(run, prior, 219, rolls).setup).toBe(0);
    expect(changeTime(run, prior, 220, rolls).setup).toBe(5);
    const lot = { id: "B" };
    expect(changeTime({ ...run, lot }, prior, 220, rolls).setup).toBe(10);
    expect(
      changeTime({ ...run, lot, resin: "H2" }, prior, 220, rolls).setup,
    ).toBe(65);
    machine.crew = 3;
    expect(
      changeTime({ ...run, lot, resin: "H2" }, prior, 220, rolls).setup,
    ).toBe(49);
    machine.crew = 7;
    const sparse = changeTime({ ...run, lot, resin: "H2" }, prior, 220, rolls);
    expect(sparse.issues).toHaveLength(2);
  });

  it("tracks remaining paper across jobs and only adds explicit work", () => {
    const { film: machine } = example();
    const run = {
      machine,
      recipe: machine.recipes![0],
      resin: "H1",
      lot: { id: "A" },
    };
    const rolls = new Map([["paper", 1500]]);
    const a = changeTime(run, undefined, 0, rolls);
    expect(a.next.paper?.left).toBe(500);
    expect(a.offcutM).toBe(0);
    expect(a.paperChanges).toBe(0);
    expect(changeTime(run, a.next, 60, rolls).setup).toBe(0);
    machine.changeEvents!.mode = { film: "extra", paper: "extra" };
    const b = changeTime(run, a.next, 60, rolls);
    expect(b.setup).toBe(8 + 12);
    expect(b.next.paper?.left).toBe(1000);
    expect(b.offcutM).toBe(0);
    expect(b.paperChanges).toBe(1);
    const c = changeTime(run, b.next, 120, rolls);
    expect(c.setup).toBe(8);
    expect(c.next.paper?.left).toBe(0);
    machine.changeEvents!.mode = { film: "parallel", paper: "parallel" };
    expect(changeTime(run, c.next, 180, rolls).setup).toBe(12);
    expect(
      changeTime({ ...run, resin: "H2", lot: { id: "B" } }, c.next, 180, rolls)
        .setup,
    ).toBe(65);
  });

  it("counts the paper left once at a stock change and charges each new roll", () => {
    const { film: machine } = example();
    machine.changeEvents!.mode = { paper: "extra" };
    const run = {
      machine,
      recipe: machine.recipes![0],
      resin: "H1",
      lot: { id: "A" },
    };
    const prior = {
      lotId: "A",
      resin: "H1",
      paper: { id: "other", left: 180 },
    };
    const rolls = new Map([["paper", 600]]);
    const switched = changeTime(run, prior, 0, rolls);
    expect(switched).toMatchObject({
      setup: 24,
      paperChanges: 2,
      offcutM: 180,
      next: { paper: { id: "paper", left: 200 } },
    });
    const same = changeTime(run, switched.next, 1, rolls);
    expect(same).toMatchObject({
      setup: 24,
      paperChanges: 2,
      offcutM: 0,
      next: { paper: { id: "paper", left: 400 } },
    });
  });

  it("uses the actual fibre IDs independently of resin choice", () => {
    const { tape: machine } = example();
    expect(axes(machine, "fibre")).toEqual(["c", "g"]);
    machine.changeEvents!.mode = { fibre: "extra" };
    const recipe = machine.recipes!.find((r) =>
      r.inputs.some((i) => i.materialId === "g"),
    )!;
    const run = { machine, recipe, resin: "H1", lot: { id: "A" } };
    expect(
      changeTime(run, { lotId: "A", resin: "H1", fibre: "c" }, 60, new Map())
        .setup,
    ).toBe(25);
    expect(
      changeTime(run, { lotId: "A", resin: "H1", fibre: "g" }, 60, new Map())
        .setup,
    ).toBe(0);
  });

  it("adds a single matrix surcharge between mixer runs, never on the first batch", () => {
    const { site } = example();
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.mixer.id === "M1" && r.resin === "H1",
    )!;
    const run = simulateWeek(
      site,
      {
        orders: [
          {
            id: "A",
            routeId: route.id,
            batches: 2,
            release: 0,
            due: 10080,
            priority: 1,
          },
        ],
        campaign: 2,
      },
      standardWeek(),
    );
    const elapsed = run.lots.map((lot) => lot.batchEnd! - lot.start!);
    // Both batches use a 7-hour cycle and one 25-minute routine clean.
    // Only the second incurs H1 → H1, i.e. 5 min setup plus 5 min extra cleaning.
    expect(elapsed).toEqual([420 + 25, 420 + 25 + 5 + 5]);
  });

  it("charges film handling in an actual week only when enabled", () => {
    const { site, film } = example();
    const route = weekRoutes(site).routes.find(
      (r) => r.upper.film.id === film.id && r.upper.mixer.id === "M1",
    )!;
    const run = () =>
      simulateWeek(
        site,
        {
          orders: [
            {
              id: "A",
              routeId: route.id,
              batches: 1,
              release: 0,
              due: 10080,
              priority: 1,
            },
          ],
          campaign: 1,
        },
        standardWeek(),
      );
    const before = run();
    // A single coating job can span two shifts and generate several events.
    const jobs = before.lots[0].items.filter((i) => i.assetId === film.id);
    expect(jobs.length).toBeGreaterThan(1);
    film.changeEvents!.mode = { film: "extra" };
    const after = run();
    const switches = after.events.filter(
      (e) => e.assetId === film.id && e.kind === "setup",
    );
    expect(switches.every((e) => e.label === "Film change")).toBe(true);
    expect(after.setup - before.setup).toBe((jobs.length - 1) * 8);
    expect(after.issues).toEqual([]);
  });
});
