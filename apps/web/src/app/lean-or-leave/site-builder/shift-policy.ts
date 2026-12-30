import {
  isProductionPhase,
  isRoutineCleaning,
  type Site,
  type Step,
  type Asset,
  type PhaseAttendance,
} from "./model";

export function phaseStaffing(
  phase: Step["phases"][number],
  machine: Asset,
  policy?: ShiftPolicy,
) {
  const automatic =
    policy?.autonomousMixing &&
    machine.kind === "mixer" &&
    isProductionPhase(phase);
  const attendance: PhaseAttendance =
    phase.attendance ??
    (phase.people !== undefined
      ? phase.people === 0
        ? "automatic"
        : "manual"
      : automatic
        ? "automatic"
        : isRoutineCleaning(phase) && policy && !policy.interruptSetup
          ? "continuous"
          : "manual");
  return {
    attendance,
    people: attendance === "automatic" ? 0 : (phase.people ?? machine.crew),
  };
}
import type { WeekOptions } from "./week-model";

export const breakModes = ["fixed", "staggered", "random", "adaptive"] as const;
export type BreakMode = (typeof breakModes)[number];
export const breakLabels: Record<BreakMode, string> = {
  fixed: "Fixed",
  staggered: "Staggered",
  random: "Random",
  adaptive: "Adaptive",
};
export const breakHints: Record<BreakMode, string> = {
  fixed: "Everyone starts at the earliest time in each window.",
  staggered: "Start times spread across each window in roster order.",
  random: "The seed sets a repeatable start time per person and shift.",
  adaptive:
    "Use the first free interval. At the latest start, the break takes priority.",
};

// Both limits are inclusive start times, in minutes from the shift boundary.
export type BreakWindow = {
  earliest: number;
  latest: number;
  duration: number;
};
export type ShiftPolicy = {
  enabled: boolean;
  mode: BreakMode;
  regular: BreakWindow;
  flexible: BreakWindow;
  walkMinutes: number;
  handoverMinutes: number;
  relief: boolean;
  interruptSetup: boolean;
  autonomousMixing: boolean;
  seed: number;
};

export function defaultShiftPolicy(): ShiftPolicy {
  return {
    enabled: false,
    mode: "staggered",
    regular: { earliest: 180, latest: 270, duration: 30 },
    flexible: { earliest: 315, latest: 420, duration: 15 },
    walkMinutes: 3,
    handoverMinutes: 5,
    relief: true,
    interruptSetup: true,
    autonomousMixing: true,
    seed: 1,
  };
}

export function validBreakMode(value: unknown): value is BreakMode {
  return breakModes.some((mode) => mode === value);
}
export const shiftMinutes = 480;
export const maxBreakSeed = 2_147_483_647;
function integer(value: unknown, min = 0, max = shiftMinutes): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}
function record(v: unknown, count: number): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).length === count
  );
}
function validWindow(v: unknown): v is BreakWindow {
  return (
    record(v, 3) &&
    integer(v.earliest) &&
    integer(v.latest, v.earliest) &&
    integer(v.duration, 1, shiftMinutes - v.latest)
  );
}
export function validShiftPolicy(v: unknown): v is ShiftPolicy {
  return (
    record(v, 10) &&
    typeof v.enabled === "boolean" &&
    validBreakMode(v.mode) &&
    validWindow(v.regular) &&
    validWindow(v.flexible) &&
    v.regular.latest + v.regular.duration <= v.flexible.earliest &&
    integer(v.walkMinutes) &&
    integer(v.handoverMinutes) &&
    typeof v.relief === "boolean" &&
    typeof v.interruptSetup === "boolean" &&
    typeof v.autonomousMixing === "boolean" &&
    integer(v.seed, 1, maxBreakSeed)
  );
}

// Older projects have no policy. A trial only overrides the choice of strategy,
// keeping the plant's windows, seed, walking time and relief constraints intact.
export function effectiveShiftPolicy(
  site: Site,
  options: WeekOptions,
): ShiftPolicy | undefined {
  if (options.breakMode === undefined)
    return site.shiftPolicy?.enabled ? site.shiftPolicy : undefined;
  return {
    ...(site.shiftPolicy ?? defaultShiftPolicy()),
    enabled: true,
    mode: options.breakMode,
  };
}
