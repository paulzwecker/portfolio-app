import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import {
  annualPlans,
  freezePlanning,
  setOrders,
  unplanned,
} from "./commitment";
import { emptySite } from "./example";
import { currentScenario, plantSchedule } from "./plant-process";
import { changePlan, travel } from "./planning-session";
import { procurementPlan } from "./procurement-plan";
import {
  compatible,
  normalizeDocument,
  routesAvailable,
} from "./project-model";
import { emptyPlan, exampleScenario, planningRoutes } from "./week-defaults";
import { WEEK } from "./week-model";
import { weekExample } from "./week-routes";
import { validPlan } from "./week-study";

describe("A project starts without customer demand", () => {
  it("keeps a site-only import empty even if it has all the example route IDs", () => {
    const { site, study } = normalizeDocument({ site: campusSite() });
    expect(planningRoutes(site).routes.length).toBeGreaterThan(0);
    const scenario = currentScenario(site, study);
    expect(scenario.plan).toEqual({ campaign: 2, orders: [], commitments: [] });
    expect(plantSchedule(site, scenario).orders).toEqual([]);
    expect(procurementPlan(site)).toMatchObject({ orders: 0, lines: [] });
  });

  it("keeps just the first manual order across freezing and reopening, then supports undo to zero", () => {
    const site = weekExample();
    const { routes } = planningRoutes(site);
    const start = currentScenario(site);
    const plan = setOrders(start.plan, [
      {
        id: "A01",
        routeId: routes[0].id,
        batches: 1,
        release: 0,
        due: WEEK,
        priority: 2,
      },
    ]);
    const frozen = freezePlanning(routes, plan);
    const doc = normalizeDocument({ site, study: { ...start, plan: frozen } });
    const reopened = currentScenario(doc.site, doc.study);
    expect(unplanned(routes, reopened.plan)).toEqual([]);
    expect(
      annualPlans(doc.site, reopened.plan).flatMap((week) => week.orders),
    ).toEqual(frozen.orders);

    const history = changePlan({ past: [], future: [] }, start, "First order");
    const undo = travel(history, { ...start, plan }, "past")!;
    const restored = normalizeDocument({ site, study: undo.snapshot });
    expect(restored.study?.plan).toEqual(emptyPlan());
    expect(routesAvailable(site, restored.study!)).toBe(true);
    expect(
      travel(undo.history, undo.snapshot, "future")?.snapshot.plan,
    ).toEqual(plan);
  });

  it("saves settings before a first route without accepting an empty study, pin or lock", () => {
    const site = emptySite();
    const study = currentScenario(site);
    study.options.labSlots = 3;
    expect(normalizeDocument({ site, study }).study).toEqual(study);
    expect(routesAvailable(site, study)).toBe(true);
    expect(compatible(site, study)).toBe(false);
    expect(validPlan(study.plan)).toBe(false);
    expect(freezePlanning([], study.plan)).toBe(study.plan);
    expect(() =>
      normalizeDocument({
        site,
        study: { ...study, pinned: { site, ...study } },
      }),
    ).toThrow();
    for (const patch of [
      { frozen: true },
      { commitments: undefined },
      { campaign: 0 },
    ]) {
      expect(() =>
        normalizeDocument({
          site,
          study: { ...study, plan: { ...study.plan, ...patch } },
        }),
      ).toThrow();
    }
  });

  it("preserves explicit examples and the implicit future demand of legacy studies", () => {
    expect(exampleScenario(emptySite())).toBeUndefined();
    const site = campusSite();
    const study = exampleScenario(site)!;
    expect(study.plan.orders).toHaveLength(15);
    const restored = normalizeDocument({ site, study });
    const { plan } = currentScenario(restored.site, restored.study);
    expect(plan).toEqual(study.plan);
    expect(unplanned(planningRoutes(site).routes, plan).length).toBeGreaterThan(
      0,
    );
  });
});
