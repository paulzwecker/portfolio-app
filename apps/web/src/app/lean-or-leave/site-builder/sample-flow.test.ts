import { expect, it } from "vitest";
import { batchRoutes } from "./batch-routes";
import { saveMaterial } from "./materials";
import { parseProject } from "./storage";
import { exampleSite } from "./example";
import { withoutAsset } from "./model";
import {
  exampleSample,
  exampleInspection,
  inspectionFrequency,
  validInspection,
  withStepOutput,
  withMaterialPlans,
  applyMaterialDefaults,
  sampleMinutes,
  validSamplePlan,
  resolvedSample,
} from "./sample-plan";

it("starts planning after both the sample and notification arrive", () => {
  const plan = exampleSample("lab");
  expect(sampleMinutes(plan)).toBe(70);
  expect(sampleMinutes({ ...plan, channel: "digital", people: 3 })).toBe(70);
  expect(sampleMinutes({ ...plan, notification: 0 })).toBe(65);
  expect(sampleMinutes({ ...plan, notification: 15 })).toBe(65);
  expect(sampleMinutes({ ...plan, transport: 40 })).toBe(90);
});

it("retains settings but withholds the preview when a lab is removed", () => {
  const site = exampleSite();
  const sample = exampleSample("lab");
  site.products[0].steps[0].sample = sample;
  expect(validSamplePlan(sample, site)).toBe(true);
  const updated = withoutAsset(site, "lab");
  const pending = resolvedSample(updated, updated.products[0].steps[0])!;
  expect(pending).toEqual(exampleSample());
  expect(sampleMinutes(pending)).toBeUndefined();
  expect(validSamplePlan(pending, updated)).toBe(true);
  expect(validSamplePlan(sample, updated)).toBe(false);
});

it("rejects malformed or incomplete lab plans and references to other assets", () => {
  const site = exampleSite();
  for (const patch of [
    { labId: "M3" },
    { people: 0 },
    { people: 1.5 },
    { people: 31 },
    { measurement: 0 },
    { sampling: undefined },
    { recipients: " " },
    { transport: -1 },
    { channel: "fax" },
    { feedback: Infinity },
  ]) {
    expect(validSamplePlan({ ...exampleSample("lab"), ...patch }, site)).toBe(
      false,
    );
  }
  expect(validSamplePlan(null, site)).toBe(false);
});

it("moves shared values to the material and keeps only explicit deviations on each route", () => {
  const site = exampleSite();
  site.recipeVersion = 6;
  for (const product of site.products) product.steps[0].outputMaterialId = "h1";
  site.products[1].steps[0].sample = {
    ...exampleSample("lab"),
    measurement: 60,
    notification: 7,
  };
  const old = JSON.stringify(site);
  const upgraded = withMaterialPlans(site);
  expect(JSON.stringify(site)).toEqual(old);
  const material = upgraded.materials!.find((m) => m.id === "h1")!;
  expect(material.inspection).toMatchObject({
    people: 2,
    sampling: 5,
    measurement: 30,
    frequency: "lot",
  });
  expect(
    upgraded.materials!.find((m) => m.id === "base")!.inspection,
  ).toMatchObject({
    method: "Wareneingangsprüfung",
  });
  const first = upgraded.products[0].steps[0];
  const second = upgraded.products[1].steps[0];
  expect(first.sample).not.toHaveProperty("measurement");
  expect(second.sample).not.toHaveProperty("sampling");
  expect(second.sample).toMatchObject({ measurement: 60, notification: 7 });
  const updated = saveMaterial(upgraded, {
    ...material,
    inspection: { ...material.inspection!, sampling: 9, measurement: 20 },
  });
  expect(resolvedSample(updated, first)).toMatchObject({
    sampling: 9,
    measurement: 20,
  });
  expect(resolvedSample(updated, second)).toMatchObject({
    sampling: 9,
    measurement: 60,
    notification: 7,
  });
  expect(sampleMinutes(resolvedSample(updated, first)!)).toEqual(64);
  expect(
    batchRoutes(updated, updated.products[0]).routes[0].sample,
  ).toMatchObject({ sampling: 9, measurement: 20 });
  const unlinked = saveMaterial(updated, {
    ...material,
    inspection: undefined,
  });
  expect(unlinked.products[0].steps[0].sample).toEqual(
    resolvedSample(updated, first),
  );
  expect(unlinked.products[1].steps[0].sample).toEqual(
    resolvedSample(updated, second),
  );
  expect(parseProject(JSON.stringify(unlinked))).toEqual(unlinked);
  expect(
    resolvedSample(updated, {
      ...second,
      sample: applyMaterialDefaults(second.sample!),
    }),
  ).toMatchObject({ sampling: 9, measurement: 20, notification: 7 });
  expect(withMaterialPlans(updated)).toEqual(updated);
  expect(parseProject(JSON.stringify(updated))).toEqual(updated);
});

it("retains a complete plan when disconnecting a material and re-links matching values on first attach", () => {
  const initial = exampleSite();
  initial.recipeVersion = 6;
  initial.products[0].steps[0].outputMaterialId = "h1";
  const standard = initial.materials!.find((m) => m.id === "h1")!;
  const site = saveMaterial(initial, {
    ...standard,
    inspection: exampleInspection(initial.products[0].steps[0]),
  });
  const step = site.products[0].steps[0];
  expect(step.sample).not.toHaveProperty("people");
  const detached = withStepOutput(site, step);
  expect(detached.sample).toEqual(exampleSample("lab"));
  const switched = withStepOutput(site, detached, "h1");
  expect(switched.sample).toEqual(step.sample);
  expect(resolvedSample(site, switched)).toEqual(exampleSample("lab"));
  expect(
    resolvedSample(site, { ...switched, sample: undefined }),
  ).toBeUndefined();
});

it("checks persisted material plans, output links, overrides and spool length", () => {
  const initial = exampleSite();
  initial.recipeVersion = 6;
  initial.products[0].steps[0].outputMaterialId = "h1";
  initial.materials!.find((m) => m.id === "fiber")!.spoolLengthM = 3500;
  const site = withMaterialPlans(initial);
  const resin = site.materials!.find((m) => m.id === "h1")!;
  const plan = resin.inspection!;
  const amount = {
    ...plan,
    frequency: "lotOrAmount" as const,
    interval: 50,
    intervalUnit: "kg",
  };
  expect(validInspection(amount)).toBe(true);
  expect(inspectionFrequency(amount)).toBe("Je Los oder alle 50 kg");
  expect(parseProject(JSON.stringify(site))).toEqual(site);
  const invalid = () =>
    expect(() => parseProject(JSON.stringify(site))).toThrow();
  for (const patch of [
    { measurement: 0 },
    { people: 1.5 },
    { people: 31 },
    { sampling: 0 },
    { quantity: -1 },
    { method: "" },
    { frequency: "invalid" },
    { frequency: "amount" },
    { ...amount, interval: 0 },
    { ...amount, intervalUnit: " " },
  ]) {
    Object.assign(resin, { inspection: { ...plan, ...patch } });
    invalid();
  }
  delete resin.inspection;
  invalid();
  resin.inspection = plan;
  resin.spoolLengthM = -1;
  invalid();
  delete resin.spoolLengthM;
  const step = site.products[0].steps[0];
  step.sample!.sampling = 0;
  invalid();
  delete step.sample!.sampling;
  step.outputMaterialId = "missing";
  invalid();
});
