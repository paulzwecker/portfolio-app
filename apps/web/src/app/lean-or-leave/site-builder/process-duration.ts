import type { ProcessBlock } from "./process-v7";

// Timed activities have one nominal value. Instant records, state machines,
// staffing matrices and the legacy uniform range use different clocks.
export function canDistributeDuration(
  block: ProcessBlock,
): block is ProcessBlock & { minutes: number } {
  return (
    block.kind === "activity" &&
    (block.minutes ?? 0) > 0 &&
    !block.times?.length &&
    !block.states?.length &&
    block.maxMinutes === undefined
  );
}

export function clearStaleDuration(block: ProcessBlock): ProcessBlock {
  if (!block.durationDistribution || canDistributeDuration(block)) return block;
  const next = { ...block };
  delete next.durationDistribution;
  return next;
}
