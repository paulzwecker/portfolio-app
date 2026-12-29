import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { departmentStaff } from "./department-staff";
import { defaultSupport } from "./support";
import { scheduleRules } from "./planning-rules";
import { simulateWeek, simulatePeriod } from "./week-engine";
import { WEEK } from "./week-model";
import { materialFlow } from "./material-flow";
import { inspectProcess } from "./week-process";
import { planningReport } from "./production-plan";
import {
  createExperiment,
  openExperiment,
  saveExperiment,
} from "./experiment-file";
import { prepareTrialSet, replayPair } from "./monte-carlo-engine";

function fixture(minutes = 180) {
  const study = baselineV7Study();
  const { site, plan, options } = study;
  site.planner = {
    minutes: 30,
    sequence: "due",
    recovery: "review",
    reviewMinutes: 10,
  };
  site.support = { ...defaultSupport(), enabled: false };
  site.departmentStaff = departmentStaff(site);
  const routeId = plan.orders[0].routeId;
  plan.orders = ["A", "B"].map((id, i) => ({
    id,
    routeId,
    batches: 1,
    release: 0,
    priority: 1,
    due: 3000 + i * 2500,
  }));
  site.workflows!.push({
    id: "verify",
    name: "Inspection",
    graph: {
      blocks: [
        {
          id: "test",
          name: "Sample",
          kind: "activity",
          owner: "Lab",
          minutes,
          people: 1,
        },
      ],
      edges: [],
      groups: [],
    },
  });
  plan.orders[0].process = {
    modelId: "verify",
    stage: "receiving",
    releaseId: "test",
  };
  const run = () => simulateWeek(site, plan, options);
  return { study, run, site, plan, options };
}
function linked() {
  const f = fixture();
  const { site, plan } = f;
  delete plan.orders[0].process;
  const graph = materialFlow(site, site.products[0]);
  Object.assign(
    graph.blocks.find((b) => b.flowRole === "inventory")!,
    { materialId: "base", to: "stock" },
  );
  const test = graph.blocks.find((b) => b.outcomes)!;
  test.minutes = test.maxMinutes = 30;
  test.outcomes!.forEach((o, i) => (o.probability = i ? 0 : 100));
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
  return { ...f, test, policy: site.inventory[0] };
}
describe("Plant planning and observable disruptions", () => {
  it("signs one plan, waits for actual readiness and reviews before using the opening", () => {
    const { run, site, plan, options } = fixture();
    const snapshot = structuredClone(plan);
    const report = run();
    expect(report.issues).toEqual([]);
    expect(report.planning?.signedAt).toBe(30);
    expect(
      report.planning?.decisions.find((d) => d.to !== undefined),
    ).toMatchObject({
      at: 30,
      finished: 40,
      from: 475,
      to: 40,
      assetId: "M2",
      lotId: "B-1",
    });
    expect(report.lots[1].start).toBe(40);
    expect(report.lots[0].start).toBeGreaterThan(report.lots[1].batchEnd!);
    const planning = report.events.filter(
      (e) => e.processOwner === "Planning" && e.kind === "work",
    );
    expect(planning.reduce((s, e) => s + e.end - e.start, 0)).toBe(40);
    expect(plan).toEqual(snapshot);
    const fixed = structuredClone(site);
    fixed.planner!.recovery = "fixed";
    const baseline = simulateWeek(fixed, plan, options);
    expect(baseline.planning?.slots.map((t) => t.at)).toEqual(
      report.planning!.slots.map((t) => t.at),
    );
    expect(baseline.lots[0].start).toBe(210);
    expect(baseline.lots[1].start).toBeGreaterThanOrEqual(475);
    expect(run()).toEqual(report);
  });
  it("M2 · filling a gap can finish the last order sooner and still lose a due date", () => {
    const { site, plan, policy, run } = linked();
    site.support = defaultSupport();
    site.support.intake.enabled = false;
    const [first, second] = plan.orders;
    first.id = "H1";
    first.due = 3600;
    second.id = "H2";
    second.due = 4200;
    second.routeId = baselineV7Study().plan.orders[2].routeId;
    second.release = 200;
    const graph = site.workflows!.find((w) => w.id === "goods")!.graph;
    const inventory = graph.blocks.find((b) => b.flowRole === "inventory")!;
    inventory.materialId = policy.materialId = "agent-h1";
    policy.confirmed = [{ id: "H1-PO", quantity: 50, arrival: 120 }];
    // The hardener needs 2–6 °C, while the original resin store is ambient.
    expect(run().issues[0]).toMatch(/Hardener H1.*Raw materials.*compatible/);
    inventory.to = policy.locationId = "K";
    const timely = run();
    expect(timely.lots[0].start).toBe(745);
    expect(timely.planning?.slots[1].revision).toBeUndefined();
    policy.delayHours = 3;
    const review = run();
    site.planner!.recovery = "fixed";
    const fixed = run();
    for (const result of [timely, fixed, review]) {
      expect(result.issues).toEqual([]);
      expect(result.planning!.slots.map((s) => s.at)).toEqual([745, 1190]);
    }
    expect(fixed.lots.map((l) => l.start)).toEqual([925, 1375]);
    expect(review.lots.map((l) => l.start)).toEqual([1280, 770]);
    expect(
      review.planning?.decisions.find((d) => d.to !== undefined),
    ).toMatchObject({
      at: 760,
      finished: 770,
      lotId: "H2-1",
      from: 1190,
      to: 770,
    });
    expect(fixed.dueOnTime).toBe(2);
    expect(review.dueOnTime).toBe(1);
    expect(review.lots[0].end).toBeGreaterThan(first.due);
    const last = (r: typeof review) => Math.max(...r.lots.map((l) => l.end!));
    expect(last(fixed) - last(review)).toBe(96);
  });
  it("uses the current Planning roster and never borrows a qualified operator", () => {
    const { run, site, options } = fixture();
    options.crewBonus = 8;
    site.departmentStaff!.Planning = { Früh: 0, Spät: 1, Nacht: 0 };
    const delayed = run();
    expect(delayed.planning!.signedAt).toBe(510);
    expect(
      delayed.lots.every((l) => l.start === undefined || l.start >= 510),
    ).toBe(true);
    site.departmentStaff!.Planning.Spät = 0;
    const pending = run();
    expect(pending.planning!.signedAt).toBeUndefined();
    expect(pending.lots.every((l) => l.start === undefined)).toBe(true);
    expect(pending.lots[0].reason).toMatch(/Planning/);
  });
  it("honours pins and release windows, cancels a stale review, never interrupts running work", () => {
    const { run, plan } = fixture();
    plan.orders[1].bookings = [
      { batch: 1, step: "mix", assetId: "M2", at: 800 },
    ];
    const pin = run();
    expect(pin.lots[1].start).toBeGreaterThanOrEqual(800);
    expect(pin.planning!.slots[1].revision).toBeUndefined();
    delete plan.orders[1].bookings;
    plan.orders[1].release = 110;
    const released = run();
    expect(released.lots[1].start).toBe(120);
    const quick = fixture(5).run();
    expect(quick.planning!.decisions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: expect.stringMatching(/Keep/),
          finished: 40,
        }),
      ]),
    );
    expect(quick.lots[0].start).toBe(35);
    expect(quick.planning!.slots[1].revision).toBeUndefined();
  });
  it("observes a technical stop only at its boundary and decides again on actual restart", () => {
    const { options, run } = fixture();
    Object.assign(options, {
      outageAsset: "M2",
      outageStart: 35,
      outageMinutes: 60,
    });
    const short = run();
    expect(
      short.planning!.decisions.find((d) => d.reason.includes("stop reported"))
        ?.at,
    ).toBe(35);
    expect(short.lots[1].start).toBe(105);
    options.outageMinutes = 500;
    const long = run();
    expect(long.planning!.slots.map((s) => s.at)).toEqual(
      short.planning!.slots.map((s) => s.at),
    );
    const observed = (r: ReturnType<typeof run>) =>
      r.planning!.decisions.filter((d) => d.at < 95);
    expect(observed(short)).toEqual(observed(long));
    expect(long.lots.every((l) => l.start! >= 535)).toBe(true);
  });
  it("postpones a following booking only after an observed interruption and staffed review", () => {
    const { run, site, options, plan } = fixture();
    delete plan.orders[0].process;
    Object.assign(options, {
      outageAsset: "M2",
      outageStart: 90,
      outageMinutes: 60,
    });
    const result = run();
    expect(result.lots[0].start).toBe(30);
    expect(
      result.planning!.decisions.find((d) => d.to !== undefined),
    ).toMatchObject({ at: 160, from: 475, to: 535, lotId: "B-1" });
    expect(result.lots[1].start).toBeGreaterThanOrEqual(535);
    site.planner!.recovery = "fixed";
    expect(run().planning!.slots[1].revision).toBeUndefined();
    site.planner!.recovery = "review";
    plan.orders[1].bookings = [
      { at: 500, assetId: "M2", step: "mix", batch: 1 },
    ];
    expect(run().planning!.slots[1].revision).toBeUndefined();
  });
  it("allows confirmed deliveries while sign-off waits but prevents new purchase and issue", () => {
    const { site, run, policy } = linked();
    site.departmentStaff!.Planning = { Früh: 0, Spät: 1, Nacht: 1 };
    const confirmed = run();
    expect(confirmed.issues).toEqual([]);
    expect(confirmed.inventory![0].inspection?.started).toBe(120);
    expect(confirmed.lots[0].stockUses![0].issuedAt).toBeGreaterThanOrEqual(
      510,
    );
    policy.confirmed = [];
    const purchase = run();
    expect(
      purchase
        .inventory!.filter((row) => row.source === "purchase")
        .every((r) => r.inspection!.started >= 510),
    ).toBe(true);
  });
  it("uses promised dates in the nominal schedule. Delay and rejection are observed separately", () => {
    const { run, policy, site, plan, options, test } = linked();
    const nominal = () => scheduleRules(site, [plan], options);
    const before = nominal();
    const timely = run();
    expect(
      timely.planning?.decisions.some((d) => d.reason.includes("overdue")),
    ).toBe(false);
    policy.delayHours = 3;
    const late = run();
    expect(
      late.planning!.decisions.find((d) => d.reason.includes("overdue"))?.at,
    ).toBe(120);
    expect(late.lots[0].start! - timely.lots[0].start!).toBe(180);
    test.outcomes!.forEach((o, i) => (o.probability = i === 1 ? 100 : 0));
    const failed = run();
    expect(failed.lots.every((l) => l.start === undefined)).toBe(true);
    expect(failed.inventory![0].issued).toBe(0);
    expect(nominal()).toEqual(before);
  });
  it("keeps the original booking in the plan view and across replay with paired inputs", () => {
    const { study, run } = fixture();
    const input = { baseline: structuredClone(study), variant: study };
    input.baseline.site.planner!.recovery = "fixed";
    const form = createExperiment(input, 1);
    form.inputs = {
      receiptDelayHours: 0,
      labPercent: 0,
      changeoverPercent: 0,
      processDraws: false,
    };
    const period = { weeks: 1, backlog: false };
    const saved = openExperiment(saveExperiment({ input, form, period }));
    const [pair] = prepareTrialSet(
      saved.input,
      period,
      [undefined],
      form.choices,
    )(form.inputs, 42);
    const result = replayPair(
      saved.input,
      period,
      undefined,
      form.choices,
      form.inputs,
      pair,
    );
    expect(result.a.run.planning!.slots[1].revision).toBeUndefined();
    expect(result.b.run.planning).toEqual(run().planning);
    const report = planningReport({ ...study, ...period, repeat: false });
    expect(
      report.operations.find((o) => o.lotId === "B-1" && o.step === "mix"),
    ).toMatchObject({ plannedStart: 475, actualStart: 40 });
  });
  it("creates a single horizon plan, retaining order and batch identities across weeks", () => {
    const { site, plan, options } = fixture();
    const two = simulatePeriod(site, [plan, plan], options);
    expect(two.issues).toEqual([]);
    expect(two.planning?.slots).toHaveLength(4);
    expect(
      two.planning!.decisions.filter(
        (d) => d.reason === "Create production plan",
      ),
    ).toHaveLength(1);
    expect(two.planning!.slots[2].at).toBeGreaterThanOrEqual(WEEK);
    expect(two.lots[3].start).toBe(WEEK + 10);
  });
});
