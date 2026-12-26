import {
  projectHorizon,
  summarizeHorizon,
  type HorizonMetrics,
  type HorizonRequest,
} from "./horizon";
import { breakModes, type BreakMode } from "./shift-policy";
import { simulatePeriod } from "./week-engine";

export type BreakRequest = HorizonRequest & { current: HorizonMetrics };
export type BreakCase = { mode: BreakMode; metrics: HorizonMetrics };
export type BreakReply =
  { running: BreakMode } | { results: BreakCase[] } | { error: string };

export function coverageConflict({ shifts }: HorizonMetrics) {
  return !!shifts && (shifts.conflicts > 0 || shifts.taken < shifts.required);
}

// Freeze the same variant projection as Compare, including pinned demand,
// future releases and manual starts. Only the break placement rule changes.
// The screen already has the freshly computed result for its active strategy.
export function compareBreaks(
  { input, period, current }: BreakRequest,
  running?: (mode: BreakMode) => void,
): BreakCase[] {
  const { adjusted, invalidBookings } = projectHorizon(input, period);
  if (invalidBookings.length) throw Error(invalidBookings[0]);
  const { variant } = input;
  return breakModes.map((mode) => {
    if (mode === current.shifts?.mode) return { mode, metrics: current };
    running?.(mode);
    const options = { ...variant.options, breakMode: mode };
    const run = simulatePeriod(variant.site, adjusted, options);
    const metrics = summarizeHorizon(
      { ...variant, options },
      run,
      period.weeks,
    );
    return { mode, metrics };
  });
}
