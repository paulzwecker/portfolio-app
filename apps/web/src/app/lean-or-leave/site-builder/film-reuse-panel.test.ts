import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { FilmReuseFields, FilmReuseTrace } from "./film-reuse-panel";
import { FilmRunTrace } from "./film-run-panel";
import { weekRoutes } from "./week-routes";
import { simulateWeek } from "./week-engine";
import { timingSteps, traceSources } from "./week-review";
import type {
  FilmUse,
  WeekLot,
  WeekOrder,
  WeekResult,
  WeekRoute,
} from "./week-model";

const text = (element: ReactElement) =>
  renderToStaticMarkup(element)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function example() {
  const { site, plan, options } = baselineV7Study();
  const [a] = plan.orders;
  const route = weekRoutes(site).routes.find((r) => r.id === a.routeId)!;
  const first: WeekOrder = {
    ...a,
    batches: 1,
    filmM: 1600,
    tapeM: 900,
    target: 900,
    filmRolls: {
      dailyM: 24000,
      packMinutes: 5,
      labelMinutes: 2,
      directMinutes: 360,
    },
    filmCampaign: {
      mode: "alternate",
      setSize: 4,
      minLeadMinutes: 45,
      crossBatch: true,
      rollChangeMinutes: 5,
    },
  };
  const second: WeekOrder = {
    ...first,
    id: "B01",
    release: 2600,
    filmM: 1000,
    tapeM: 600,
    target: 600,
    filmReuse: { mode: "prefer", changeMinutes: 7 },
  };
  plan.orders = [first, second];
  return { route, first, second, run: () => simulateWeek(site, plan, options) };
}

function replay(result: WeekResult, route: WeekRoute, lot: WeekLot) {
  return text(
    createElement(FilmRunTrace, {
      lot,
      lots: result.lots,
      route,
      events: result.events,
      pick: () => {},
      jump: () => {},
    }),
  );
}

describe("Returned film controls and trace", () => {
  it("uses each material limit and tape recipe without adding an editable threshold", () => {
    const { route, second } = example();
    route.upperMaterial.minRest = 175;
    route.lowerMaterial.minRest = 80;
    const editor = () =>
      createElement(FilmReuseFields, {
        order: second,
        route,
        frozen: true,
        save: () => {},
      });
    const markup = renderToStaticMarkup(editor());
    expect(markup).toMatch(/<fieldset[^>]*disabled/);
    expect(markup.match(/<input /g)).toHaveLength(2);
    expect(markup).toContain('aria-label="Film reuse policy"');
    expect(markup).toContain('aria-label="Remnant change"');
    expect(text(editor())).toContain(
      "Top film · Minimum remainder 175 m Per tape roll · 600 m",
    );
    expect(text(editor())).toContain("Bottom film · Minimum remainder 80 m");
    second.filmCampaign!.crossBatch = false;
    expect(text(editor())).toContain(
      "both remnants must come from the same batch",
    );
    delete second.filmReuse;
    expect(text(editor())).toContain("Use returned film");
    expect(text(editor())).not.toContain("Remnant change");
    delete second.filmCampaign;
    expect(text(editor())).toBe("");
  });

  it("distinguishes a skipped choice, an expired delivery and partial use", () => {
    const use: FilmUse = {
      sourceId: "A01-1-O1-rest",
      sourceLot: "A01-1",
      sourceFilm: "A01-1-O1",
      metres: 700,
      rolls: 1,
      usedM: 0,
      replacesFilm: false,
      changeMinutes: 7,
      mode: "economic",
      reason: "Insufficient remaining outtime",
    };
    const trace = () =>
      text(createElement(FilmReuseTrace, { use, lots: [], pick: () => {} }));
    expect(trace()).toContain("Film reuse · Skipped");
    expect(trace()).toContain("Insufficient remaining outtime");
    expect(trace()).not.toContain("Reserved");
    Object.assign(use, { reserved: 0, picked: 10, expired: 15, reason: "" });
    expect(trace()).toContain("Film reuse · Outtime exceeded");
    expect(trace()).not.toContain("Use complete");
    expect(trace()).not.toContain("The original release still applies");
    expect(trace()).toContain("Tape rolls planned");
    delete use.expired;
    Object.assign(use, { arrived: 20, finished: 50, usedM: 600 });
    expect(trace()).toContain("Film reuse · Used");
    expect(trace()).toContain("Tape rolls covered");
    expect(trace()).toContain("switch to new film");
    expect(trace()).toContain("Used from remnant 600 m");
  });

  it("links reused film to the original load and omits the second coating and test", () => {
    const { route, run } = example();
    const result = run();
    expect(result.issues).toEqual([]);
    const [source, recipient] = result.lots;
    expect(replay(result, route, source)).toContain("Follow to B01-1-T1");
    const detail = replay(result, route, recipient);
    expect(detail).toContain("Source film · A01-1-O1");
    expect(detail).toContain("Used from remnant 600 m");
    expect(detail).toContain("Replaces the full film");
    expect(detail).toContain("Original release");
    expect(detail).not.toContain("Coating start");
    expect(detail).not.toContain("Sample taken");
    const { items, donors } = traceSources(recipient, result.lots);
    expect(donors.get("A01-1-O1")).toBe(source);
    expect(items.get("A01-1-O1")?.parents).toContain(source.units[0].id);
    const { rows } = timingSteps(recipient, result, "B01-1-T1.1");
    expect(rows.find((r) => r.item === "B01-1-O1")?.note).toBe(
      "Original release",
    );
    expect(
      rows
        .filter((r) => r.title === "Returned film")
        .filter((r) => r.events.some((e) => e.kind === "move"))
        .map((r) => r.item)
        .sort(),
    ).toEqual(["A01-1-O1-rest", "A01-1-U1-rest"]);
    expect(
      rows
        .find((r) => r.item === "A01-1-O1")
        ?.events.some((e) => e.kind === "work"),
    ).toBe(true);
  });

  it("traces only rolls wound from the remnant back to the first order", () => {
    const { route, run, second } = example();
    second.filmM = 1200;
    second.target = 1200;
    const result = run();
    expect(result.issues).toEqual([]);
    const [, lot] = result.lots;
    const detail = replay(result, route, lot);
    expect(detail).toContain("B01-1-O1-R + B01-1-U1-R");
    expect(detail).toContain("B01-1-O1 + B01-1-U1");
    expect(detail).toContain("Coating start");
    const path = (id: string) =>
      timingSteps(lot, result, id).rows.map((r) => r.item);
    const fromRest = path("B01-1-T1.1");
    const fresh = path("B01-1-T1.2");
    expect(fromRest).toEqual(
      expect.arrayContaining([
        "B01-1-O1-R",
        "A01-1-O1-rest",
        "A01-1-O1",
        "B01-1-U1-R",
        "A01-1-U1-rest",
        "A01-1-U1",
      ]),
    );
    expect(fromRest).not.toContain("B01-1-O1");
    expect(fresh).toEqual(expect.arrayContaining(["B01-1-O1", "B01-1-U1"]));
    expect(fresh.some((id) => id?.startsWith("A01-"))).toBe(false);
  });
});
