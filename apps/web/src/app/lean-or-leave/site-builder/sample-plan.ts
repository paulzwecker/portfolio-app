import { validLabWork } from "./lab-protocol";
import type { WeekStudy } from "./week-study";
import { setDistribution } from "./distribution-keys";
import {
  initialResinSystem,
  matrixSystems,
  mixerOutputs,
} from "./materials-resin";
import type {
  Inspection,
  LabWork,
  SamplePlan,
  SampleWorkflow,
  Site,
  Step,
} from "./model";

export function exampleSample(labId?: string): SamplePlan {
  return {
    labId,
    people: 2,
    sampling: 5,
    transport: 15,
    notification: 20,
    recipients: "Y and Z",
    channel: "analog",
    feedbackChannel: "analog",
    scheduling: 10,
    measurement: 30,
    feedback: 5,
  };
}

export function sampleMinutes(plan: SamplePlan) {
  if (!plan.labId) return undefined;
  return (
    plan.sampling +
    Math.max(plan.transport, plan.notification) +
    plan.scheduling +
    (plan.labWork?.preparation ?? 0) +
    plan.measurement +
    (plan.labWork?.review ?? 0) +
    plan.feedback
  );
}

export const sampleLimits = {
  people: [1, 30],
  sampling: [1, 1_000_000],
  transport: [0, 1_000_000],
  notification: [0, 1_000_000],
  scheduling: [0, 1_000_000],
  measurement: [1, 1_000_000],
  feedback: [0, 1_000_000],
} as const;

export function validSamplePlan(
  value: unknown,
  site: Site,
): value is SamplePlan {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const plan = value as SamplePlan;
  return (
    (plan.labWork === undefined || validLabWork(plan.labWork)) &&
    (plan.labId === undefined ||
      site.assets.some((a) => a.kind === "lab" && a.id === plan.labId)) &&
    (plan.feedbackChannel === undefined ||
      plan.feedbackChannel === "analog" ||
      plan.feedbackChannel === "digital") &&
    (plan.channel === "analog" || plan.channel === "digital") &&
    typeof plan.recipients === "string" &&
    plan.recipients.trim().length > 0 &&
    Object.entries(sampleLimits).every(([key, [min, max]]) => {
      const n = plan[key as keyof typeof sampleLimits];
      return Number.isInteger(n) && n >= min && n <= max;
    })
  );
}

export const inspectionKeys = ["people", "sampling", "measurement"] as const;

export const frequencies = {
  lot: "Per lot",
  order: "Per order",
  roll: "Per roll",
  amount: "By quantity",
  lotOrAmount: "Per lot or quantity",
} as const;

export function byAmount(frequency: Inspection["frequency"]) {
  return frequency === "amount" || frequency === "lotOrAmount";
}

export function inspectionFrequency(plan: Inspection) {
  if (!byAmount(plan.frequency)) return frequencies[plan.frequency];
  const prefix = plan.frequency === "amount" ? "Every" : "Per lot or every";
  return (
    prefix +
    " " +
    plan.interval?.toLocaleString("en-GB") +
    " " +
    plan.intervalUnit
  );
}

export function validInspection(plan: Inspection) {
  const size = (n: unknown) => typeof n === "number" && n > 0 && n <= 1_000_000;
  const text = (s: unknown) => typeof s === "string" && s.trim().length > 0;
  return (
    !!plan &&
    !Array.isArray(plan) &&
    text(plan.method) &&
    text(plan.unit) &&
    size(plan.quantity) &&
    (plan.trigger === undefined ||
      plan.trigger === "production" ||
      (plan.trigger === "receipt" &&
        (plan.frequency === "lot" || plan.frequency === "order"))) &&
    typeof plan.frequency === "string" &&
    Object.hasOwn(frequencies, plan.frequency) &&
    (byAmount(plan.frequency)
      ? size(plan.interval) && text(plan.intervalUnit)
      : plan.interval === undefined && plan.intervalUnit === undefined) &&
    inspectionKeys.every((key) => {
      const [min, max] = sampleLimits[key];
      return (
        Number.isInteger(plan[key]) && plan[key] >= min && plan[key] <= max
      );
    })
  );
}

export function exampleInspection(step?: Step): Inspection {
  const web = step && step.kind !== "mixer";
  return {
    method: !step
      ? "Incoming inspection"
      : web
        ? "Roll inspection"
        : "Resin inspection",
    quantity: 1,
    unit: "Sample",
    frequency: "lot",
    people: step?.sample?.people ?? 1,
    sampling: step?.sample?.sampling ?? 5,
    measurement: step?.sample?.measurement ?? 30,
  };
}

export function sampleMaterial(site: Site, step: Step) {
  return site.recipeVersion === 6 && step.outputMaterialId
    ? site.materials?.find((m) => m.id === step.outputMaterialId)
    : undefined;
}

// Engine and editor always resolve the same values. A process retains ownership
// of where the sample goes, who is notified and what happens after the result.
export function resolvedSample(site: Site, step: Step): SamplePlan | undefined {
  const sample = step.sample;
  if (!sample) return;
  const plan = sampleMaterial(site, step)?.inspection;
  const people = sample.people ?? plan?.people;
  const sampling = sample.sampling ?? plan?.sampling;
  const measurement = sample.measurement ?? plan?.measurement;
  if (
    people === undefined ||
    sampling === undefined ||
    measurement === undefined
  )
    return;
  const resolved = { ...sample, people, sampling, measurement };
  if (plan?.uncertainty)
    for (const key of ["sampling", "measurement"] as const) {
      if (sample[key] === undefined && plan.uncertainty[key])
        resolved.uncertainty = setDistribution(
          resolved.uncertainty,
          key,
          plan.uncertainty[key],
        );
    }
  return resolved;
}

// Keep the stored workflow editable and valid even while a material is tested
// only at receipt. Execution and generated flows use this active view.
export function activeProductionSample(site: Site, step: Step) {
  if (sampleMaterial(site, step)?.inspection?.trigger === "receipt") return;
  return resolvedSample(site, step);
}

export function staffedSample(site: Site, step: Step) {
  return !!activeProductionSample(site, step)?.labWork;
}

// An experiment can opt into a protocol for existing bench-only tests.
// Keep material-owned values inherited and never replace explicit protocols.
export function withLabWork(study: WeekStudy, work: LabWork): WeekStudy {
  if (!validLabWork(work)) throw Error("Invalid Lab work settings.");
  const { site } = study;
  return {
    ...study,
    site: {
      ...site,
      products: site.products.map((product) => ({
        ...product,
        steps: product.steps.map((step) =>
          step.sample &&
          !step.sample.labWork &&
          activeProductionSample(site, step)
            ? { ...step, sample: { ...step.sample, labWork: { ...work } } }
            : step,
        ),
      })),
    },
  };
}

export function validStoredSample(site: Site, step: Step): boolean {
  const sample = step.sample;
  if (sample === undefined) return true;
  return (
    !!sample &&
    typeof sample === "object" &&
    !Array.isArray(sample) &&
    inspectionKeys.every((key) => sample[key] !== null) &&
    validSamplePlan(resolvedSample(site, step), site)
  );
}

export function applyMaterialDefaults(sample: SampleWorkflow): SampleWorkflow {
  const next = { ...sample };
  for (const key of inspectionKeys) {
    delete next[key];
    if (next.uncertainty?.[key])
      next.uncertainty = setDistribution(next.uncertainty, key);
  }
  return next;
}

// Attach a first material plan without losing previously recorded exceptions.
export function inheritMatching(
  sample: SampleWorkflow,
  inspection: Inspection,
) {
  const next = { ...sample };
  for (const key of inspectionKeys)
    if (next[key] === inspection[key] && !sample.uncertainty?.[key])
      delete next[key];
  return next;
}

export function withStepOutput(
  site: Site,
  step: Step,
  outputMaterialId?: string,
): Step {
  const next = { ...step, outputMaterialId };
  if (!step.sample || outputMaterialId === step.outputMaterialId) return next;
  const before = sampleMaterial(site, step)?.inspection;
  const after = sampleMaterial(site, next)?.inspection;
  if (before && !after) next.sample = resolvedSample(site, step);
  if (!before && after) next.sample = inheritMatching(step.sample, after);
  return next;
}

// Run only at the explicit V6 copy boundary. Derive defaults from the first
// recorded operation for each output, never alter user-edited material plans.
export function withMaterialPlans(site: Site): Site {
  const defaults = new Map<string, Inspection>();
  const incoming = new Set<string>();
  for (const product of site.products) {
    for (const step of product.steps) {
      if (step.kind === "mixer") {
        for (const input of step.inputs)
          if (input.materialId) incoming.add(input.materialId);
      }
      if (
        step.outputMaterialId &&
        step.sample &&
        !defaults.has(step.outputMaterialId)
      )
        defaults.set(step.outputMaterialId, exampleInspection(step));
    }
  }
  for (const asset of site.assets)
    if (asset.kind === "mixer")
      for (const recipe of asset.recipes ?? [])
        for (const input of recipe.inputs)
          if (input.materialId) incoming.add(input.materialId);
  for (const id of incoming)
    if (!defaults.has(id)) defaults.set(id, exampleInspection());
  const outputs = mixerOutputs(site);
  const systems = matrixSystems(site);
  const materials = site.materials?.map((original) => {
    const material =
      outputs.has(original.id) && !original.resinSystem
        ? { ...original, resinSystem: initialResinSystem(original, systems) }
        : original;
    const inspection = defaults.get(material.id);
    if (!inspection || material.inspection) {
      defaults.delete(material.id);
      return material;
    }
    return { ...material, inspection };
  });
  return {
    ...site,
    materials,
    products: site.products.map((product) => ({
      ...product,
      steps: product.steps.map((step) => {
        const plan =
          step.outputMaterialId && defaults.get(step.outputMaterialId);
        return plan && step.sample
          ? { ...step, sample: inheritMatching(step.sample, plan) }
          : step;
      }),
    })),
  };
}
