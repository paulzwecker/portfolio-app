import {
  MAX_PROCESS_SEED,
  type ProcessBinding,
  type WeekPlan,
} from "./week-model";

// Reserve a different part of the seed range per release week. Within a
// week the editor already allocates consecutive seeds to batches and rolls.
// The same physical order gets the same draws across planning variants,
// regardless of queue order or changes in processing time.
const weekStride = Math.floor(MAX_PROCESS_SEED / 52);

export function repeatedPlan(plan: WeekPlan, weekIndex: number): WeekPlan {
  if (!weekIndex || !plan.orders.some((o) => o.process)) return plan;
  function repeat(binding: ProcessBinding) {
    // A named delivery is one physical receipt, even across weeks.
    if (binding.deliveryId) return binding;
    const seed = binding.seed ?? 1;
    if (!Number.isInteger(seed) || seed < 1 || seed > MAX_PROCESS_SEED)
      return binding; // Leave validation to the process compiler.
    return {
      ...binding,
      seed: 1 + ((seed - 1 + weekIndex * weekStride) % MAX_PROCESS_SEED),
    };
  }
  return {
    ...plan,
    orders: plan.orders.map((order) =>
      order.process
        ? {
            ...order,
            process: repeat(order.process),
            ...(order.additionalProcesses && {
              additionalProcesses: order.additionalProcesses.map(repeat),
            }),
          }
        : order,
    ),
  };
}
