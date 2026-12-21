import type { SamplePlan, Site } from "./model";

export function exampleSample(labId?: string): SamplePlan {
  return {
    labId,
    people: 2,
    sampling: 5,
    transport: 15,
    notification: 20,
    recipients: "Y und Z",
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
    plan.measurement +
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
