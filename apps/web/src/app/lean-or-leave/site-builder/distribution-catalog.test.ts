import { describe, expect, it } from "vitest";
import { distributionCatalog, validUncertainty } from "./distribution-catalog";
import {
  cellField,
  cellKey,
  inspectionKey,
  partKey,
  processKey,
  sampleKey,
  setDistribution,
  speedKey,
  staffKey,
} from "./distribution-keys";
import { defaultDistribution, type Distribution } from "./distribution";
import { readCell, writeCell } from "./changeovers";
import { exampleSite } from "./example";
import { saveMaterial } from "./materials";
import { parseProject } from "./storage";
import { scaledRecipe } from "./recipe-scaling";
import {
  applyMaterialDefaults,
  resolvedSample,
  withMaterialPlans,
} from "./sample-plan";
import { werkSite } from "./werk-v7";

const measured: Distribution = {
  kind: "empirical",
  params: [8, 10, 12, 25],
  origin: "measured",
  note: "Shift log",
};
const alarm = defaultDistribution("failure", 0);

function shared() {
  const site = exampleSite();
  site.recipeVersion = 6;
  for (const p of site.products) p.steps[0].outputMaterialId = "h1";
  const model = withMaterialPlans(site);
  const material = model.materials!.find((m) => m.id === "h1")!;
  material.inspection!.uncertainty = { measurement: measured };
  return {
    model,
    material,
    product: model.products[0],
    step: model.products[0].steps[0],
  };
}

describe("Monte Carlo source fields", () => {
  it("addresses activities by process and block and excludes durations controlled by other models", () => {
    const site = exampleSite();
    const activity = {
      id: "inspect",
      kind: "activity" as const,
      name: "Inspect",
      minutes: 5,
    };
    site.workflows = ["A", "B"].map((id) => ({
      id,
      name: "Inspection " + id,
      graph: {
        groups: [],
        edges: [],
        blocks: [
          {
            ...activity,
            ...(id === "A" ? { durationDistribution: measured } : {}),
          },
        ],
      },
    }));
    const rows = distributionCatalog(parseProject(JSON.stringify(site))).filter(
      (v) => v.modelId,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      id: processKey("A", "inspect"),
      field: processKey("A", "inspect"),
      modelId: "A",
      blockId: "inspect",
      nominal: 5,
      value: measured,
    });
    expect(rows[1].value).toBeUndefined();
    expect(rows[1].id).toBe(processKey("B", "inspect"));
    const block = site.workflows[0].graph.blocks[0];
    block.maxMinutes = 10;
    expect(validUncertainty(site)).toBe(false);
    expect(() => parseProject(JSON.stringify(site))).toThrow();
    delete block.durationDistribution;
    expect(distributionCatalog(site).filter((v) => v.modelId)).toHaveLength(1);
    delete block.maxMinutes;
    block.times = [{ people: 1, minutes: 6 }];
    expect(distributionCatalog(site).filter((v) => v.modelId)).toHaveLength(1);
  });
  it("addresses independent matrix directions, crews and activities, pruning only deleted cells", () => {
    const site = werkSite();
    const mixer = site.assets.find((a) => a.id === "M1")!;
    const pair = { from: "H1", to: "H2", people: mixer.crew };
    const field = cellField("setup", "H1", "H2", pair.people);
    const key = cellKey("M1", "setup", "H1", "H2", pair.people);
    mixer.uncertainty = { [field]: measured };
    const rows = distributionCatalog(site);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(rows.filter((v) => v.value).map((v) => v.id)).toEqual([key]);
    expect(rows.find((v) => v.id === key)).toMatchObject({
      assetId: mixer.id,
      cell: { activity: "setup", ...pair },
      field,
      nominal: readCell(mixer, "setup", pair),
      domain: "time",
      value: measured,
    });
    expect(rows.some((v) => v.inactive === "Different scheduled crew")).toBe(
      true,
    );
    Object.assign(mixer, writeCell(mixer, "cleaning", pair, undefined));
    expect(distributionCatalog(site).find((v) => v.id === key)?.value).toEqual(
      measured,
    );
    Object.assign(mixer, writeCell(mixer, "cleaning", pair, 5));
    Object.assign(mixer, writeCell(mixer, "setup", pair, 20));
    expect(distributionCatalog(site).find((v) => v.id === key)).toMatchObject({
      value: measured,
      nominal: 20,
    });
    Object.assign(mixer, writeCell(mixer, "setup", pair, undefined));
    expect(mixer.uncertainty).toBeUndefined();
    expect(distributionCatalog(site).some((v) => v.id === key)).toBe(false);
    expect(parseProject(JSON.stringify(site))).toEqual(site);
  });
  it("retains provenance and stable source ownership for inherited, detached and overridden measurements", () => {
    const { model, material, product, step } = shared();
    const transport = sampleKey(product.id, step.id, "transport");
    const failure = sampleKey(product.id, step.id, "failure");
    const lab = sampleKey(product.id, step.id, "measurement");
    const materialLab = inspectionKey(material.id, "measurement");
    step.sample!.uncertainty = { transport: measured, failure: alarm };
    const rows = distributionCatalog(parseProject(JSON.stringify(model)));
    expect(rows.filter((v) => v.id === materialLab)).toHaveLength(1);
    expect(rows.find((v) => v.id === materialLab)).toMatchObject({
      value: measured,
      materialId: material.id,
      field: "inspection-measurement",
    });
    expect(rows.some((v) => v.id === lab)).toBe(false);
    expect(rows.find((v) => v.id === failure)).toMatchObject({
      value: alarm,
      productId: product.id,
      stepId: step.id,
      field: "failure",
    });
    expect(rows.find((v) => v.id === transport)?.value).toEqual(measured);
    expect(resolvedSample(model, step)!.uncertainty?.measurement).toEqual(
      measured,
    );
    const detached = saveMaterial(model, {
      ...material,
      inspection: undefined,
    });
    expect(
      distributionCatalog(detached).find((v) => v.id === lab)?.value,
    ).toEqual(measured);
    expect(
      distributionCatalog(detached).some((v) => v.id === materialLab),
    ).toBe(false);
    step.sample!.measurement = 42;
    expect(
      resolvedSample(model, step)!.uncertainty?.measurement,
    ).toBeUndefined();
    const local = defaultDistribution("time", 42);
    step.sample!.uncertainty!.measurement = local;
    expect(distributionCatalog(model).find((v) => v.id === lab)?.value).toEqual(
      local,
    );
    step.sample = applyMaterialDefaults(step.sample!);
    expect(step.sample.uncertainty).toEqual({
      transport: measured,
      failure: alarm,
    });
    material.inspection!.trigger = "receipt";
    expect(
      distributionCatalog(model).find((v) => v.id === failure)?.inactive,
    ).toBe("Test on receipt");
    delete material.inspection!.trigger;
    material.inspection!.triggers = ["receipt", "production"];
    expect(
      distributionCatalog(model).find((v) => v.id === failure)?.inactive,
    ).toBeUndefined();
    material.inspection!.triggers = ["dispatch"];
    expect(
      distributionCatalog(model).find((v) => v.id === failure)?.inactive,
    ).toBe("No production test");
    expect(
      distributionCatalog(model).find((v) => v.id === materialLab)?.inactive,
    ).toBe("No receiving or production test");
  });
  it("keeps a speed profile per machine recipe and one absence profile per shift, without changing plant defaults", () => {
    const site = werkSite();
    const original = JSON.stringify(site);
    expect(distributionCatalog(site).every((x) => !x.value)).toBe(true);
    expect(
      distributionCatalog(site).filter((x) => x.domain === "absence"),
    ).toHaveLength(3);
    expect(JSON.stringify(site)).toEqual(original);
    const id = staffKey("Früh");
    site.uncertainty = setDistribution(
      site.uncertainty,
      id,
      defaultDistribution("absence", 0),
    );
    const machine = site.assets.find((a) =>
      a.recipes?.some((r) => r.speedMPerMinute),
    )!;
    const recipe = machine.recipes!.find((r) => r.speedMPerMinute)!;
    recipe.uncertainty = {
      speed: defaultDistribution("speed", recipe.speedMPerMinute!),
    };
    const speed = speedKey(machine.id, recipe.productId, recipe.stepId);
    const old = site.uncertainty;
    const rows = distributionCatalog(parseProject(JSON.stringify(site)));
    expect(rows.filter((v) => v.value).map((v) => v.id)).toEqual([id, speed]);
    expect(rows.find((v) => v.id === id)).toMatchObject({
      shift: "Früh",
      field: id,
    });
    expect(rows.find((v) => v.id === speed)).toMatchObject({
      assetId: machine.id,
      productId: recipe.productId,
      stepId: recipe.stepId,
      field: "speed",
    });
    const qualified = scaledRecipe(
      machine,
      { ...machine, id: "another", capacity: machine.capacity / 2 },
      recipe,
      [{ productId: recipe.productId, stepId: recipe.stepId }],
    );
    expect(qualified.uncertainty?.speed).toBeUndefined();
    expect(recipe.uncertainty?.speed).toBeDefined();
    site.uncertainty = setDistribution(site.uncertainty, id);
    expect(site.uncertainty).toBeUndefined();
    expect(old?.[id]?.kind).toBe("binomial");
  });
  it("validates absence rates for every team and person", () => {
    const site = werkSite();
    site.uncertainty = {
      [staffKey("Nacht", "Warehouse")]: { ...measured, params: [0, 100] },
    };
    expect(validUncertainty(site)).toBe(true);
    site.people[0].absence = { ...measured, params: [101] };
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Distributions/);
    site.people[0].absence = defaultDistribution("time", 5);
    expect(validUncertainty(site)).toBe(false);
    site.people[0].absence = defaultDistribution("absence", 0);
    site.uncertainty[staffKey("Spät", "Lab")] = defaultDistribution("time", 10);
    expect(validUncertainty(site)).toBe(false);
  });

  it("prevents a removed component from retargeting another part's archived experiment", () => {
    const site = werkSite();
    const machine = site.assets.find((a) => a.id === "M1")!;
    const first = machine.parts[0];
    first.maintenance = { elapsed: 10, duration: 20 };
    first.uncertainty = {
      hours: defaultDistribution("interval", first.hours),
      duration: measured,
    };
    const id = partKey(machine.id, 0, "hours", first.name);
    expect(
      distributionCatalog(parseProject(JSON.stringify(site))).find(
        (v) => v.id === id,
      ),
    ).toMatchObject({
      unit: "h",
      rate: "Per service cycle",
      domain: "interval",
      assetId: machine.id,
      field: "hours-0",
    });
    machine.parts[0] = { ...first, name: "Other component" };
    expect(distributionCatalog(site).some((v) => v.id === id)).toBe(false);
  });
  it("rejects orphan fields, invalid origins, corrupt maps, and incompatible distributions on import", () => {
    const { model, material, step } = shared();
    for (const settings of [
      null,
      [],
      { unknown: measured },
      { measurement: alarm },
      { transport: alarm },
      { failure: { ...alarm, origin: "invalid" } },
    ]) {
      step.sample!.uncertainty = settings as never;
      expect(validUncertainty(model)).toBe(false);
      expect(() => parseProject(JSON.stringify(model))).toThrow(
        /Distributions/,
      );
    }
    delete step.sample!.uncertainty;
    material.inspection!.uncertainty!.measurement = alarm;
    expect(validUncertainty(model)).toBe(false);
    expect(() => distributionCatalog(model)).toThrow();
  });
});
