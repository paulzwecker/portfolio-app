import type { Shift } from "./model";
import type { Role } from "./team-coverage";

// Model-local keys exclude their owner's ID, so copying an asset, product or
// material also copies its defaults. The catalog and the runtime use the same
// fully qualified, collision-free keys across the entire experiment.
export const cellField = (
  activity: string,
  from: string,
  to: string,
  people: number,
) => JSON.stringify([activity, from, to, people]);

export const cellKey = (
  assetId: string,
  activity: string,
  from: string,
  to: string,
  people: number,
) => JSON.stringify(["cell", assetId, activity, from, to, people]);

export const sampleKey = (productId: string, stepId: string, field: string) =>
  JSON.stringify(["sample", productId, stepId, field]);

export const inspectionKey = (materialId: string, field: string) =>
  JSON.stringify(["inspection", materialId, field]);

export const processKey = (modelId: string, blockId: string) =>
  JSON.stringify(["process", modelId, blockId]);

// Probabilities follow named branches. Changing the branch set invalidates
// an old override instead of applying its weights to unrelated results.
export const outcomeKey = (
  modelId: string,
  blockId: string,
  outcomes: { id: string }[],
) => JSON.stringify(["outcome", modelId, blockId, outcomes.map((o) => o.id)]);

export const staffKey = (shift: Shift, role?: Role) =>
  JSON.stringify(role ? ["staff", shift, role] : ["staff", shift]);

export const rotationKey = (id: string, role: Role) =>
  JSON.stringify(["rotation", id, role]);

// Personal overrides travel with a profile when it changes shifts. Only
// pseudonymous roster codes belong in the experiment catalogue.
export const personalKey = (role: Role, code: string) =>
  JSON.stringify(["person", role, code]);

export const cycleKey = (assetId: string, productId: string, stepId: string) =>
  JSON.stringify(["cycle", assetId, productId, stepId]);

export const speedKey = (assetId: string, productId: string, stepId: string) =>
  JSON.stringify(["speed", assetId, productId, stepId]);

export const partKey = (
  assetId: string,
  index: number,
  field: "hours" | "duration",
  partName: string,
) => JSON.stringify(["part", assetId, index, field, partName]);

export function setDistribution(
  current: import("./model").Uncertainty | undefined,
  field: string,
  value?: import("./distribution").Distribution,
) {
  const next = { ...current };
  if (value) next[field] = value;
  else delete next[field];
  return Object.keys(next).length ? next : undefined;
}
