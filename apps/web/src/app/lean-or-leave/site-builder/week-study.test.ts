import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { routeForOrder } from "./commitment";
import { comparisonChanges, shiftPresets } from "./comparison-inputs";
import { comparisonOrders } from "./horizon";
import {
  compatible,
  normalizeDocument,
  routesAvailable,
} from "./project-model";
import { standardWeek, weekPlan } from "./week-defaults";
import { calculateStudy } from "./study-results";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { chainStudy } from "./week-resin-chain.fixture";
import { weekExample, weekRoutes } from "./week-routes";
import {
  MAX_STUDY_BYTES,
  parseStudy,
  planningIssue,
  readStudy,
  serializeStudy,
  validPlan,
} from "./week-study";

function fixture() {
  const site = weekExample();
  const plan = weekPlan(weekRoutes(site).routes);
  const options = {
    ...standardWeek(),
    bypass: true,
    crewBonus: 1,
    freezerSlots: 21,
    thawSlots: 16,
    vehicles: 2,
    fasterAsset: "F2",
  };
  return { site, plan, options };
}

describe("versioned week studies", () => {
  it("recreates the week using only the snapshot and anonymous crew codes", () => {
    const study = fixture();
    study.site.people[0].assignment = study.site.people[0].skills[0];
    study.site.people[0].name = "Private name";
    study.site.people[0].id = "personal identifier";
    const original = structuredClone(study);
    const json = serializeStudy(study);
    expect(json).not.toContain("Private name");
    expect(json).not.toContain("personal identifier");
    expect(JSON.parse(json)).toMatchObject({ schema: 7, engine: 27 });
    const loaded = parseStudy(json);
    for (const engine of [25, 26])
      expect(
        parseStudy(JSON.stringify({ ...JSON.parse(json), engine })),
      ).toEqual(loaded);
    expect(loaded.plan).toEqual(study.plan);
    expect(loaded.options).toEqual(study.options);
    expect(loaded.site.people[0]).toMatchObject({
      id: "P001",
      name: "P001",
      skills: study.site.people[0].skills,
      shift: study.site.people[0].shift,
      assignment: study.site.people[0].assignment,
    });
    expect(serializeStudy(loaded)).toEqual(json);
    const a = simulateWeek(study.site, study.plan, study.options);
    const b = simulateWeek(loaded.site, loaded.plan, loaded.options);
    expect(a.area).toBeGreaterThan(0);
    expect(b.lots).toEqual(a.lots);
    expect(b.area).toBe(a.area);
    loaded.site.assets[0].name = "Independent copy";
    expect(study).toEqual(original);
  });

  it.each([true, false])(
    "keeps dynamic material planning (%s) separate from an engine 23 baseline",
    (dynamicMaterials) => {
      const source = baselineV7Study();
      source.plan.orders = source.plan.orders.slice(0, 1);
      const legacy = { ...JSON.parse(serializeStudy(source)), engine: 23 };
      const baseline = parseStudy(JSON.stringify(legacy));
      expect(baseline.options.dynamicMaterials).toBeUndefined();
      const options = { ...baseline.options, dynamicMaterials };
      const variant = {
        ...baseline,
        options,
        period: { weeks: 1, week: 1, demand: "carry" as const },
      };
      const reference = { mode: "plan" as const, baseline };
      const { outcome } = calculateStudy({
        study: variant,
        comparison: reference,
      });
      const json = serializeStudy(
        variant,
        { ...outcome, savedAt: "2027-01-02T09:00:00.000Z" },
        reference,
      );
      const { study, comparison } = readStudy(json);
      expect(study.options.dynamicMaterials).toBe(dynamicMaterials);
      expect(comparison!.baseline.options.dynamicMaterials).toBeUndefined();
      const draft = normalizeDocument({
        site: study.site,
        study: {
          plan: study.plan,
          options: study.options,
          pinned: comparison!.baseline,
        },
      });
      expect(draft.study!.options.dynamicMaterials).toBe(dynamicMaterials);
      expect(draft.study!.pinned!.options.dynamicMaterials).toBeUndefined();
      for (const preset of shiftPresets(study.site, study.options))
        expect(preset.options.dynamicMaterials).toBe(dynamicMaterials);
      expect(
        comparisonChanges({ baseline: comparison!.baseline, variant: study })
          .rows,
      ).toEqual(
        dynamicMaterials
          ? [
              {
                name: "Reallocate released materials",
                before: "Off",
                after: "On",
              },
            ]
          : [],
      );
      const backdated = { ...JSON.parse(json), engine: 23 };
      expect(() => readStudy(JSON.stringify(backdated))).toThrow(
        /Dynamic material planning/,
      );
      delete backdated.options.dynamicMaterials;
      backdated.comparison.baseline.options.dynamicMaterials = dynamicMaterials;
      expect(() => readStudy(JSON.stringify(backdated))).toThrow(
        /Dynamic material planning/,
      );
    },
  );
  it("keeps pallet supply and a booked film start with one thaw slot in drafts, studies and comparisons", () => {
    const { site, plan, options } = chainStudy();
    const order = plan.orders[0];
    options.thawSlots = 1;
    order.bookings = [
      {
        batch: 1,
        step: "O1",
        assetId: weekRoutes(site).routes[0].upper.film.id,
        at: 2880,
      },
    ];
    const study = { site, plan, options };
    const as17 = () =>
      parseStudy(
        JSON.stringify({ ...JSON.parse(serializeStudy(study)), engine: 17 }),
      );
    const baseline = as17();
    expect(baseline.plan).toEqual(plan);
    order.resinSupply = { advanceMinutes: WEEK, delayMinutes: 0 };
    const variant = parseStudy(serializeStudy(study));
    expect(variant.plan).toEqual(plan);
    expect(variant.options.thawSlots).toBe(1);
    expect(compatible(site, variant)).toBe(true);
    const draft = normalizeDocument({
      site,
      study: { plan, options, pinned: variant },
    });
    expect(draft.study?.plan).toEqual(plan);
    expect(draft.study?.pinned?.plan).toEqual(plan);
    expect(
      comparisonOrders({ baseline, variant }).orders[0].resinSupply,
    ).toEqual(order.resinSupply);
    expect(
      comparisonOrders({ baseline: variant, variant: baseline }).orders[0]
        .resinSupply,
    ).toBeUndefined();
    expect(as17).toThrow(/newer production week/);
  });

  it("keeps film timings independent of pallet supply across drafts and comparison runs", () => {
    const baseline = chainStudy();
    baseline.plan.orders[0].resinSupply = {
      advanceMinutes: 45,
      delayMinutes: 20,
    };
    const as18 = (study: typeof baseline) =>
      parseStudy(
        JSON.stringify({ ...JSON.parse(serializeStudy(study)), engine: 18 }),
      );
    expect(as18(baseline).plan).toEqual(baseline.plan);
    const variant = structuredClone(baseline);
    const trial = { stagingMinutes: 15, changeMinutes: 3 };
    variant.plan.orders[0].filmTrial = trial;
    expect(() => as18(variant)).toThrow(/newer production week/);
    const draft = normalizeDocument({
      site: variant.site,
      study: { plan: variant.plan, options: variant.options, pinned: variant },
    });
    expect(draft.study?.plan).toEqual(variant.plan);
    expect(draft.study?.pinned?.plan).toEqual(variant.plan);
    const reopened = parseStudy(serializeStudy(variant));
    expect(compatible(reopened.site, reopened)).toBe(true);
    expect(comparisonOrders({ baseline, variant: reopened }).orders).toEqual(
      variant.plan.orders,
    );
    expect(
      comparisonOrders({ baseline: reopened, variant: baseline }).orders,
    ).toEqual(baseline.plan.orders);
  });

  it("keeps individual roll settings per film order in a saved study and a pinned comparison", () => {
    const baseline = baselineV7Study();
    baseline.plan.orders = baseline.plan.orders.slice(0, 2);
    baseline.plan.orders[0].filmTrial = { stagingMinutes: 5, changeMinutes: 2 };
    const as19 = (study: typeof baseline) =>
      parseStudy(
        JSON.stringify({ ...JSON.parse(serializeStudy(study)), engine: 19 }),
      );
    expect(as19(baseline).plan).toEqual(baseline.plan);
    const variant = structuredClone(baseline);
    variant.plan.orders[0].filmRolls = {
      dailyM: 12000,
      packMinutes: 2,
      labelMinutes: 1,
      directMinutes: 60,
    };
    expect(() => as19(variant)).toThrow(/newer production week/);
    const reopened = parseStudy(serializeStudy(variant));
    expect(compatible(reopened.site, reopened)).toBe(true);
    expect(comparisonOrders({ baseline, variant: reopened }).orders).toEqual(
      variant.plan.orders,
    );
    expect(
      comparisonOrders({ baseline: reopened, variant: baseline }).orders,
    ).toEqual(baseline.plan.orders);
    const draft = normalizeDocument({
      site: reopened.site,
      study: {
        plan: reopened.plan,
        options: reopened.options,
        pinned: baseline,
      },
    });
    expect(draft.study?.plan).toEqual(variant.plan);
    expect(draft.study?.pinned?.plan).toEqual(baseline.plan);
  });

  const campaign = {
    mode: "adaptive",
    setSize: 3,
    minLeadMinutes: 60,
    crossBatch: true,
    rollChangeMinutes: 5,
  } as const;

  const reuse = { mode: "prefer", changeMinutes: 7 } as const;

  it.each([
    {
      engine: 20,
      change: { filmCampaign: campaign },
      error: /Film campaigns require a newer/,
    },
    {
      engine: 21,
      change: { filmReuse: { mode: "prefer", changeMinutes: 0 } },
      error: /Film reuse requires a newer/,
    },
    {
      engine: 21,
      change: { filmReuse: { mode: "economic", changeMinutes: WEEK } },
      error: /Film reuse requires a newer/,
    },
    {
      engine: 22,
      change: { filmReuse: { ...reuse, beforeMix: true } },
      error: /Checking film before mixing requires a newer/,
    },
    {
      engine: 22,
      change: { filmReuse: { ...reuse, beforeMix: false } },
      error: /Checking film before mixing requires a newer/,
    },
  ] as const)(
    "round-trips $change separately from a pinned engine $engine baseline",
    ({ engine, change, error }) => {
      const baseline = baselineV7Study();
      baseline.plan.orders = baseline.plan.orders.slice(0, 2);
      baseline.plan.orders[0].filmRolls = {
        dailyM: 12000,
        packMinutes: 2,
        labelMinutes: 1,
        directMinutes: 60,
      };
      if (engine >= 21) baseline.plan.orders[0].filmCampaign = campaign;
      if (engine >= 22) baseline.plan.orders[0].filmReuse = reuse;
      const legacy = (study: typeof baseline) =>
        parseStudy(
          JSON.stringify({ ...JSON.parse(serializeStudy(study)), engine }),
        );
      expect(legacy(baseline).plan).toEqual(baseline.plan);
      // Keep references for all other inputs so the live comparison must
      // detect a change to this policy alone.
      const variant = {
        ...baseline,
        plan: {
          ...baseline.plan,
          orders: baseline.plan.orders.map((o, i) =>
            i ? o : { ...o, ...change },
          ),
        },
      };
      expect(() => legacy(variant)).toThrow(error);
      const reopened = parseStudy(serializeStudy(variant));
      expect(compatible(reopened.site, reopened)).toBe(true);
      for (const edited of [variant, reopened]) {
        expect(comparisonOrders({ baseline, variant: edited }).orders).toEqual(
          variant.plan.orders,
        );
        expect(
          comparisonOrders({ baseline: edited, variant: baseline }).orders,
        ).toEqual(baseline.plan.orders);
      }
      const draft = normalizeDocument({
        site: reopened.site,
        study: {
          plan: reopened.plan,
          options: reopened.options,
          pinned: baseline,
        },
      });
      expect(draft.study?.plan).toEqual(variant.plan);
      expect(draft.study?.pinned?.plan).toEqual(baseline.plan);
    },
  );

  it("accepts only a complete film reuse policy on a film campaign", () => {
    const { site, plan, options } = baselineV7Study();
    const [order] = plan.orders;
    plan.orders = [order];
    const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
    order.filmRolls = {
      dailyM: 12000,
      packMinutes: 2,
      labelMinutes: 1,
      directMinutes: 60,
    };
    order.filmReuse = { mode: "prefer", changeMinutes: 0 };
    expect(validPlan(plan)).toBe(false);
    expect(routeForOrder(route, order)).toBeUndefined();
    expect(planningIssue(site, plan, options)).toMatch(/enable film campaigns/);
    order.filmCampaign = campaign;
    expect(validPlan(plan)).toBe(true);
    expect(routeForOrder(route, order)).toBeDefined();
    for (const filmReuse of [
      null,
      [],
      {},
      { mode: "economic" },
      { changeMinutes: 0 },
      { ...order.filmReuse, mode: "other" },
      { ...order.filmReuse, mode: false },
      { ...order.filmReuse, sourceLot: "A" },
      { ...order.filmReuse, beforeMix: true, mixSkipped: true },
      ...[null, 0, 1, "false", "true", [], {}].map((beforeMix) => ({
        ...order.filmReuse,
        beforeMix,
      })),
      ...[-1, WEEK + 1, 0.1, true, "2", NaN, undefined].map(
        (changeMinutes) => ({ mode: "economic", changeMinutes }),
      ),
    ]) {
      const bad = { ...plan, orders: [{ ...order, filmReuse }] };
      expect(validPlan(bad)).toBe(false);
      expect(validPlan(bad, undefined, "draft")).toBe(false);
    }
    order.filmReuse.changeMinutes = WEEK + 1;
    expect(planningIssue(site, plan, options)).toMatch(/film reuse/);
    expect(routeForOrder(route, order)).toBeUndefined();
  });

  it("requires individual film tracking and a complete, bounded campaign on a film route", () => {
    const { plan } = fixture();
    const [order] = plan.orders;
    const filmRolls = {
      dailyM: 0,
      packMinutes: 0,
      labelMinutes: 0,
      directMinutes: 0,
    };
    const policy = {
      mode: "fixed",
      setSize: 1,
      minLeadMinutes: 0,
      crossBatch: false,
      rollChangeMinutes: 0,
    };
    const valid = (filmCampaign: unknown, change = {}) =>
      validPlan({
        ...plan,
        orders: [{ ...order, filmRolls, filmCampaign, ...change }],
      });
    expect(valid(policy)).toBe(true);
    expect(valid(policy, { filmRolls: undefined })).toBe(false);
    expect(valid(policy, { routeId: JSON.stringify(["sale", "resin"]) })).toBe(
      false,
    );
    expect(
      valid(policy, {
        routeId: "",
        process: { stage: "delivery", modelId: "in", releaseId: "approved" },
      }),
    ).toBe(false);
    for (const mode of ["alternate", "fixed", "adaptive"])
      expect(
        valid({
          ...policy,
          mode,
          setSize: 160,
          minLeadMinutes: WEEK,
          rollChangeMinutes: WEEK,
          crossBatch: true,
        }),
      ).toBe(true);
    for (const key of ["setSize", "minLeadMinutes", "rollChangeMinutes"]) {
      const first = key === "setSize" ? 1 : 0;
      const last = key === "setSize" ? 160 : WEEK;
      for (const value of [first - 1, last + 1, 1.5, true, "1", undefined])
        expect(valid({ ...policy, [key]: value })).toBe(false);
    }
    for (const bad of [
      null,
      [],
      {},
      { ...policy, mode: "custom" },
      { ...policy, mode: undefined },
      { ...policy, crossBatch: "false" },
      { ...policy, crossBatch: 1 },
      { ...policy, crossBatch: undefined },
      { ...policy, lotId: "A" },
    ])
      expect(valid(bad)).toBe(false);
  });

  it("keeps a stale roll draft editable but blocks replay against a drum recipe or an invalid roll length", () => {
    const standard = baselineV7Study();
    standard.plan.orders = standard.plan.orders.slice(0, 1);
    standard.plan.orders[0].filmM = 999;
    const override = baselineV7Study();
    override.plan.orders = override.plan.orders.slice(0, 1);
    override.options.packaging = "drums";
    for (const [study, issue] of [
      [chainStudy(), /tray crate/],
      [override, /packaging override/],
      [standard, /film and tape lengths/],
    ] as const) {
      const { site, plan, options } = study;
      plan.orders[0].filmRolls = {
        dailyM: 12000,
        packMinutes: 2,
        labelMinutes: 1,
        directMinutes: 60,
      };
      const draft = normalizeDocument({ site, study: { plan, options } });
      expect(draft.study?.plan.orders).toEqual(plan.orders);
      expect(compatible(site, study)).toBe(false);
      expect(() => parseStudy(serializeStudy(study))).toThrow(issue);
    }
  });

  it("requires a film route, an explicit daily rate and all three whole times", () => {
    const { plan } = fixture();
    const [order] = plan.orders;
    const valid = (filmRolls: unknown, change = {}) =>
      validPlan({ ...plan, orders: [{ ...order, filmRolls, ...change }] });
    const trial = {
      dailyM: 0,
      packMinutes: 0,
      labelMinutes: 0,
      directMinutes: 0,
    };
    expect(valid(trial)).toBe(true);
    for (const key of Object.keys(trial)) {
      const limit = key === "dailyM" ? 1_000_000 : WEEK;
      expect(valid({ ...trial, [key]: limit })).toBe(true);
      for (const value of [-1, limit + 1, 0.1, true, "3", undefined]) {
        expect(valid({ ...trial, [key]: value })).toBe(false);
      }
      expect(
        valid(
          Object.fromEntries(Object.entries(trial).filter(([k]) => k !== key)),
        ),
      ).toBe(false);
    }
    for (const bad of [
      null,
      [],
      {},
      { ...trial, release: 10 },
      { ...trial, lotId: "A" },
    ])
      expect(valid(bad)).toBe(false);
    expect(valid(trial, { routeId: JSON.stringify(["sale", "resin"]) })).toBe(
      false,
    );
    expect(
      valid(trial, {
        routeId: "",
        process: { stage: "delivery", modelId: "in", releaseId: "approved" },
      }),
    ).toBe(false);
  });

  it("accepts only whole-minute coating trials on film orders", () => {
    const { plan } = fixture();
    const [order] = plan.orders;
    const trial = { stagingMinutes: 0, changeMinutes: WEEK };
    const valid = (filmTrial: unknown, change = {}) =>
      validPlan({ ...plan, orders: [{ ...order, filmTrial, ...change }] });
    expect(valid(trial)).toBe(true);
    for (const bad of [
      null,
      [],
      {},
      { stagingMinutes: 0 },
      { changeMinutes: 0 },
      { ...trial, stagingMinutes: -1 },
      { ...trial, changeMinutes: WEEK + 1 },
      { ...trial, stagingMinutes: 0.5 },
      { ...trial, changeMinutes: false },
      { ...trial, usedKg: 20 },
    ])
      expect(valid(bad)).toBe(false);
    expect(valid(trial, { routeId: JSON.stringify(["sale", "resin"]) })).toBe(
      false,
    );
    expect(
      valid(trial, {
        routeId: "",
        process: { stage: "delivery", modelId: "in", releaseId: "approved" },
      }),
    ).toBe(false);
  });

  it("accepts only whole-minute pallet supply inputs on film routes", () => {
    const { plan } = fixture();
    const [order] = plan.orders;
    const supply = { advanceMinutes: 0, delayMinutes: WEEK };
    const valid = (resinSupply: unknown, change = {}) =>
      validPlan({ ...plan, orders: [{ ...order, resinSupply, ...change }] });
    expect(valid(supply)).toBe(true);
    for (const bad of [
      null,
      [],
      {},
      { delayMinutes: 0 },
      { advanceMinutes: 0 },
      { ...supply, advanceMinutes: -1 },
      { ...supply, advanceMinutes: WEEK + 1 },
      { ...supply, delayMinutes: 1.5 },
      { ...supply, delayMinutes: true },
      { ...supply, readyAt: 30 },
    ])
      expect(valid(bad)).toBe(false);
    for (const routeId of ["missing", JSON.stringify(["sale", "resin"])]) {
      expect(valid(undefined, { routeId })).toBe(true);
      expect(valid(supply, { routeId })).toBe(false);
    }
    const delivery = {
      routeId: "",
      process: { stage: "delivery", modelId: "in", releaseId: "approved" },
    };
    expect(valid(undefined, delivery)).toBe(true);
    expect(valid(supply, delivery)).toBe(false);
  });

  it("preserves engine 13 and requires a newer engine only for new equipment data", () => {
    const study = fixture();
    const old = () =>
      parseStudy(
        JSON.stringify({ ...JSON.parse(serializeStudy(study)), engine: 13 }),
      );
    expect(old().plan).toEqual(study.plan);
    const mixer = study.site.assets.find(
      (a) => a.kind === "mixer" && a.recipes?.length,
    )!;
    const phase = mixer.recipes![0].phases[0];
    phase.people = 0;
    phase.attendance = "automatic";
    expect(
      parseStudy(serializeStudy(study)).site.assets.find(
        (a) => a.id === mixer.id,
      )!.recipes![0].phases[0],
    ).toEqual(phase);
    expect(old).toThrow(/newer production week/);
    delete phase.people;
    delete phase.attendance;
    mixer.parts[0].maintenance = {
      duration: 40,
      elapsed: 0,
      requiresStop: false,
    };
    expect(old).toThrow(/newer production week/);
  });
  it("distinguishes a study from a plant, a stale engine, stored KPIs or an oversized transfer", () => {
    const s = fixture();
    const data = JSON.parse(serializeStudy(s));
    for (const bad of [
      s.site,
      null,
      [],
      { ...data, schema: data.schema + 1 },
      { ...data, engine: 3 },
      { ...data, result: { area: 1000000 } },
      { ...data, site: { assets: [] } },
    ]) {
      expect(() => parseStudy(JSON.stringify(bad))).toThrow(
        /production week file/,
      );
    }
    expect(() => parseStudy("invalid")).toThrow(/JSON/);
    expect(() => parseStudy("ä".repeat(MAX_STUDY_BYTES / 2 + 1))).toThrow(
      /2 MB/,
    );
  });

  it("rejects orders with unknown routes, duplicates, impossible dates, excess quantities or injected fields", () => {
    const data = JSON.parse(serializeStudy(fixture()));
    const first = data.plan.orders[0];
    const over = Array.from({ length: 7 }, (_, i) => ({
      ...first,
      id: "A0" + i,
      batches: 8,
    }));
    const invalid = [
      [],
      [first, first],
      over,
      ...[
        { id: " " },
        { routeId: "missing" },
        { batches: 9 },
        { priority: 0 },
        { due: 52 * WEEK + 1 },
        { release: WEEK, due: WEEK + 1 },
        { release: -1 },
        { release: 1, due: 1 },
        { due: 1.5 },
        { extra: 42 },
      ].map((change) => [{ ...first, ...change }]),
    ];
    for (const orders of invalid) {
      expect(() =>
        parseStudy(JSON.stringify({ ...data, plan: { ...data.plan, orders } })),
      ).toThrow(/weekly plan/);
    }
    data.plan.campaign = 0;
    expect(() => parseStudy(JSON.stringify(data))).toThrow(/weekly plan/);
  });

  it("uses the same settings contract on import and export", () => {
    const s = fixture();
    const data = JSON.parse(serializeStudy(s));
    for (const invalid of [
      { vehicles: 0 },
      { logistics24: "true" },
      { bypass: undefined },
      { labSlots: 201 },
      { returnMinutes: 1.5 },
      { coldMinutes: -1 },
      { freezerSlots: null },
      { dynamicLogistics: 1 },
      { dynamicMaterials: 1 },
      { dynamicMaterials: "false" },
      { dynamicMaterials: null },
      { drivers: 201 },
      { receiptDelayHours: -1 },
      { receiptDelayHours: 8761 },
      { receiptDelayHours: 1.25 },
      { drivers: 0 },
      { rollBuffers: 0 },
      { slitterStops: 31 },
      { slitterStops: 1.5 },
      { pickupHours: -1 },
      { pickupHours: 169 },
      { pickupHour: 24 },
      { pickupHour: true },
      { pickupEarlyHours: -1 },
      { pickupEarlyHours: 52 * 168 + 1 },
      { defectMinutes: 0 },
      { defectMinutes: 1.5 },
      { defectMinutes: 1441 },
      { outageAsset: "F2" },
      { outageStart: 0, outageMinutes: 120 },
      { outageAsset: "F2", outageStart: 52 * WEEK, outageMinutes: 1 },
      { outageAsset: "F2", outageStart: 0, outageMinutes: 0 },
      { outageAsset: "F2", outageStart: 0, outageMinutes: 52 * WEEK + 1 },
      { outageAsset: "F2", outageStart: false, outageMinutes: 1 },
      { outageAsset: "invalid", outageStart: 0, outageMinutes: 90 },
      { crewBonus: 31 },
      { thawSlots: 0 },
      { width: 2 },
      { fasterAsset: "unknown" },
      { fasterAsset: "lab" },
      { packaging: "other" },
      { unknown: 1 },
    ]) {
      expect(() =>
        parseStudy(
          JSON.stringify({ ...data, options: { ...s.options, ...invalid } }),
        ),
      ).toThrow(/experiment settings/);
    }
    expect(() =>
      serializeStudy({ ...s, options: { ...s.options, vehicleSlots: 0 } }),
    ).toThrow(/experiment settings/);
  });

  it("keeps flow assumptions and customer deadlines across stored studies", () => {
    const { site, plan, options } = fixture();
    plan.orders[0].due = 2 * WEEK + 6 * 1440;
    plan.orders[1].due = 52 * WEEK;
    const trial = {
      plan,
      options: {
        ...options,
        dynamicLogistics: true,
        dynamicMaterials: true,
        drivers: 1,
        rollBuffers: true,
        slitterStops: 3,
        defectMinutes: 11,
        pickupHours: 24,
        pickupEarlyHours: 0,
        pickupHour: 15,
        receiptDelayHours: 48,
        outageAsset: "F2",
        outageStart: WEEK + 4 * 60,
        outageMinutes: 480,
      },
    };
    const doc = normalizeDocument({ site, study: trial });
    expect(doc.study).toEqual(trial);
    expect(compatible(doc.site, doc.study!)).toBe(true);
    const saved = serializeStudy({ site, ...trial });
    const copy = parseStudy(saved);
    expect(copy).toMatchObject(trial);
    expect(serializeStudy(copy)).toBe(saved);
    const run = simulateWeek(copy.site, copy.plan, copy.options);
    expect(run.issues).toEqual([]);
    expect(run.lots.map((lot) => lot.status)).toEqual(
      simulateWeek(site, plan, trial.options).lots.map((lot) => lot.status),
    );
  });

  it("keeps stale outage assignments repairable and blocks simulation and publication", () => {
    const { site, plan, options } = fixture();
    for (const outageAsset of [
      "retired",
      weekRoutes(site).routes[0].upper.freezer.id,
    ]) {
      const study = {
        plan,
        options: {
          ...options,
          outageAsset,
          outageStart: 0,
          outageMinutes: 120,
        },
      };
      const doc = normalizeDocument({ site, study });
      expect(doc.study).toEqual(study);
      expect(compatible(doc.site, doc.study!)).toBe(false);
      expect(simulateWeek(site, plan, study.options).issues[0]).toMatch(
        /technical stop/,
      );
      expect(() => serializeStudy({ site, ...study })).toThrow(
        /technical stop/,
      );
    }
  });

  it("cannot reference a route removed from the attached plant", () => {
    const data = JSON.parse(serializeStudy(fixture()));
    data.site.products[0].flows = [];
    expect(() => parseStudy(JSON.stringify(data))).toThrow(/approved routes/);
  });

  it("round trips a frozen study, reserving individual operations across weeks", () => {
    const { site, plan, options } = fixture();
    const route = weekRoutes(site).routes[0];
    const order = plan.orders[0];
    order.bookings = [
      { batch: 1, step: "mix", assetId: route.upper.mixer.id, at: 0 },
      { batch: 1, step: "O1", assetId: route.upper.film.id, at: 2 * 1440 },
      {
        batch: 1,
        step: "U1",
        assetId: route.upper.film.id,
        at: 2 * 1440 + 140,
      },
      { batch: 1, step: "T1", assetId: route.tape.id, at: WEEK + 60 },
      { batch: 1, step: "T1.1-S", assetId: route.slitter.id, at: 2 * WEEK },
      {
        batch: 2,
        step: "mix",
        assetId: route.upper.mixer.id,
        at: 52 * WEEK - 1,
      },
    ];
    const study = {
      plan: { ...plan, frozen: true },
      options: { ...options, freezerSlots: 300, freezerOpening: 294 },
    };
    const doc = normalizeDocument({ site, study });
    expect(doc.study).toEqual(study);
    expect(compatible(doc.site, doc.study!)).toBe(true);
    const file = serializeStudy({ site, ...study });
    const restored = parseStudy(file);
    expect(restored).toMatchObject(study);
    expect(serializeStudy(restored)).toBe(file);
  });

  it("keeps stale operation targets repairable without running or sharing the wrong route", () => {
    const { site, plan, options } = fixture();
    const route = weekRoutes(site).routes[0];
    for (const [step, assetId] of [
      ["mix", route.tape.id],
      ["O1", "retired"],
      ["U160", route.upper.film.id],
      ["T1.160-S", route.slitter.id],
    ]) {
      plan.orders[0].bookings = [{ batch: 1, step, assetId, at: 0 }];
      const doc = normalizeDocument({ site, study: { plan, options } });
      expect(doc.study!.plan).toEqual(plan);
      expect(routesAvailable(doc.site, doc.study!)).toBe(true);
      expect(compatible(doc.site, doc.study!)).toBe(false);
      expect(() => serializeStudy({ site, plan, options })).toThrow(
        /weekly plan/,
      );
    }
  });

  it("rejects malformed, duplicate or unassigned starts and an opening above capacity", () => {
    const { site, plan, options } = fixture();
    const row = {
      batch: 1,
      step: "mix",
      assetId: weekRoutes(site).routes[0].upper.mixer.id,
      at: 0,
    };
    for (const bookings of [
      [],
      [row, row],
      [null],
      {},
      ...[
        { batch: 0 },
        { batch: 3 },
        { at: -1 },
        { at: 52 * WEEK },
        { at: 1.5 },
        { at: true },
        { step: "U0" },
        { step: "T1.1" },
        { step: "S1" },
        { step: "T161" },
        { assetId: "" },
        { result: "private" },
      ].map((change) => [{ ...row, ...change }]),
    ]) {
      const orders = [{ ...plan.orders[0], bookings }];
      expect(() =>
        normalizeDocument({
          site,
          study: { plan: { ...plan, orders }, options },
        }),
      ).toThrow(/weekly plan/);
    }
    for (const freezerOpening of [0, 21, 22, -1, 0.5, 1_000_001]) {
      const trial = { site, plan, options: { ...options, freezerOpening } };
      if (freezerOpening === 0 || freezerOpening === 21)
        expect(parseStudy(serializeStudy(trial)).options.freezerOpening).toBe(
          freezerOpening,
        );
      else
        expect(() => serializeStudy(trial)).toThrow(
          /weekly plan|experiment settings/,
        );
    }
    expect(
      compatible(site, { plan, options: { ...options, freezerOpening: 22 } }),
    ).toBe(false);
  });
});
