import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { clock } from "./batch-engine";
import { baselineV7Study } from "./baseline-v7";
import { OrderSizing } from "./commitment-editor";
import { weekRoutes } from "./week-routes";
import { RollJourney } from "./film-roll-panel";
import type { FilmRun, WeekItem } from "./week-model";

function handover(available?: number, release?: number, heldAt?: number) {
  const roll = {
    lengthM: 1200,
    crateKg: 250,
    wound: 90,
    wrapped: 95,
    labelled: 97,
    heldAt,
    destination: "tape" as const,
  };
  const run: FilmRun = {
    id: "A-1-O1",
    stage: "upper",
    roll,
    demandKg: 75,
    usedKg: 75,
    draws: [],
    inputs: [],
    setupMinutes: 10,
    cleanMinutes: 5,
    coatingMinutes: 80,
    changeMinutes: 0,
    changes: 0,
  };
  const output: WeekItem = {
    kind: "upper",
    id: run.id,
    parents: ["A-1-LE1"],
    assetId: "F1",
    at: 90,
    area: 1200,
    expires: 2000,
    available,
    release,
  };
  const runs: FilmRun[] = [
    run,
    {
      ...run,
      id: "A-1-U1",
      coatingAt: 105,
      stage: "lower",
      roll: { lengthM: 1200, crateKg: 250 },
    },
  ];
  return renderToStaticMarkup(
    createElement(RollJourney, { roll, runs, output }),
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

describe("Individual film handover", () => {
  it("uses the roll trial yield only until a customer target is set", () => {
    const { site, plan } = baselineV7Study();
    const [order] = plan.orders;
    const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
    order.batches = 1;
    delete order.target;
    delete order.tolerance;
    order.filmM = 1000;
    order.filmRolls = {
      dailyM: 12000,
      packMinutes: 5,
      labelMinutes: 2,
      directMinutes: 60,
    };
    const sizing = () =>
      renderToStaticMarkup(
        createElement(OrderSizing, { route, order, update: () => {} }),
      );
    expect(sizing()).toContain("within tolerance");
    order.target = 5000;
    expect(sizing()).toContain("outside tolerance");
  });
  it("counts only wound metres and leaves unreported sample times blank", () => {
    const text = handover(100);
    expect(text).toContain("1 of 2 rolls wound · 1,200 m");
    expect(text).toContain("Sample taken –");
    expect(text).toContain("At the tape line · Awaiting lab release");
    expect(text).toContain("Usable at tape line –");
    expect(handover(undefined, 110)).toContain("Usable at tape line –");
  });
  it("reports the later gate and never suggests a held roll can run", () => {
    for (const text of [handover(100, 110), handover(110, 100)])
      expect(text).toContain("Usable at tape line " + clock(110));
    expect(handover(100, 110)).toContain("5 min before this roll’s release");
    const hold = handover(100, undefined, 110);
    expect(hold).toContain("Quality hold · " + clock(110));
    expect(hold).toContain("Usable at tape line –");
    expect(hold).not.toContain("Awaiting lab release");
  });
});
