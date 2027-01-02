import {
  isRoutineCleaning,
  type Asset,
  type Recipe,
  type SamplePlan,
} from "./model";
import { changeTime, type LastRun } from "./changeover-time";
import type {
  FilmCampaign,
  FilmRun,
  FilmRollPolicy,
  WeekLot,
} from "./week-model";

export type SequenceJob = {
  run: FilmRun;
  tape: Asset;
  tapeRecipe: Recipe;
  target?: number;
  allowance: number;
  sequence: FilmSequence;
};

type Candidate = {
  sequenceJob?: SequenceJob;
  bookedAt?: number;
  priority: number;
  recipe: Recipe;
  machine: Asset;
  lot: WeekLot;
  resin: string;
};

const cycle = (recipe: Recipe) =>
  Math.max(1, Math.ceil(recipe.phases.reduce((v, p) => v + p.minutes, 0)));

export function nominalHandover(
  recipe: Recipe,
  policy: FilmRollPolicy,
  travel: number,
  sample?: SamplePlan,
) {
  const testing = sample
    ? Math.max(sample.transport, sample.notification) +
      sample.scheduling +
      sample.measurement +
      sample.feedback
    : 0;
  const delivery = policy.packMinutes + policy.labelMinutes + travel;
  // Sampling starts at the end of coating, in parallel with final cleaning.
  const cleaning = recipe.phases
    .filter(isRoutineCleaning)
    .reduce((t, p) => t + p.minutes, 0);
  return Math.max(
    0,
    Math.ceil((sample?.sampling ?? 0) + Math.max(delivery, testing) - cleaning),
  );
}

// One state per production order. Select only released candidates in the
// current booking/priority tier. No look-ahead at future QC or outage outcomes.
export class FilmSequence {
  private balance = 0;
  private draining = false;
  constructor(readonly policy: FilmCampaign) {}

  select<T extends Candidate>(
    first: T,
    queue: T[],
    now: number,
    free: (job: SequenceJob, target: number) => number,
    prior: LastRun | undefined,
    paper: Map<string, number>,
  ) {
    const same = queue.filter(
      (t) =>
        t.sequenceJob?.sequence === this &&
        t.priority === first.priority &&
        t.bookedAt === first.bookedAt,
    );
    const upper = same.find((t) => t.sequenceJob!.run.stage === "upper");
    const lower = same.find((t) => t.sequenceJob!.run.stage === "lower");
    const next = first.sequenceJob!;
    const earliest = same.reduce(
      (at, t) => Math.min(at, t.sequenceJob!.target ?? now),
      Infinity,
    );
    const at = free(next, Math.max(now, earliest));
    const leadMinutes = Number.isFinite(at) ? Math.max(0, at - now) : 0;
    const { mode, setSize, minLeadMinutes } = this.policy;
    let size = mode === "alternate" ? 1 : setSize;
    if (mode === "adaptive") {
      size = 1;
      // Try one more upper at a time, then price the first matching lower.
      // Use known paper stock and nominal matrix cells without consuming
      // any random draw. Dispatch re-evaluates this bound after each roll.
      if (upper && lower && !this.draining) {
        let at = now;
        let count = Math.max(0, this.balance);
        for (const candidate of same) {
          if (candidate.sequenceJob!.run.stage !== "upper") continue;
          if (count >= setSize) break;
          const change = changeTime(candidate, prior, at, paper);
          at += change.setup + cycle(candidate.recipe);
          prior = { ...change.next, ended: at };
          const bottom = changeTime(lower, prior, at, paper);
          const ready =
            at +
            bottom.setup +
            cycle(lower.recipe) +
            lower.sequenceJob!.allowance;
          if (ready + minLeadMinutes > now + leadMinutes) break;
          size = ++count;
        }
      }
    }
    const closing = this.balance > 0 && (this.draining || this.balance >= size);
    const chosen = (closing ? (lower ?? upper) : (upper ?? lower)) ?? first;
    const reason =
      !upper || !lower
        ? "Only one side ready"
        : mode === "alternate"
          ? "Alternate film sides"
          : mode === "adaptive" && size < setSize
            ? "Protect tape supply"
            : closing
              ? "Complete the set"
              : "Group the same paper";
    return {
      chosen,
      decision: { mode, leadMinutes, size, paperChanges: 0, reason },
    };
  }

  // Commit only at real start. Kanban and staffing can delay a selection.
  started(side: FilmRun["stage"]) {
    this.balance += side === "upper" ? 1 : -1;
    this.draining = side === "lower" && this.balance > 0;
  }
}
