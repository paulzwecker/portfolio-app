import type { Site } from "./model";
import { compatible, type Scenario } from "./project-model";
import { WEEK, type WeekPlan } from "./week-model";

export type Period = {
  weeks: number;
  week: number;
  demand: "carry" | "pool" | "repeat";
};

export function initialPeriod(plan: WeekPlan, campaign = false): Period {
  const weeks = plan.orders.reduce(
    (max, o) =>
      Math.max(
        max,
        Math.ceil(o.due / WEEK),
        ...(o.bookings ?? []).map((b) => 1 + Math.floor(b.at / WEEK)),
      ),
    1,
  );
  return {
    weeks,
    week: campaign ? Math.min(2, weeks) : 1,
    demand: weeks > 1 ? "carry" : "pool",
  };
}

export type Snapshot = Scenario & { period: Period };

// Model editors need the active plan's settings, including unsaved experiments.
// A snapshot can have different plant services from the editable site.
export type ActivePlan = {
  temporary: boolean;
  hasUnsavedImport: boolean;
  snapshot?: Site;
  options: Scenario["options"];
  canOpenFleet: boolean;
  frozen?: boolean;
};
type Step = { title: string; snapshot: Snapshot };
export type PlanHistory = { past: Step[]; future: Step[] };

export function changePlan(
  history: PlanHistory,
  current: Snapshot,
  title: string,
): PlanHistory {
  return {
    past: [...history.past.slice(-49), { title, snapshot: current }],
    future: [],
  };
}

// A model refresh resets the comparison, not independent planning edits.
// Stop at the first incompatible state rather than skipping history entries.
export function rebaseHistory(history: PlanHistory, site: Site): PlanHistory {
  function validTail(steps: Step[]) {
    const invalid = steps.findLastIndex(
      (step) => !compatible(site, step.snapshot),
    );
    return steps.slice(invalid + 1);
  }
  return { past: validTail(history.past), future: validTail(history.future) };
}

export function travel(
  history: PlanHistory,
  current: Snapshot,
  direction: keyof PlanHistory,
) {
  const step = history[direction].at(-1);
  if (!step) return;
  const other = direction === "past" ? "future" : "past";
  return {
    snapshot: step.snapshot,
    history: {
      ...history,
      [direction]: history[direction].slice(0, -1),
      [other]: [...history[other], { title: step.title, snapshot: current }],
    },
  };
}
