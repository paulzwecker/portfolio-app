import type { Binding, ProcessBlock } from "./process-v7";

export const maxCycles = 64;

// The duration and each new resource claim refer to a single cycle.
// Tests, manifests and workflows with a private clock must execute once.
function timedWork(b: ProcessBlock) {
  return (
    b.kind === "activity" &&
    (b.minutes ?? 0) > 0 &&
    !b.holdUntil &&
    !b.states?.length &&
    !b.times?.length &&
    !b.flowRole &&
    !b.cargo &&
    !b.read &&
    !b.measurement &&
    !b.outcomes &&
    !b.compare &&
    !b.condition
  );
}
export function canRepeat(b: ProcessBlock) {
  return timedWork(b) && !b.cargoAction;
}
export function canBatch(b: ProcessBlock) {
  return (
    timedWork(b) &&
    (b.cargoAction === "store" ||
      b.cargoAction === "issue" ||
      b.cargoAction === "remove" ||
      b.cargoAction === "supply")
  );
}

export function repetitionIssue(b: ProcessBlock) {
  if (
    b.repeatCount !== undefined &&
    (!canRepeat(b) ||
      !Number.isInteger(b.repeatCount) ||
      b.repeatCount < 2 ||
      b.repeatCount > maxCycles)
  )
    return "Use 2 to 64 cycles on a timed activity that releases its resource after each cycle.";
  if (
    b.carriersPerTrip !== undefined &&
    (!canBatch(b) ||
      !Number.isInteger(b.carriersPerTrip) ||
      b.carriersPerTrip < 1 ||
      b.carriersPerTrip > maxCycles)
  )
    return "Use 1 to 64 carriers per trip on putaway, supply, issue or removal. Release resources after each trip.";
}

// A blank setting inherits. An explicit one-off overrides a repeating default
// without writing the override sentinel into an executable activity.
export function localRepetition(b: ProcessBlock, settings?: Binding) {
  const count = settings?.repeatCount ?? b.repeatCount;
  const limit = settings?.carriersPerTrip ?? b.carriersPerTrip;
  return {
    repeatCount: count === 1 ? undefined : count,
    carriersPerTrip: limit === 0 ? undefined : limit,
  };
}
