import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { clock } from "./batch-engine";
import { OrderSizing } from "./commitment-editor";
import { simulateWeek } from "./week-engine";
import { timingSteps, traceSources } from "./week-review";
import { WeekTrace } from "./week-trace";
import { weekRoutes } from "./week-routes";
import { baselineV7Study } from "./baseline-v7";
import { CampaignFields, CampaignTrace } from "./film-campaign-panel";
import { TapeRunTrace } from "./tape-run-panel";
import type { FilmCampaign, FilmRun, TapeRun, WeekLot } from "./week-model";

const campaign: FilmCampaign = {
  mode: "adaptive",
  setSize: 3,
  minLeadMinutes: 45,
  crossBatch: true,
  rollChangeMinutes: 5,
};

function rendered(element: ReactElement) {
  return renderToStaticMarkup(element)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fixture() {
  const film = (
    id: string,
    stage: FilmRun["stage"],
    started: number,
  ): FilmRun => ({
    id,
    stage,
    started,
    coatingAt: started + 5,
    roll: {
      lengthM: 1500,
      crateKg: 250,
      tapeId: "A-1-T1",
      campaign: {
        mode: "adaptive",
        leadMinutes: 40,
        size: 1,
        paperChanges: 1,
        paperSwitch: stage === "lower",
        reason: "Protect tape supply",
      },
    },
    demandKg: 90,
    usedKg: 90,
    draws: [],
    inputs: [],
    setupMinutes: 5,
    cleanMinutes: 5,
    coatingMinutes: 100,
    changeMinutes: 0,
    changes: 0,
  });
  const upper = film("A-1-O1", "upper", 20);
  const lower = film("A-2-U1", "lower", 140);
  const tape: TapeRun = {
    id: "A-1-T1",
    parents: [upper.id, lower.id],
    rolls: 2,
    lengthM: 600,
    upperStockM: 1500,
    lowerStockM: 1500,
    upperM: 1200,
    lowerM: 1200,
    fibreM: 1200,
    upperUsedM: 900,
    lowerUsedM: 900,
    fibreUsedM: 900,
    readyAt: 320,
    creelAt: 300,
    started: 325,
    wound: [355],
    changes: 1,
    changeMinutes: 5,
    draws: [
      {
        start: 325,
        end: 355,
        roll: 1,
        metres: 600,
        upperM: 600,
        lowerM: 600,
        fibreM: 600,
      },
      {
        start: 360,
        end: 375,
        roll: 2,
        metres: 300,
        upperM: 300,
        lowerM: 300,
        fibreM: 300,
      },
    ],
  };
  const top: WeekLot = {
    id: "A-1",
    orderId: "A",
    routeId: "r",
    product: "p",
    kg: 250,
    packs: "",
    units: [],
    items: [
      {
        id: "A-1-T1.1",
        workId: tape.id,
        parents: tape.parents,
        kind: "tape",
        at: 355,
        assetId: "T1",
        release: 375,
        area: 600,
        expires: 1300,
      },
    ],
    plannedArea: 1200,
    area: 0,
    usedKg: 90,
    status: "open",
    reason: "",
    filmRuns: [upper],
    tapeRuns: [tape],
  };
  const bottom: WeekLot = {
    ...top,
    id: "A-2",
    items: [],
    filmRuns: [lower],
    tapeRuns: [],
  };
  const lots = [bottom, top];
  return { top, bottom, lower, upper, lots };
}

describe("Film campaign controls and replay", () => {
  it("only exposes relevant options for active roll trials and locks frozen weeks", () => {
    const [order] = baselineV7Study().plan.orders;
    const panel = () =>
      renderToStaticMarkup(
        createElement(CampaignFields, { order, frozen: true, save: () => {} }),
      );
    expect(panel()).toBe("");
    order.filmRolls = {
      dailyM: 12000,
      directMinutes: 60,
      packMinutes: 5,
      labelMinutes: 2,
    };
    expect(panel()).toContain("Plan film campaigns");
    expect(panel()).not.toContain("Film sequence");
    order.filmCampaign = { ...campaign, mode: "alternate" };
    expect(panel()).toContain("Film sequence");
    expect(panel()).not.toContain("Films per set");
    order.filmCampaign.mode = "fixed";
    expect(panel()).toContain("Films per set");
    expect(panel()).not.toContain("Minimum tape lead");
    order.filmCampaign.mode = "adaptive";
    expect(panel()).toContain("Minimum tape lead");
    expect(panel()).toMatch(/<fieldset[^>]*disabled/);
    expect(panel()).toContain("Allow different resin batches");
    expect(panel()).toContain("Tape roll change");
  });

  it("shows a complete pair when two batches each coat one film", () => {
    const { site, plan, options } = baselineV7Study();
    const [order] = plan.orders;
    order.batches = 2;
    order.filmM = 2500;
    order.tapeM = 500;
    order.filmCampaign = campaign;
    order.filmRolls = {
      dailyM: 12000,
      directMinutes: 60,
      packMinutes: 5,
      labelMinutes: 2,
    };
    delete order.target;
    delete order.tolerance;
    const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
    const text = () =>
      rendered(createElement(OrderSizing, { route, order, update: () => {} }));
    expect(text()).toContain("Planned 2,500 m");
    expect(text()).toContain("within tolerance");
    const result = simulateWeek(site, { ...plan, orders: [order] }, options);
    expect(result.issues).toEqual([]);
    const [main, donor] = result.lots;
    const tape = main.items.find((i) => i.kind === "tape")!;
    expect(tape.parents).toEqual(["A01-1-O1", "A01-2-U1"]);
    const replay = rendered(
      createElement(WeekTrace, {
        site,
        plan,
        run: result,
        routes: [route],
        lotId: main.id,
        select: () => {},
        jump: () => {},
        experiment: () => {},
      }),
    );
    expect(replay.split("Material origins").at(-1)).toContain(
      donor.units[0].id,
    );
    const traced = traceSources(main, result.lots);
    expect(traced.donors.get(tape.parents[1])).toBe(donor);
    expect(traced.items.get(tape.parents[1])?.parents).toContain(
      donor.units[0].id,
    );
    const { rows } = timingSteps(main, result, tape.id);
    expect(rows.find((r) => r.title === "Bottom film")?.events).toContainEqual(
      expect.objectContaining({
        kind: "work",
        lotId: donor.id,
        itemId: tape.parents[1],
      }),
    );
    expect(
      rows
        .find((r) => r.title === "Tape line")
        ?.events.every((e) => e.kind !== "work" || e.start < tape.at),
    ).toBe(true);
    order.filmCampaign = { ...campaign, crossBatch: false };
    expect(text()).toContain("The batch must yield both films");
  });
  it("orders the same job by actual starts across lots and shows the selected decision", () => {
    const { bottom, lower, lots } = fixture();
    const text = rendered(
      createElement(CampaignTrace, {
        lot: bottom,
        lots,
        run: lower,
        pick: () => {},
      }),
    );
    expect(text).toContain("Paper switches · 1 · Paper roll changes · 2");
    expect(text).toContain("Top A-1-O1 Bottom A-2-U1");
    expect(text).toContain("Protect tape supply");
    expect(text).toContain("Tape lead 40 min");
  });

  it("resolves the tape parent across batches and distinguishes remaining film from planned fibre", () => {
    const { lots, lower } = fixture();
    const panel = () =>
      rendered(
        createElement(TapeRunTrace, {
          run: lower,
          lots,
          machineId: "T1",
          pick: () => {},
          jump: () => {},
        }),
      );
    const text = panel();
    expect(text).toContain("Tape production · A-1-T1");
    expect(text).toContain("1 of 2 rolls wound");
    expect(text).toContain("Run complete –");
    expect(text).toContain("Creel waiting for films · 20 min");
    expect(text).toContain("Top film A-1-O1 900 m 600 m");
    expect(text).toContain("Bottom film A-2-U1 900 m 600 m");
    expect(text).toContain("Fibre 900 m 300 m");
    expect(text).toContain("Wound " + clock(355));
    expect(text).toContain("Release " + clock(375));
    expect(text).toContain("Roll 2 · 300 m");
    expect(text).not.toContain("A-1-T1.2");
    const tape = lots[1].tapeRuns![0];
    Object.assign(tape, {
      startupTargetM: 12,
      startupScrapM: 12,
      changeoverTargetM: 8,
      changeoverScrapM: 0,
    });
    tape.draws.unshift({
      start: 323,
      end: 325,
      roll: 1,
      metres: 0,
      startupScrapM: 12,
      upperM: 12,
      lowerM: 12,
      fibreM: 12,
    });
    expect(panel()).toContain("Startup scrap 12 of 12 m");
    expect(panel()).toContain("Changeover scrap 0 of 8 m");
    expect(panel()).toContain("Startup scrap · 12 m");
    expect(panel()).toContain("900 of 1,200 m run");
    lots[1].tapeRuns![0].returns = [
      {
        id: "A-1-O1-rest",
        side: "upper",
        metres: 300,
        status: "frozen",
        frozen: 510,
      },
      { id: "A-2-U1-rest", side: "lower", metres: 300, status: "waiting" },
    ];
    expect(panel()).toContain("A-1-O1-rest · In freezer · " + clock(510));
    expect(panel()).toContain("A-2-U1-rest · Awaiting freezer");
    lots.pop();
    expect(panel()).toContain("No tape run recorded");
  });
});
