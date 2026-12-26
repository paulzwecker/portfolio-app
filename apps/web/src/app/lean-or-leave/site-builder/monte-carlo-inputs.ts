import { maxReceiptDelayHours } from "./flow-settings";
import type { Asset, Site } from "./model";
import { percentile } from "./process-results";
import { sampleLimits } from "./sample-plan";
import {
  MAX_PROCESS_SEED,
  orderProcesses,
  type ProcessBinding,
  type WeekPlan,
} from "./week-model";
import type { WeekStudy } from "./week-study";

export type MonteCarloInputs = {
  receiptDelayHours: number;
  labPercent: number;
  changeoverPercent: number;
  processDraws: boolean;
};

// A sensitivity replay replaces one complete stream, including every
// occurrence of that source in every week of the period.
export type Resample = {
  seed: number;
  source: keyof MonteCarloInputs | "event";
  key?: string;
};

export const defaultMonteCarloInputs: MonteCarloInputs = {
  receiptDelayHours: 24,
  labPercent: 25,
  changeoverPercent: 20,
  processDraws: true,
};

const within = (n: unknown, min: number, max: number) =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

export function validMonteCarloInputs(
  value: unknown,
): value is MonteCarloInputs {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const inputs = value as MonteCarloInputs;
  return (
    within(inputs.receiptDelayHours, 0, maxReceiptDelayHours) &&
    within(inputs.labPercent, 0, 100) &&
    within(inputs.changeoverPercent, 0, 100) &&
    typeof inputs.processDraws === "boolean"
  );
}

// Zero-based index. Replaying a row needs only its seed and the saved inputs.
export function trialSeed(baseSeed: number, index: number) {
  if (
    !within(baseSeed, 1, MAX_PROCESS_SEED) ||
    !within(index, 0, MAX_PROCESS_SEED - 1)
  )
    throw Error("Check the run seed and trial number.");
  return 1 + ((baseSeed - 1 + index) % MAX_PROCESS_SEED);
}

// One draw per source for the full horizon. Named streams keep *other*
// draws fixed when a user changes or disables any one assumption.
export function sampleDraw(
  seed: number,
  inputs: MonteCarloInputs,
  change?: Resample,
) {
  if (
    !within(seed, 1, MAX_PROCESS_SEED) ||
    !validMonteCarloInputs(inputs) ||
    (change && !within(change.seed, 1, MAX_PROCESS_SEED))
  )
    throw Error("Check the Monte Carlo seed and uncertainty ranges.");
  const unit = (id: string, draw: number) => percentile(seed, id, draw) / 100;
  // Difference of two independent uniform draws is triangular about zero.
  const symmetric = (id: string, range: number) =>
    Math.round(range * (unit(id, 0) - unit(id, 1))) || 0;
  // The smaller of two uniform draws has a triangular density peaking at zero.
  const draw = {
    receiptDelayHours: Math.round(
      inputs.receiptDelayHours *
        Math.min(unit("receipt", 0), unit("receipt", 1)),
    ),
    labPercent: symmetric("lab", inputs.labPercent),
    changeoverPercent: symmetric("changeover", inputs.changeoverPercent),
  };
  if (change && change.source !== "event" && change.source !== "processDraws") {
    draw[change.source] = sampleDraw(change.seed, inputs)[change.source];
  }
  return draw;
}

function processKey(orderId: string, binding: ProcessBinding) {
  return JSON.stringify(
    binding.deliveryId
      ? ["receipt", binding.deliveryId]
      : ["order", orderId, binding.stage],
  );
}

// Use the first occurrence of each physical stream as its origin. Applying
// one offset to the entire stream preserves both the normal weekly stride
// and any conflicting seeds on consumers of the same receiving lot.
export function processSeedOffsets(baseline: WeekPlan[], variant: WeekPlan[]) {
  function origins(plans: WeekPlan[]) {
    const seeds = new Map<string, number>();
    for (const plan of plans)
      for (const order of plan.orders)
        for (const binding of orderProcesses(order)) {
          const key = processKey(order.id, binding);
          if (!seeds.has(key)) seeds.set(key, binding.seed ?? 1);
        }
    return seeds;
  }
  const reference = origins(baseline);
  const offsets = new Map<string, number>();
  for (const [key, seed] of origins(variant)) {
    const start = reference.get(key);
    if (
      start !== undefined &&
      start !== seed &&
      within(seed, 1, MAX_PROCESS_SEED) &&
      within(start, 1, MAX_PROCESS_SEED)
    )
      offsets.set(key, (start - seed + MAX_PROCESS_SEED) % MAX_PROCESS_SEED);
  }
  return offsets;
}

export function sampleProcesses(
  plan: WeekPlan,
  seed: number,
  offsets?: ReadonlyMap<string, number>,
) {
  if (!plan.orders.some((o) => o.process)) return plan;
  return {
    ...plan,
    orders: plan.orders.map((order) => {
      if (!order.process) return order;
      function draw(binding: ProcessBinding) {
        const original = binding.seed ?? 1;
        if (!within(original, 1, MAX_PROCESS_SEED)) return binding;
        const key = processKey(order.id, binding);
        const offset = Math.floor(
          (percentile(seed, key, 0) / 100) * MAX_PROCESS_SEED,
        );
        const paired = (offset + (offsets?.get(key) ?? 0)) % MAX_PROCESS_SEED;
        return { ...binding, seed: trialSeed(original, paired) };
      }
      return {
        ...order,
        process: draw(order.process),
        ...(order.additionalProcesses && {
          additionalProcesses: order.additionalProcesses.map(draw),
        }),
      };
    }),
  };
}

function machineTimes(asset: Asset, percent: number) {
  if (!asset.changeovers && !asset.changeEvents) return asset;
  // Keep the matrix's fractional minutes until the calendar rounds the
  // combined setup. Idle thresholds and crew requirements remain fixed.
  const scale = (minutes: number) =>
    minutes > Number.MAX_VALUE / 200
      ? minutes * ((100 + percent) / 100)
      : (minutes * (100 + percent)) / 100;
  return {
    ...asset,
    ...(asset.changeovers && {
      changeovers: asset.changeovers.map((row) => {
        const setup = scale(row.setup),
          cleaning = scale(row.cleaning);
        if (!Number.isFinite(setup + cleaning))
          throw Error("The sampled changeover exceeds the supported duration.");
        return { ...row, setup, cleaning };
      }),
    }),
    ...(asset.changeEvents && {
      changeEvents: {
        ...asset.changeEvents,
        times: asset.changeEvents.times.map((cell) => ({
          ...cell,
          // A single event must stay below one million minutes.
          minutes: Math.min(
            scale(cell.minutes),
            Math.max(cell.minutes, 999_999),
          ),
        })),
      },
    }),
  };
}

function measurement(minutes: number, percent: number, minimum: number) {
  return Math.min(
    sampleLimits.measurement[1],
    Math.max(minimum, Math.round((minutes * (100 + percent)) / 100)),
  );
}

function labTimes(site: Site, percent: number): Site {
  const scale = (n: number) =>
    measurement(n, percent, sampleLimits.measurement[0]);
  return {
    ...site,
    ...(site.materials && {
      materials: site.materials.map((m) =>
        m.inspection
          ? {
              ...m,
              inspection: {
                ...m.inspection,
                measurement: scale(m.inspection.measurement),
              },
            }
          : m,
      ),
    }),
    // Inherited measurements stay inherited. Only scale explicit exceptions.
    products: site.products.map((p) => ({
      ...p,
      steps: p.steps.map((step) =>
        step.sample?.measurement !== undefined
          ? {
              ...step,
              sample: {
                ...step.sample,
                measurement: scale(step.sample.measurement),
              },
            }
          : step,
      ),
    })),
  };
}

// Always project from the original study. In particular plan.seed is the
// customer demand seed, independent of stochastic production conditions.
export function sampleStudy(
  study: WeekStudy,
  seed: number,
  inputs: MonteCarloInputs,
  offsets?: ReadonlyMap<string, number>,
  change?: Resample,
): WeekStudy {
  const { receiptDelayHours, labPercent, changeoverPercent } = sampleDraw(
    seed,
    inputs,
    change,
  );
  const { site, options, plan } = study;
  const sampled = labPercent ? labTimes(site, labPercent) : site;
  return {
    ...study,
    site: changeoverPercent
      ? {
          ...sampled,
          assets: sampled.assets.map((a) => machineTimes(a, changeoverPercent)),
        }
      : sampled,
    options: {
      ...options,
      ...(labPercent && {
        labMinutes: measurement(options.labMinutes, labPercent, 0),
      }),
      ...(receiptDelayHours && {
        receiptDelayHours: Math.min(
          maxReceiptDelayHours,
          (options.receiptDelayHours ?? 0) + receiptDelayHours,
        ),
      }),
    },
    plan: inputs.processDraws
      ? sampleProcesses(
          plan,
          change?.source === "processDraws" ? change.seed : seed,
          offsets,
        )
      : plan,
  };
}
