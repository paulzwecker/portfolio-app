import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import type { Site } from "./model";
import { defaultSupport } from "./support";
import { SAT22, SUN22, WeekCalendar } from "./week-calendar";
import { planningRoutes, standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import {
  WEEK,
  type WeekEvent,
  type WeekLot,
  type WeekOptions,
} from "./week-model";
import { parseStudy, serializeStudy } from "./week-study";

function exclusive(events: WeekEvent[], site: Site) {
  const people = new Map(site.people.map((p) => [p.id, p]));
  const until = new Map<string, number>();
  const errors: string[] = [];
  for (const e of [...events].sort((a, b) => a.start - b.start)) {
    for (const id of e.crew ?? []) {
      const p = people.get(id);
      const shift = ["Früh", "Spät", "Nacht"][Math.floor(e.start / 480) % 3];
      if (
        !p?.skills.includes(e.assetId) ||
        p.shift !== shift ||
        Math.floor(e.start / 480) !== Math.floor((e.end - 1) / 480) ||
        e.start < (until.get(id) ?? 0)
      )
        errors.push([id, e.label, e.start, e.end].join(" "));
      until.set(id, e.end);
    }
  }
  expect(until.size).toBeGreaterThan(0);
  expect(errors).toEqual([]);
}

// A narrow calendar fixture with real campus assignments. No other orders
// can accidentally unblock the queue. Worker ids are shared with production.
function calendarFixture(end = WEEK, config: Partial<WeekOptions> = {}) {
  const site = campusSite();
  site.support = { ...defaultSupport(), enabled: false };
  const options = { ...standardWeek(), sampleStaff: true, ...config };
  if (options.crewBonus)
    site.people.find((p) => p.shift === "Früh" && p.skills.includes("F1"))!.id =
      "Relief operator Early 1";
  const result = simulateWeek(site, { campaign: 1, orders: [] }, options);
  const calendar = new WeekCalendar(site, options, result, 1, end);
  const lot: WeekLot = {
    id: "Lot",
    orderId: "A",
    routeId: "r",
    product: "H1",
    kg: 200,
    packs: "",
    units: [],
    items: [],
    area: 0,
    plannedArea: 0,
    usedKg: 0,
    status: "open",
    reason: "",
  };
  const completions = new Map<string, number>();
  const asset = (id: string) => site.assets.find((a) => a.id === id)!;
  function sample(
    itemId: string,
    left: number,
    people = 2,
    station = "F1",
    parent = lot,
  ) {
    calendar.sample({
      lot: parent,
      itemId,
      asset: asset(station),
      left,
      people,
      done: () => completions.set(itemId, calendar.now),
    });
  }
  function work(minutes: number) {
    calendar.enqueue({
      lot,
      priority: 1,
      machine: asset("F1"),
      resin: "H1",
      label: "Beschichten",
      recipe: {
        productId: "h1-a-c",
        stepId: "upper",
        name: "Film",
        inputs: [],
        phases: [{ name: "Run", minutes }],
      },
      begin: () => {},
      done: () => completions.set("work", calendar.now),
    });
  }
  return {
    site,
    calendar,
    events: result.events,
    completions,
    sample,
    work,
    lot,
  };
}

describe("V7 · Schichtteam bei der Probenentnahme", () => {
  it("replays V6.5 exactly unless explicitly enabled and persists the new option in studies", () => {
    const site = campusSite();
    const plan = weekPlan(planningRoutes(site).routes);
    const options = standardWeek();
    const legacy = simulateWeek(site, plan, options);
    expect(legacy).toMatchObject({ area: 52000, onTime: 5, totalOrders: 15 });
    expect(legacy.events).toHaveLength(2203);
    expect(
      legacy.events.filter((e) => e.label === "Prepare sample"),
    ).toHaveLength(103);
    expect(
      simulateWeek(site, plan, { ...options, sampleStaff: false }),
    ).toEqual(legacy);
    const study = parseStudy(
      serializeStudy({
        site,
        plan,
        options: { ...options, sampleStaff: true },
      }),
    );
    expect(study.options.sampleStaff).toBe(true);
    const run = simulateWeek(study.site, study.plan, study.options);
    expect(run.issues).toEqual([]);
    exclusive(run.events, study.site);
    const samples = run.events.filter((e) => e.label === "Prepare sample");
    expect(samples.length).toBeGreaterThan(80);
    expect(samples.every((e) => !!e.crew?.length)).toBe(true);
    const first = "A01-1-O1";
    const job = samples.find((e) => e.itemId === first)!;
    expect(job).toMatchObject({ start: 1775, end: 1780 });
    const route = run.events.find(
      (e) => e.itemId === first && e.label.startsWith("Sample to "),
    );
    expect(route).toMatchObject({ start: job.end, end: job.end + 15 });
    expect(
      run.events.find((e) => e.itemId === first && e.kind === "lab")?.start,
    ).toBeGreaterThanOrEqual(job.end + 25);
  });

  it("matches simultaneous per-roll samples and a machine on one station without stale crew", () => {
    const { site, calendar, events, completions, sample, work } =
      calendarFixture(40);
    work(20);
    calendar.at(2, () => {
      sample("first", 4);
      sample("second", 6);
      sample("third", 3);
    });
    calendar.at(3, () => {});
    calendar.at(7, () => {});
    calendar.run();
    exclusive(events, site);
    expect(completions.get("first")).toBe(6);
    expect(completions.get("second")).toBe(8);
    expect(completions.get("third")).toBe(9);
    expect(completions.get("work")).toBe(26);
    expect(
      events
        .filter((e) => e.kind === "sample")
        .every((e) => e.crew?.length === 2),
    ).toBe(true);
    expect(
      events
        .filter((e) => e.kind === "work")
        .every((e) => e.crew?.length === 2),
    ).toBe(true);
    expect(
      events
        .filter((e) => e.kind === "work")
        .reduce((n, e) => n + e.end - e.start, 0),
    ).toBe(20);
  });

  it("resumes remaining sample work after handover with the new qualified team", () => {
    const { site, calendar, events, completions, sample } =
      calendarFixture(500);
    calendar.at(478, () => sample("Film", 5));
    calendar.run();
    exclusive(events, site);
    expect(events.map((e) => [e.start, e.end])).toEqual([
      [478, 480],
      [480, 483],
    ]);
    expect(completions.get("Film")).toBe(483);
  });

  it("waits for the first qualified shift instead of counting missing crew as sampling time", () => {
    const { site, calendar, events, completions, sample } =
      calendarFixture(500);
    for (const p of site.people) if (p.shift === "Früh") p.skills = [];
    sample("Film", 6);
    calendar.run();
    expect(events[0]).toMatchObject({
      kind: "staff",
      start: 0,
      end: 480,
      crew: [],
    });
    expect(completions.get("Film")).toBe(486);
    exclusive(events, site);
  });

  it("keeps an impossible job blocked and never invokes its completion callback", () => {
    const { calendar, events, completions, sample } = calendarFixture(1200);
    sample("Film", 5, 5);
    calendar.run();
    expect(completions.size).toBe(0);
    expect(events.every((e) => e.kind === "staff")).toBe(true);
    expect(events.reduce((n, e) => n + e.end - e.start, 0)).toBe(1200);
    const extra = calendarFixture(15, { crewBonus: 1 });
    extra.sample("Film", 5, 5);
    extra.calendar.run();
    expect(extra.completions.get("Film")).toBe(5);
    expect(new Set(extra.events[0].crew).size).toBe(5);
    expect(extra.events[0].crew).toContain("Relief operator Early 1");
    expect(extra.events[0].crew).toContain("Relief operator Early 1+");
  });

  it("releases workers on expiry in the same shift without forwarding the lost sample", () => {
    const { site, calendar, events, completions, sample, lot } =
      calendarFixture(20);
    sample("Alt", 10, 4);
    sample("New", 2, 4, "F1", { ...lot, id: "New" });
    calendar.at(
      3,
      () => {
        lot.status = "expired";
      },
      true,
    );
    calendar.run();
    exclusive(events, site);
    expect(completions.has("Alt")).toBe(false);
    expect(completions.get("New")).toBe(5);
  });

  it.each([false, true])(
    "applies the production stop only to line samples, production24=%s",
    (production24) => {
      const { site, calendar, events, completions, sample } = calendarFixture(
        WEEK,
        { production24 },
      );
      calendar.at(SAT22 - 2, () => {
        sample("Film", 5);
        sample("Resin", 5, 2, "M1");
      });
      calendar.run();
      exclusive(events, site);
      expect(completions.get("Film")).toBe((production24 ? SAT22 : SUN22) + 3);
      expect(completions.get("Resin")).toBe(SAT22 + 3);
      const closed = events.filter(
        (e) => e.itemId === "Film" && e.kind === "closed",
      );
      expect(closed.reduce((n, e) => n + e.end - e.start, 0)).toBe(
        production24 ? 0 : 1440,
      );
    },
  );

  it("never dispatches downstream tests when no qualified crew can take the sample", () => {
    const site = campusSite();
    const order = weekPlan(planningRoutes(site).routes).orders[0];
    const plan = { campaign: 1, orders: [{ ...order, batches: 1 }] };
    const film = site.products
      .find((p) => p.id === "h1-a-c")!
      .steps.find((s) => s.id === "upper")!;
    film.sample!.people = 5;
    const run = simulateWeek(site, plan, {
      ...standardWeek(),
      sampleStaff: true,
    });
    const blocked = run.events.filter((e) => e.itemId === "A01-1-O1");
    expect(blocked.some((e) => e.kind === "staff")).toBe(true);
    expect(
      blocked.some(
        (e) => e.kind === "lab" || e.kind === "sample" || e.kind === "move",
      ),
    ).toBe(false);
    expect(run.onTime).toBe(0);
    expect(run.area).toBe(0);
  });
});
