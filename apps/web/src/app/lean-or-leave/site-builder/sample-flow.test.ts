import { expect, it } from "vitest";
import { exampleSite } from "./example";
import { withoutAsset } from "./model";
import { exampleSample, sampleMinutes, validSamplePlan } from "./sample-plan";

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
  const pending = updated.products[0].steps[0].sample!;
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
