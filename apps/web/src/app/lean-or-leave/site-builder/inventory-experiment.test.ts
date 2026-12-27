import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { outcomeKey, processKey } from "./distribution-keys";
import { experimentRows } from "./experiment-design";
import {
  createExperiment,
  openExperiment,
  saveExperiment,
} from "./experiment-file";
import { materialFlow } from "./material-flow";
import { runTrialSet, replayPair } from "./monte-carlo-engine";
import { sampleStudy } from "./monte-carlo-inputs";
import { sensitivitySources } from "./sensitivity-study";
import { sampledRows } from "./trial-draws-report";
import { inspectProcess } from "./week-process";

function request() {
  const baseline = baselineV7Study();
  const { site, plan } = baseline;
  plan.orders = plan.orders.slice(0, 2);
  const graph = materialFlow(site, site.products[0]);
  const stock = graph.blocks.find((b) => b.flowRole === "inventory")!;
  stock.materialId = "base";
  stock.to = "stock";
  const lab = graph.blocks.find((b) => b.outcomes)!;
  lab.minutes = 30;
  delete lab.maxMinutes;
  lab.outcomes!.forEach((o, i) => (o.probability = i ? 0 : 100));
  const modelId = "goods";
  site.workflows!.push({ id: modelId, name: "Material flow", graph });
  const groupId = "receiving";
  const { exits } = inspectProcess(site, {
    stage: "receiving",
    modelId,
    groupId,
    releaseId: "",
  });
  site.inventory = [
    {
      modelId,
      groupId,
      releaseId: exits.find((e) => !e.hold)!.id,
      inventoryId: stock.id,
      materialId: "base",
      locationId: "stock",
      opening: 0,
      seed: 23,
    },
  ];
  const variant = structuredClone(baseline);
  variant.site.inventory![0].seed = 710;
  const input = { baseline, variant };
  const form = createExperiment(input, 1);
  form.inputs = {
    processDraws: true,
    receiptDelayHours: 0,
    changeoverPercent: 0,
    labPercent: 0,
  };
  const period = { weeks: 1, backlog: false };
  const result = outcomeKey(modelId, lab.id, lab.outcomes!);
  const test = processKey(modelId, lab.id);
  const pick = processKey(modelId, "pick");
  return { input, period, form, result, test, pick };
}

describe("Material flows in experiments", () => {
  it("pairs material streams by material across variants and preserves fixed seeds", () => {
    const { input, period, form } = request();
    const [pair] = runTrialSet(input, period, form.inputs, 42, [undefined]);
    const replay = replayPair(
      input,
      period,
      undefined,
      form.choices,
      form.inputs,
      pair,
    );
    const seed = replay.a.run.inventory![0].inspection!.seed;
    expect(replay.b.run.inventory![0].inspection!.seed).toBe(seed);
    const sample = (n: number, redraw?: number) =>
      sampleStudy(
        input.baseline,
        n,
        form.inputs,
        undefined,
        redraw ? { source: "processDraws", seed: redraw } : undefined,
      ).site.inventory![0].seed;
    expect(sample(42)).not.toBe(sample(43));
    expect(sample(42, 43)).toBe(sample(43));
    expect(input.baseline.site.inventory![0].seed).toBe(23);
    form.inputs.processDraws = false;
    expect(sample(43)).toBe(23);
    expect(input.variant.site.inventory![0].seed).toBe(710);
  });

  it("uses and reports the active purchase approval distribution once per pooled delivery", () => {
    const { input, period, form } = request();
    for (const study of [input.baseline, input.variant]) {
      const graph = study.site.workflows!.find((w) => w.id === "goods")!.graph;
      graph.blocks.push({
        id: "approval",
        groupId: "flow",
        kind: "activity",
        name: "Management approval",
        minutes: 15,
        people: 1,
      });
      graph.edges.find((e) => e.from === "open" && e.when === "no")!.to =
        "approval";
      graph.edges.push({
        from: "approval",
        to: "purchase",
        kind: "information",
      });
    }
    const key = processKey("goods", "approval");
    const field = experimentRows(input).find((v) => v.id === key);
    expect(field).toBeDefined();
    expect(field?.inactive).toBeUndefined();
    form.choices = {
      [key]: { kind: "empirical", origin: "measured", params: [125] },
    };
    const saved = openExperiment(saveExperiment({ input, period, form }));
    const [pair] = runTrialSet(
      saved.input,
      period,
      form.inputs,
      42,
      [undefined],
      form.choices,
    );
    const replay = replayPair(
      saved.input,
      period,
      undefined,
      form.choices,
      form.inputs,
      pair,
    );
    expect(replay.a.run.inventory![0].approval?.result.duration).toBe(15);
    expect(replay.b.run.inventory![0].approval?.result.duration).toBe(125);
    expect(
      sampledRows(saved, replay).find((r) => r.id === key)?.b.actual,
    ).toContain("125 min");
  });

  it("adds the run-wide delay once to an explicit material delay without changing the saved model", () => {
    const { input, form } = request();
    const policy = input.baseline.site.inventory![0];
    policy.delayHours = 3;
    input.baseline.options.receiptDelayHours = 20;
    const sampled = sampleStudy(input.baseline, 42, {
      ...form.inputs,
      processDraws: false,
      receiptDelayHours: 168,
    });
    const extra = sampled.options.receiptDelayHours! - 20;
    expect(extra).toBeGreaterThan(0);
    expect(sampled.site.inventory![0].delayHours).toBe(3 + extra);
    expect(policy.delayHours).toBe(3);
  });

  it("catalogues only linked work and replays one inbound result for a pooled shipment", () => {
    const { input, period, form, result, test, pick } = request();
    const rows = experimentRows(input);
    for (const id of [result, test, pick]) {
      const field = rows.find((v) => v.id === id);
      expect(field).toBeDefined();
      expect(field?.inactive).toBeUndefined();
    }
    form.choices = {
      [result]: { kind: "categorical", origin: "expert", params: [0, 100, 0] },
      [test]: { kind: "empirical", origin: "measured", params: [28] },
      [pick]: { kind: "empirical", origin: "measured", params: [12] },
    };
    const saved = openExperiment(saveExperiment({ input, period, form }));
    const [pair] = runTrialSet(
      saved.input,
      period,
      form.inputs,
      42,
      [undefined],
      form.choices,
    );
    const replay = replayPair(
      saved.input,
      period,
      undefined,
      form.choices,
      form.inputs,
      pair,
    );
    expect(replay.a.run.inventory?.[0].status).toBe("released");
    expect(replay.b.run.inventory?.[0].status).toBe("held");
    expect(replay.b.run.lots.every((l) => l.status === "blocked")).toBe(true);
    const report = sampledRows(saved, replay);
    expect(report.find((r) => r.id === result)?.a.actual).toContain("Passed 1");
    expect(report.find((r) => r.id === result)?.b.actual).toContain("Failed 1");
    expect(report.find((r) => r.id === test)?.b.actual).toContain("28 min");
    expect(report.find((r) => r.id === pick)?.b.actual).toBe("Not sampled");
    expect(sensitivitySources(saved).some((s) => s.id === "processDraws")).toBe(
      false,
    );
    form.choices[result] = {
      kind: "categorical",
      origin: "expert",
      params: [50, 50, 0],
    };
    expect(
      sensitivitySources({ input, period, form }).some(
        (s) => s.id === "processDraws",
      ),
    ).toBe(true);
  });
});
