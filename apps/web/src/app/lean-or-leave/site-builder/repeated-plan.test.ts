import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { planningSeries } from "./production-plan";
import { repeatedPlan } from "./repeated-plan";
import { simulatePeriod } from "./week-engine";
import { MAX_PROCESS_SEED, WEEK, type WeekPlan } from "./week-model";

function receipt(deliveryId?: string) {
  const { site, options, plan } = baselineV7Study();
  site.workflows = [
    {
      id: "audit-model",
      name: "Inspection",
      graph: {
        groups: [],
        edges: [],
        blocks: [
          {
            id: "test",
            name: "Inspection",
            kind: "activity",
            minutes: 20,
            maxMinutes: 80,
            people: 1,
            owner: "Lab",
            assetId: "lab",
          },
        ],
      },
    },
  ];
  const first: WeekPlan = {
    campaign: 1,
    orders: [
      {
        id: "A",
        routeId: plan.orders[0].routeId,
        batches: 1,
        priority: 1,
        release: 0,
        due: WEEK,
        process: {
          modelId: "audit-model",
          stage: "receiving",
          releaseId: "test",
          seed: 123,
          deliveryId,
        },
      },
    ],
  };
  return { site, options, first };
}

describe("Recurring checks", () => {
  it("draws new reproducible durations for separate receipts", () => {
    const { site, options, first } = receipt();
    const draw = (plan: WeekPlan) => {
      const weeks = planningSeries({
        site,
        plan,
        options,
        weeks: 6,
        repeat: true,
        backlog: false,
      });
      const result = simulatePeriod(site, weeks, options);
      expect(result.issues).toEqual([]);
      expect(result.lots).toHaveLength(4);
      return result.lots.map((lot) => {
        expect(lot.process?.sharedWith).toBeUndefined();
        return [lot.process!.seed, lot.process!.result!.duration];
      });
    };
    const previous = structuredClone(first);
    const draws = draw(first);
    expect(draws[0]).toEqual([123, 63]);
    expect(new Set(draws.map(([seed]) => seed)).size).toBe(4);
    expect(new Set(draws.map(([, duration]) => duration)).size).toBeGreaterThan(
      1,
    );
    expect(first).toEqual(previous);
    first.orders[0].release = 60;
    expect(draw(first)).toEqual(draws);
  });

  it("performs only one inspection when the same delivery is consumed again", () => {
    const { site, options, first } = receipt("R-42");
    const result = simulatePeriod(
      site,
      Array.from({ length: 4 }, (_, i) => repeatedPlan(first, i)),
      options,
    );
    expect(result.issues).toEqual([]);
    expect(result.lots.map((lot) => lot.process!.sharedWith)).toEqual([
      undefined,
      "W1-A-1",
      "W1-A-1",
      "W1-A-1",
    ]);
    expect(result.lots.map((lot) => lot.process!.seed)).toEqual([
      123, 123, 123, 123,
    ]);
  });

  it("preserves the base week and independently offsets unshared additional stages", () => {
    const { first } = receipt("R-42");
    const order = first.orders[0];
    order.additionalProcesses = [
      {
        stage: "film",
        modelId: "audit-model",
        releaseId: "test",
        seed: MAX_PROCESS_SEED,
      },
    ];
    expect(repeatedPlan(first, 0)).toBe(first);
    const seeds = Array.from({ length: 52 }, (_, i) => {
      const next = repeatedPlan(first, i).orders[0];
      expect(next.process).toBe(order.process);
      return next.additionalProcesses![0].seed!;
    });
    expect(new Set(seeds).size).toBe(52);
    expect(Math.max(...seeds)).toBe(MAX_PROCESS_SEED);
    expect(Math.min(...seeds)).toBeGreaterThan(0);
  });
});
