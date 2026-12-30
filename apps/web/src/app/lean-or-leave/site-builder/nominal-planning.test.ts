import { describe, expect, it } from "vitest";
import { bindDraws } from "./event-draws";
import { inspectionKey } from "./distribution-keys";
import { materialFlow } from "./material-flow";
import { inspectProcess } from "./week-process";
import { defaultSupport } from "./support";
import { departmentStaff } from "./department-staff";
import { fitsMixerSlot, nominalSignoff } from "./nominal-mixer";
import { baselineV7Study } from "./baseline-v7";
import {
  currentPlanning,
  hasPlannerSchedule,
  scheduleRules,
} from "./planning-rules";
import { plannedPurchases } from "./procurement-plan";
import { bookingIssues, validBookings } from "./week-bookings";
import { forecastOperations } from "./week-capacity";
import { planningRoutes } from "./week-defaults";
import { WEEK, type WeekOrder, type WeekPlan } from "./week-model";

function fixture() {
  const { site, plan, options } = baselineV7Study();
  site.support = { ...defaultSupport(), enabled: false };
  site.planner = {
    minutes: 30,
    sequence: "due",
    recovery: "fixed",
    reviewMinutes: 15,
  };
  const order = (
    id: string,
    due: number,
    priority = 1,
    release = 0,
  ): WeekOrder => ({
    id,
    routeId: plan.orders[0].routeId,
    batches: 1,
    release,
    due,
    priority,
  });
  plan.orders = [order("Normal", 3000, 1), order("Soon", 2000, 2)];
  const schedule = (plans: WeekPlan[] = [plan]) =>
    scheduleRules(site, plans, options);
  const slots = () => schedule().targets.filter((t) => t.step === "mix");
  const pin = (at: number) => ({ assetId: "M2", step: "mix", at, batch: 1 });
  return { site, plan, options, order, schedule, slots, pin };
}
describe("Planner · one nominal finite-capacity schedule", () => {
  it("selects only released jobs and reevaluates urgency whenever the mixer becomes free", () => {
    const { site, order, plan, slots } = fixture();
    plan.orders.push(order("New", 1000, 3, 200));
    const original = structuredClone(plan);
    const scheduled = slots();
    expect(scheduled.map((t) => t.orderId)).toEqual(["Soon", "New", "Normal"]);
    expect(scheduled[0]).toMatchObject({
      at: 30,
      derived: true,
      duration: 445,
      source: "plant",
    });
    expect(scheduled[1].at).toBe(475);
    expect(scheduled[1].duration).toBeGreaterThan(445);
    expect(scheduled[2].at).toBe(scheduled[1].at + scheduled[1].duration!);
    expect(scheduled[2].nominalEnd).toBeGreaterThan(
      scheduled[2].at + scheduled[2].duration!,
    );
    site.planner!.sequence = "priority";
    expect(slots().map((t) => t.orderId)).toEqual(["Normal", "Soon", "New"]);
    expect(plan).toEqual(original);
  });
  it("keeps a customer's manual slot, exposes infeasible starts, and never saves generated slots as pins", () => {
    const { schedule, options, site, plan, pin } = fixture();
    const fixed = pin(200);
    plan.orders[0].bookings = [fixed];
    const first = schedule();
    expect(first.plans[0].orders[0].bookings).toEqual([fixed]);
    const second = first.plans[0].orders[1];
    const slot = second.bookings![0];
    expect(slot.at).toBe(645);
    expect(slot.derived).toBe(true);
    expect(hasPlannerSchedule(first.plans)).toBe(true);
    expect(validBookings(second.bookings, 1)).toBe(false);
    const route = planningRoutes(site).routes.find(
      (r) => r.id === second.routeId,
    );
    expect(bookingIssues(second, route)).toEqual([]);
    expect(schedule(first.plans).plans).toBe(first.plans);
    expect(forecastOperations(site, [plan], options)).toEqual(
      forecastOperations(site, first.plans, options),
    );
    fixed.at = 10;
    expect(schedule().conflicts.join(" ")).toMatch(/Manual start/);
    expect(schedule().targets[0].at).toBe(10);
  });
  it("plans with allocated promised receipts, not an outage, delay draw or unknown laboratory outcome", () => {
    const { schedule, plan, site, options, slots } = fixture();
    site.inventory = [
      {
        materialId: "base",
        locationId: "stock",
        modelId: "goods",
        groupId: "in",
        releaseId: "done",
        opening: 125,
        confirmed: [{ id: "po", arrival: 1200, quantity: 125 }],
      },
    ];
    const early = schedule();
    expect(slots().map((t) => [t.orderId, t.at])).toEqual([
      ["Soon", 30],
      ["Normal", 1200],
    ]);
    const purchases = plannedPurchases(site, early.plans);
    expect(
      purchases.reservations
        .get("Soon-1-mix")
        ?.find((s) => s.materialId === "base")!.lotId,
    ).toMatch(/^ST-/);
    expect(
      purchases.reservations
        .get("Normal-1-mix")
        ?.find((s) => s.materialId === "base")!.lotId,
    ).toMatch(/^PO-/);
    site.inventory[0].delayHours = 24;
    Object.assign(options, {
      receiptDelayHours: 120,
      outageAsset: "M2",
      outageStart: 20,
      outageMinutes: 720,
    });
    expect(schedule()).toEqual(early);
    site.inventory[0].confirmed![0].arrival = 900;
    expect(slots()[1].at).toBe(900);
    expect(
      forecastOperations(site, [plan], options).find(
        (o) => o.orderId === "Normal" && o.step === "mix",
      )!.plannedStart,
    ).toBe(900);
    site.inventory[0].opening = 250;
    expect(slots()[1].at).toBe(475);
  });
  it("chains known receipt, picking and heating once, even when the PO arrives before the tentative mixer slot", () => {
    const { site, slots, plan } = fixture();
    plan.orders = [plan.orders[0]];
    const support = (site.support = defaultSupport());
    support.intake.enabled = false;
    const graph = materialFlow(site, site.products[0]);
    Object.assign(
      graph.blocks.find((b) => b.flowRole === "inventory")!,
      { materialId: "base", to: "stock" },
    );
    const test = graph.blocks.find((b) => b.outcomes)!;
    test.minutes = test.maxMinutes = 30;
    site.workflows!.push({ id: "goods", name: "Receiving", graph });
    const binding = {
      stage: "receiving" as const,
      modelId: "goods",
      groupId: "receiving",
      releaseId: "",
    };
    binding.releaseId = inspectProcess(site, binding).exits.find(
      (e) => !e.hold,
    )!.id;
    site.inventory = [
      {
        ...binding,
        inventoryId: "inventory",
        materialId: "base",
        locationId: "stock",
        opening: 0,
        confirmed: [{ id: "PO", quantity: 250, arrival: 120 }],
      },
    ];
    const prep = 20 + 480 + 60;
    const receipt = 5 + 5 + 30 + 10;
    const picking = 5 + 10;
    expect(slots()[0].at).toBe(120 + receipt + picking + prep);
    site.inventory[0].opening = 125;
    expect(slots()[0].at).toBe(30 + picking + prep);
    site.inventory[0].opening = 0;
    site.inventory[0].confirmed = [];
    expect(slots()[0].at).toBe(30 + receipt + picking + prep);
    plan.orders[0].release = 180;
    expect(slots()[0].at).toBe(180 + picking + prep);
  });
  it("reserves shared oven and supply after release, using current preheat times and no future draws", () => {
    const { site, slots, plan, options } = fixture();
    const support = (site.support = defaultSupport());
    support.oven.slots = 1;
    support.intake.enabled = false;
    const material = site.materials!.find((m) => m.id === "base-b")!;
    expect(material.warm).toBe(8);
    const first = slots();
    expect(first.map((t) => [t.orderId, t.at])).toEqual([
      ["Soon", 590],
      ["Normal", 1090],
    ]);
    material.warm++;
    const longer = slots();
    expect(longer.map((t) => t.at)).toEqual([650, 1210]);
    expect(
      forecastOperations(site, [plan], options).find(
        (o) => o.orderId === "Soon" && o.step === "mix",
      )!.plannedStart,
    ).toBe(650);
    plan.orders[1].release = 120;
    expect(slots().map((t) => [t.orderId, t.at])).toEqual([
      ["Normal", 650],
      ["Soon", 1210],
    ]);
    support.intake.enabled = true;
    const required = slots();
    const draws: string[] = [];
    bindDraws(
      site,
      42,
      Object.fromEntries(
        site.materials!.map((m) => [
          inspectionKey(m.id, "sampling"),
          { kind: "uniform", params: [500, 900], origin: "assumption" },
        ]),
      ),
      undefined,
      { record: (key) => draws.push(key) },
    );
    Object.assign(options, {
      receiptDelayHours: 120,
      outageAsset: "M2",
      outageStart: 20,
      outageMinutes: 720,
    });
    expect(slots()).toEqual(required);
    expect(draws).toEqual([]);
  });
  it("follows the recurring qualified roster across shifts and reports an impossible team", () => {
    const { site, plan, options, schedule, slots } = fixture();
    site.people = site.people.filter((p) => p.shift === "Spät");
    const [first, second] = slots();
    expect(first.at).toBe(480);
    expect(second.slices).toHaveLength(2);
    const operations = forecastOperations(site, [plan], options);
    const displayed = operations.find(
      (o) => o.orderId === second.orderId && o.step === "mix",
    )!;
    expect(displayed.planned).toEqual(second.slices);
    expect(displayed.plannedEnd).toBe(second.at + second.duration!);
    expect(displayed.planned[1].start).toBe(1440 + 480);
    site.people = [];
    expect(schedule().conflicts.join(" ")).toMatch(
      /qualified production staff/,
    );
  });
  it("reserves each mixer phase with its own crew and rounded duration", () => {
    const { site, plan, options, slots, schedule } = fixture();
    plan.orders.length = 1;
    const route = planningRoutes(site).routes.find(
      (r) => r.id === plan.orders[0].routeId,
    )!;
    const { mixer: machine, mixRecipe: recipe } = route.upper;
    machine.crew = 2;
    options.fasterAsset = machine.id;
    recipe.phases = [
      { name: "Automatic", minutes: 21, people: 0 },
      { name: "Unload", minutes: 29, people: 1 },
    ];
    site.people = site.people
      .filter((p) => p.shift === "Spät" && p.skills.includes(machine.id))
      .slice(0, 1);
    expect(slots()[0]).toMatchObject({
      at: 30,
      duration: 476,
      slices: [
        { start: 30, end: 49 },
        { start: 480, end: 506 },
      ],
    });
    expect(schedule().conflicts.join(" ")).not.toMatch(
      /qualified production staff/,
    );
    const job = { machine, recipe, resin: route.resin, lot: { id: "target" } };
    expect(fitsMixerSlot(site, options, job, undefined, 30, 505)).toBe(false);
    expect(fitsMixerSlot(site, options, job, undefined, 30, 506)).toBe(true);
    recipe.phases[1].people = 2;
    expect(schedule().conflicts.join(" ")).toMatch(
      /qualified production staff/,
    );
    expect(fitsMixerSlot(site, options, job, undefined, 30, 2000)).toBe(false);
  });
  it("runs automatic mixing without staff, retaining the regular crew for changeover", () => {
    const { site, plan, options, schedule } = fixture();
    const route = planningRoutes(site).routes.find(
      (r) => r.id === plan.orders[0].routeId,
    )!;
    const { mixer: machine, mixRecipe: recipe } = route.upper;
    recipe.phases = [
      { name: "Automatic", minutes: 60, attendance: "automatic" },
    ];
    site.people = [];
    const job = { machine, recipe, resin: route.resin, lot: { id: "target" } };
    expect(fitsMixerSlot(site, options, job, undefined, 30, 90)).toBe(true);
    expect(
      fitsMixerSlot(
        site,
        options,
        job,
        { lotId: "previous", resin: route.resin },
        30,
        2000,
      ),
    ).toBe(false);
    expect(schedule().conflicts.join(" ")).toMatch(
      /qualified production staff/,
    );
    plan.orders.length = 1;
    expect(schedule().conflicts.join(" ")).not.toMatch(
      /qualified production staff/,
    );
  });
  it("waits for the known Planning shift, independent of production personnel", () => {
    const { site, slots, schedule } = fixture();
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Planning = { Früh: 0, Spät: 1, Nacht: 0 };
    expect(nominalSignoff(site)).toBe(510);
    expect(slots()[0].at).toBe(510);
    site.planner!.minutes = 500;
    expect(nominalSignoff(site)).toBe(480 + 1440 + 20);
    site.departmentStaff.Planning.Spät = 0;
    expect(nominalSignoff(site)).toBeUndefined();
    expect(schedule().conflicts.join(" ")).toMatch(/No planner/);
  });
  it("fits a retimed job against the actual prior resin and known staffed shifts", () => {
    const { site, plan, options } = fixture();
    const r = planningRoutes(site).routes.find(
      (r) => r.id === plan.orders[0].routeId,
    )!;
    const job = {
      machine: r.upper.mixer,
      recipe: r.upper.mixRecipe,
      resin: r.resin,
      lot: { id: "target" },
    };
    const fits = (start: number, until: number, prior?: string) =>
      fitsMixerSlot(
        site,
        options,
        job,
        prior ? { lotId: "previous", resin: prior } : undefined,
        start,
        until,
      );
    expect(fits(0, 445)).toBe(true);
    expect(fits(0, 445, r.resin)).toBe(false);
    expect(fits(0, 650, r.resin)).toBe(true);
    site.people = site.people.filter((p) => p.shift === "Früh");
    expect(fits(480, 3600)).toBe(false);
    expect(fits(100, 545)).toBe(false);
    expect(fits(100, 1505)).toBe(true);
  });
  it("runs a different eligible resin on the same machine before an unavailable ingredient", () => {
    const { site, plan, slots } = fixture();
    plan.orders[0].routeId = baselineV7Study().plan.orders[2].routeId;
    site.inventory = [
      {
        materialId: "agent-h1",
        locationId: "K",
        modelId: "goods",
        groupId: "in",
        releaseId: "done",
        opening: 0,
        confirmed: [{ id: "po", arrival: 1200, quantity: 125 }],
      },
    ];
    expect(slots().map((t) => [t.orderId, t.at])).toEqual([
      ["Normal", 30],
      ["Soon", 1200],
    ]);
  });
  it("passes the cadence through to dispatch without persisting it in the order", () => {
    const { plan, slots } = fixture();
    plan.rules = { ...currentPlanning, cadence: { unit: "hours", value: 12 } };
    expect(slots().map((t) => [t.at, t.cadence])).toEqual([
      [30, 720],
      [750, 720],
    ]);
    expect(plan.orders[0].bookings).toBeUndefined();
  });
  it("preserves weekly offsets, rules and absolute due dates across the release boundary", () => {
    const { order, schedule } = fixture();
    const plans = [
      {
        campaign: 1,
        rules: currentPlanning,
        orders: [order("Last", WEEK * 4, 1, WEEK - 10)],
      },
      { campaign: 1, orders: [order("First", WEEK * 3)] },
    ];
    const out = schedule(plans);
    const mixes = out.targets.filter((t) => t.step === "mix");
    expect(mixes.map((t) => t.at)).toEqual([WEEK - 10, 435]);
    expect(out.targets.find((t) => t.week === 2 && t.step === "O1")?.at).toBe(
      WEEK,
    );
    expect(out.targets.find((t) => t.week === 2 && t.step === "T1")?.at).toBe(
      2 * WEEK,
    );
    expect(out.plans.map((p) => p.orders[0].due)).toEqual([WEEK * 4, WEEK * 3]);
  });
});
