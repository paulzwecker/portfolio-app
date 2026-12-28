import { shiftName } from "./model";
import { comparisonOrders, type HorizonInput } from "./horizon";
import { distributionCatalog, type Variable } from "./distribution-catalog";
import { validDistribution, type Distribution } from "./distribution";
import { planFields, planVariable } from "./plan-distributions";
import { ruleLimits } from "./planning-rules";
import { groupTrial } from "./group-trial";
import { materialChains } from "./material-flow";
import { purchasePath } from "./purchase-workflow";
import { orderProcesses } from "./week-model";
import type { WeekStudy } from "./week-study";
import {
  hitTarget,
  metrics,
  parseTarget,
  type MetricKey,
} from "./monte-carlo-stats";
import type { GapTest, TrialPair } from "./monte-carlo-engine";

export const gapLabels = {
  film: "Mixer → film",
  tape: "Film → tape",
  slit: "Tape → slitter",
  cadence: "Order spacing",
} satisfies Record<GapTest["key"], string>;

export const capacity = {
  crewBonus: {
    label: "Extra staff per shift",
    unit: "people",
    min: 0,
    max: 30,
    values: "0, 1, 2",
  },
  vehicles: {
    label: "Transport vehicles",
    unit: "vehicles",
    min: 1,
    max: 200,
    values: "1, 2, 3",
  },
  freezerSlots: {
    label: "Freezer capacity",
    unit: "slots",
    min: 1,
    max: 1000000,
    values: "120, 150, 180",
  },
  campaign: {
    label: "Campaign size",
    unit: "batches",
    min: 1,
    max: 8,
    values: "1, 2, 4",
  },
  labStaff: {
    label: "Extra Lab staff by shift",
    unit: "shift combinations",
    min: 1,
    max: 7,
    values: "1, 2, 3",
  },
  labSlots: {
    label: "Test stations per lab",
    unit: "stations",
    min: 1,
    max: 200,
    values: "1, 2, 3",
  },
};
// Stable experiment encoding for the seven nonempty subsets of shifts.
// One extra staffed position for each chosen shift, regardless of bench count.
const shiftOrder = ["Früh", "Spät", "Nacht"] as const;
export function labCoverage(mask: number) {
  if (!Number.isInteger(mask) || mask < 1 || mask > capacity.labStaff.max)
    throw Error("Choose at least one Lab shift.");
  return shiftOrder.filter((_, i) => mask & (1 << i));
}
export function labCoverageLabel(mask: number) {
  return labCoverage(mask)
    .map((shift) => shiftName[shift])
    .join(" + ");
}
export function labShiftCount(mask: number) {
  return labCoverage(mask).length;
}

type OptionKey = keyof typeof capacity;
type Decision = GapTest | { key: OptionKey; value: number };
export type Setting = Decision & { and?: Decision[] };
export type Axis = {
  lever: Decision["key"] | "current";
  unit: "hours" | "days";
  values: string;
};
export type Goal = { metric: MetricKey; target: string; required: string };
export type Choices = Record<string, "fixed" | Distribution>;
export const isOption = (key: string): key is OptionKey =>
  Object.hasOwn(capacity, key);
export function labelFor(key: Decision["key"]) {
  return isOption(key)
    ? capacity[key].label
    : gapLabels[key] + (key === "cadence" ? "" : " gap");
}

export function axesFor(axis: Axis, extra: Axis[]) {
  if (
    !Array.isArray(extra) ||
    extra.length > 2 ||
    (axis.lever === "current" && extra.length)
  )
    throw Error("Choose up to three different decisions.");
  const axes = [axis, ...extra];
  const seen = new Set<string>();
  let combinations: Decision[][] = [[]];
  for (const a of axes) {
    if (
      !a ||
      typeof a.values !== "string" ||
      a.values.length > 70 ||
      typeof a.lever !== "string" ||
      !["days", "hours"].includes(a.unit)
    )
      throw Error("Check the decision values and units.");
    const key = a.lever;
    if (key === "current" && axes.length === 1) return [undefined];
    if (
      key === "current" ||
      (!isOption(key) && !Object.hasOwn(gapLabels, key)) ||
      seen.has(key)
    )
      throw Error("Choose different decisions.");
    seen.add(key);
    if (key === "labStaff" && !a.values.trim())
      throw Error("Choose at least one Lab shift combination.");
    const parts = a.values.split(",");
    if (parts.length > 6) throw Error("Test up to six values per decision.");
    const bounds = isOption(key)
      ? capacity[key]
      : { unit: a.unit, min: 0, max: ruleLimits[a.unit] };
    const used = new Set<number>();
    const levels = parts.map((p: string): Decision => {
      const value = Number(p);
      if (
        !/^\d+$/.test(p.trim()) ||
        !Number.isInteger(value) ||
        value < bounds.min ||
        value > bounds.max
      )
        throw Error(
          labelFor(key) +
            " · Enter whole values from " +
            bounds.min +
            " to " +
            bounds.max +
            " " +
            bounds.unit +
            ".",
        );
      if (used.has(value))
        throw Error("Use a different value for each setting.");
      used.add(value);
      return isOption(key)
        ? { key, value }
        : { key, hours: value * (a.unit === "days" ? 24 : 1) };
    });
    if (combinations.length * levels.length > 36)
      throw Error(
        "Choose at most 36 combinations. Reduce the number of values.",
      );
    combinations = combinations.flatMap((row) =>
      levels.map((v) => [...row, v]),
    );
  }
  return combinations.map(([first, ...and]): Setting =>
    and.length ? { ...first, and } : first,
  );
}

export const decisions = (s: Setting) => [s, ...(s.and ?? [])];
export function settingLabel(
  s: Setting | undefined,
  form: Axis & { extra?: Axis[] },
) {
  if (!s) return "Current plan";
  return decisions(s)
    .map((v, i) => {
      const axis = i === 0 ? form : form.extra?.[i - 1];
      if ("value" in v) {
        const n = v.value;
        switch (v.key) {
          case "crewBonus":
            return "+" + n + " staff / shift";
          case "vehicles":
            return n + (n === 1 ? " vehicle" : " vehicles");
          case "freezerSlots":
            return n + (n === 1 ? " freezer slot" : " freezer slots");
          case "campaign":
            return n + (n === 1 ? " batch" : " batches") + " / campaign";
          case "labStaff":
            return "+1 Lab · " + labCoverageLabel(n);
          case "labSlots":
            return n + (n === 1 ? " station" : " stations") + " / lab";
        }
      }
      const label =
        axis?.unit === "days" ? v.hours / 24 + " d" : v.hours + " h";
      return s.and ? labelFor(v.key) + " " + label : label;
    })
    .join(" · ");
}

// Both the uncertainty catalogue and sensitivity analysis must follow the
// same bindings as the calendar. Material receipts can run without an order.
export function* linkedProcesses(study: WeekStudy, orders = study.plan.orders) {
  const bindings: { modelId: string; groupId?: string }[] =
    orders.flatMap(orderProcesses);
  for (const policy of study.site.inventory ?? []) {
    bindings.push(policy);
    if (!policy.inventoryId) continue;
    const graph = study.site.workflows?.find(
      (m) => m.id === policy.modelId,
    )?.graph;
    if (!graph) continue;
    const chains = materialChains(graph);
    const groupId = chains.get(policy.inventoryId)?.pick?.groupId;
    const { approval } = purchasePath(graph, policy.inventoryId, chains);
    if (
      approval &&
      !bindings.some((b) => b.modelId === policy.modelId && !b.groupId)
    )
      yield { modelId: policy.modelId, graph: approval.graph };
    if (groupId) bindings.push({ modelId: policy.modelId, groupId });
  }
  const full = new Set(
    bindings.filter((b) => !b.groupId).map((b) => b.modelId),
  );
  const groups = new Set<string>();
  for (const { modelId, groupId } of bindings) {
    const key = JSON.stringify([modelId, groupId]);
    if ((groupId && full.has(modelId)) || groups.has(key)) continue;
    groups.add(key);
    const graph = study.site.workflows?.find((m) => m.id === modelId)?.graph;
    if (!graph || (groupId && !graph.groups.some((g) => g.id === groupId)))
      continue;
    yield {
      modelId,
      graph: groupId ? groupTrial(graph, groupId).graph : graph,
    };
  }
}

export function variablesFor(study: WeekStudy, orders = study.plan.orders) {
  const parts = new Map<string, Set<string>>();
  for (const { modelId, graph } of linkedProcesses(study, orders)) {
    const ids = parts.get(modelId) ?? new Set<string>();
    for (const block of graph.blocks) ids.add(block.id);
    parts.set(modelId, ids);
  }
  return [
    ...planFields.map((k) => planVariable(k, study.options)),
    ...distributionCatalog(study.site).map((v) =>
      v.modelId && v.blockId && !parts.get(v.modelId)?.has(v.blockId)
        ? {
            ...v,
            inactive:
              "Link this process or group to an order or material first.",
          }
        : v,
    ),
  ];
}

export type Row = Variable & { reference?: Variable; missing?: boolean };
export function experimentRows({ baseline, variant }: HorizonInput): Row[] {
  const model = new Map(variablesFor(baseline).map((v) => [v.id, v]));
  const rows: Row[] = variablesFor(
    variant,
    comparisonOrders({ baseline, variant }).orders,
  ).map((v) => {
    const reference = model.get(v.id);
    model.delete(v.id);
    return { ...v, reference };
  });
  for (const v of model.values())
    if (v.value)
      rows.push({ ...v, value: undefined, reference: v, missing: true });
  return rows;
}

// The model remains the sole owner of its defaults. Fixed cancels a source
// on both sides. A one-off distribution applies only to the alternative.
export function resolveDraws(rows: Row[], choices: Choices) {
  const a: Record<string, Distribution> = {},
    b: Record<string, Distribution> = {};
  if (!choices || typeof choices !== "object" || Array.isArray(choices))
    throw Error("Check uncertainty choices.");
  const left = new Set(Object.keys(choices));
  for (const v of rows) {
    const choice = choices[v.id];
    left.delete(v.id);
    if (choice === "fixed") {
      // Unlike a duration, a result has no numeric setpoint. Pin each plan
      // to its most likely branch, including when those branches differ.
      for (const [source, target] of [
        [v.reference, a],
        [v, b],
      ] as const) {
        if (source?.categories && source.value && !source.inactive)
          target[v.id] = {
            kind: "categorical",
            origin: "assumption",
            params: source.categories.map((_, i) =>
              i === source.nominal ? 100 : 0,
            ),
          };
      }
      continue;
    }
    if (
      choice !== undefined &&
      (!validDistribution(choice, v.domain) ||
        v.missing ||
        v.inactive ||
        (v.categories && v.categories.length !== choice.params.length))
    )
      throw Error("Check the override for " + v.label + " · " + v.source + ".");
    // Built-in probabilities already live on the process. Pass only an
    // override to the runtime to avoid resampling the same result twice.
    if (v.categories) {
      if (choice) b[v.id] = choice;
      continue;
    }
    if (v.reference?.value && !v.reference.inactive)
      a[v.id] = v.reference.value;
    if (!v.inactive && !v.missing && (choice || v.value))
      b[v.id] = choice || v.value!;
  }
  if (left.size)
    throw Error(
      "A selected field no longer exists. Remove missing choices or reopen the saved experiment.",
    );
  return { a, b };
}

export function validateGoals(goals: Goal[]) {
  if (!Array.isArray(goals) || goals.length > Object.keys(metrics).length)
    throw Error("Check the objectives.");
  const seen = new Set<string>();
  for (const g of goals) {
    if (
      !g ||
      typeof g.metric !== "string" ||
      !Object.hasOwn(metrics, g.metric) ||
      seen.has(g.metric)
    )
      throw Error("Select different objectives.");
    seen.add(g.metric);
    if (
      typeof g.target !== "string" ||
      g.target.length > 28 ||
      parseTarget(g.metric, g.target) === undefined
    )
      throw Error(
        "Enter a valid objective for " + metrics[g.metric].label + ".",
      );
    if (
      typeof g.required !== "string" ||
      parseTarget("otif", g.required) === undefined
    )
      throw Error("Enter the required share of trials from 0 to 100%.");
  }
}

export function goalSummary(rows: TrialPair[], goals: Goal[], side: "a" | "b") {
  let complete = 0,
    all = 0;
  const counts = goals.map(() => ({ hits: 0, count: 0 }));
  const thresholds = goals.map((g) => parseTarget(g.metric, g.target)!);
  for (const pair of rows) {
    let matched = true,
      valid = true;
    for (const [i, g] of goals.entries()) {
      const x = pair[side][g.metric];
      if (x === undefined || !Number.isFinite(x)) {
        valid = false;
        continue;
      }
      counts[i].count++;
      if (hitTarget(g.metric, x, thresholds[i])) counts[i].hits++;
      else matched = false;
    }
    if (valid) {
      complete++;
      if (matched) all++;
    }
  }
  return { counts, complete, all };
}
