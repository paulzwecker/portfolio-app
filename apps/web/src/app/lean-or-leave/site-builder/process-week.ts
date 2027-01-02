import { isRoutineCleaning, type Site, type Step } from "./model";
import { isFillingPhase } from "./resin-filling";
import type { ProcessBlock } from "./process-v7";
import type { WeekPlan, TrialTimings } from "./week-model";
import { productionModel, type Workflow } from "./werk-process";
import { weekRoutes } from "./week-routes";
import { activeProductionSample, validSamplePlan } from "./sample-plan";

// Only fixed durations or linear state sequences are meaningful in an
// isolated time experiment. Conditional execution stays in the detailed run.
function duration(block: ProcessBlock, mixOnly = false) {
  if (block.times?.length) return;
  const states = block.states;
  if (!states?.length) return mixOnly ? undefined : block.minutes;
  if (
    states.some(
      (s, i) => s.signal || s.condition || s.next !== states[i + 1]?.id,
    )
  )
    return;
  // An older canvas may still show the fixed fill and clean. Applying
  // its entire block would repeat both after the mixing experiment.
  const phases = mixOnly
    ? states.filter((s) => !isRoutineCleaning(s) && !isFillingPhase(s))
    : states;
  return phases.reduce((sum, s) => sum + s.minutes, 0);
}

export function trialTimings(site: Site, model: Workflow, plan: WeekPlan) {
  const route = weekRoutes(site).routes.find((r) => r.id === model.routeId);
  if (!route) return;
  const orders = plan.orders.filter((o) => o.routeId === route.id);
  if (!orders.length) return;
  const trial: TrialTimings = {
    routeId: route.id,
    work: {},
    transfer: {},
    samples: new Map(),
  };
  const changes: { id: string; name: string; before: number; after: number }[] =
    [];
  const base = productionModel(site, route);
  const blocks = new Map(model.graph.blocks.map((b) => [b.id, b]));
  const skipped: string[] = [];
  function read(id: string, minimum = 0) {
    const original = base.blocks.find((b) => b.id === id);
    if (!original) return;
    const b = blocks.get(id);
    const mixOnly = id === "mix" && !!route?.upper.mixRecipe.filling;
    const before = duration(original, mixOnly);
    const after = b && duration(b, mixOnly);
    if (
      !b ||
      b.kind !== original.kind ||
      b.assetId !== original.assetId ||
      b.holdUntil ||
      b.cargo ||
      b.cargoAction ||
      b.repeatCount ||
      b.carriersPerTrip ||
      b.alternatives?.length ||
      b.from !== original.from ||
      b.to !== original.to ||
      b.skillId !== original.skillId ||
      b.materialId !== original.materialId ||
      after === undefined ||
      before === undefined ||
      after < minimum ||
      after > 1_000_000
    ) {
      skipped.push(original.name);
      return;
    }
    if (before === after) return;
    changes.push({ id, name: b.name, before, after });
    return after;
  }
  for (const key of ["mix", "upper", "lower", "tape", "slit"] as const) {
    const time = read(key, 1);
    if (time !== undefined) trial.work[key] = time;
  }
  for (const [stage, key] of [
    ["upper", "topRoll"],
    ["lower", "bottomRoll"],
    ["tape", "master"],
  ] as const) {
    const time = read(key);
    if (time !== undefined) trial.transfer[stage] = time;
  }
  function sample(prefix: string, step: Step) {
    const source = activeProductionSample(site, step);
    if (!source) return;
    const next = { ...source };
    for (const [suffix, field] of [
      ["Sample", "sampling"],
      ["Move", "transport"],
      ["Notice", "notification"],
      ["Schedule", "scheduling"],
      ["Test", "measurement"],
      ["Report", "feedback"],
    ] as const) {
      const time = read(
        prefix + suffix,
        field === "sampling" || field === "measurement" ? 1 : 0,
      );
      if (time !== undefined) next[field] = time;
    }
    if (source.labWork)
      next.labWork = {
        ...source.labWork,
        preparation: read(prefix + "Prepare", 1) ?? source.labWork.preparation,
        review: read(prefix + "Review", 1) ?? source.labWork.review,
      };
    if (validSamplePlan(next, site)) trial.samples.set(step.id, next);
  }
  sample("resinQc", route.upper.mixStep);
  sample("top", route.upper.filmStep);
  sample("bottom", route.lower.filmStep);
  sample("masterQc", route.tapeStep);
  sample("slitQc", route.slitStep);
  const customLengths = orders.some(
    (o) =>
      o.filmM !== undefined ||
      o.tapeM !== undefined ||
      o.filmRolls !== undefined,
  );
  const blocked =
    customLengths && Object.keys(trial.work).some((k) => k !== "mix");
  return { trial, changes, skipped, blocked, orders: orders.length };
}
