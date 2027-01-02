import {
  isProductionPhase,
  isRoutineCleaning,
  type PhaseAttendance,
  type Recipe,
} from "./model";
import type { FilmRun, WeekLot } from "./week-model";

export type Coating = {
  fixedRate?: boolean;
  run: FilmRun;
  containerKg: number;
  changeMinutes: number;
  horizon: number;
  finish: (at: number) => void;
};
type Phase = {
  left: number;
  phase?: string;
  people?: number;
  attendance?: PhaseAttendance;
};
export type FilmStep =
  | { kind: "continuous"; parts: Step[] }
  | { kind: "setup" | "clean" }
  | { kind: "change" }
  | {
      kind: "coat";
      base: number;
      fromKg: number;
      toKg: number;
      duration: number;
      final: boolean;
    };
type Step = Phase & { film: FilmStep };

const eps = 1e-8;
const indexAt = (kg: number, size: number) => Math.floor((kg + eps) / size);
const lastAt = (kg: number, size: number) => Math.ceil((kg - eps) / size);

const setup = (name: string) =>
  /^(?:setup|set up|rüsten|vorbereitung)$/i.test(name.trim());

// Production is explicit for speed-controlled recipes. Older recipes
// can use a free-form operation, excluding setup and cleaning.
export function coatingIndex(phases: Recipe["phases"]) {
  const standard = phases.findIndex(isProductionPhase);
  return standard >= 0
    ? standard
    : phases.findIndex((p) => !isRoutineCleaning(p) && !setup(p.name));
}

// The same phase timings that reserve the line drive the draw, including
// sampled speeds and shift staffing. Forecasting only reads this program.
export function filmProgram(
  phases: Phase[],
  base: number,
  { run, containerKg, changeMinutes, horizon }: Coating,
): Step[] {
  const production = phases.some((p) =>
    isProductionPhase({ name: p.phase ?? "" }),
  );
  const kinds = phases.map(({ phase: name = "" }) => {
    if (isRoutineCleaning({ name })) return "clean";
    if (production ? isProductionPhase({ name }) : !setup(name)) return "coat";
    return "setup";
  });
  const total = phases.reduce(
    (v, p, i) => v + (kinds[i] === "coat" ? p.left : 0),
    0,
  );
  const parts: Step[] = [];
  const rate = run.demandKg / total;
  const last = lastAt(base + run.demandKg, containerKg);
  let next = Math.max(1, lastAt(base, containerKg));
  const dense = last - indexAt(base, containerKg) > total;
  let offset = 0,
    fromKg = 0;
  let previous = -1,
    changeTime = 0;
  for (const [i, p] of phases.entries()) {
    const kind = kinds[i];
    if (kind !== "coat") {
      parts.push({ ...p, film: { kind } });
      continue;
    }
    const end = offset + p.left;
    function coat(to: number, toKg: number) {
      if (to <= offset) return;
      const duration = to - offset;
      parts.push({
        ...p,
        left: duration,
        film: {
          kind: "coat",
          base,
          fromKg,
          toKg,
          duration,
          final: to === total,
        },
      });
      offset = to;
      fromKg = toKg;
    }
    // Round cumulative times, never the kilograms in an exchange. Leave
    // at least one minute on either side of a mid-run container change.
    // If a minute needs several containers, prepare that group together.
    while (changeMinutes && next < last) {
      const boundary = next * containerKg - base;
      const at = dense
        ? Math.max(offset, Math.floor(boundary / rate + 1e-9))
        : Math.min(
            total - (last - next),
            Math.max(
              previous + 1,
              boundary > eps ? 1 : 0,
              Math.round(boundary / rate),
            ),
          );
      const toKg = dense ? at * rate : boundary;
      if (at >= end) {
        // A staffed phase can end at, or before, this exchange. Keep the
        // change on the next productive phase, after any intermediate hold.
        coat(
          end,
          at === end
            ? toKg
            : fromKg + ((toKg - fromKg) * (end - offset)) / (at - offset),
        );
        break;
      }
      coat(at, toKg);
      const after = dense
        ? Math.min(
            last,
            Math.max(next + 1, lastAt(base + (at + 1) * rate, containerKg)),
          )
        : next + 1;
      const count = after - next;
      parts.push({
        phase: "Container change",
        attendance: "manual",
        left: count * changeMinutes,
        film: { kind: "change" },
      });
      changeTime += count * changeMinutes;
      if (changeTime + offset > horizon) return parts;
      next = after;
      previous = at;
    }
    if (offset < end)
      coat(
        end,
        end === total
          ? run.demandKg
          : fromKg +
              ((run.demandKg - fromKg) * (end - offset)) / (total - offset),
      );
  }
  return parts;
}

// Each leg uses the actual net mass, including a partial final container.
// Keep continuous draws together when an unrelated event splits the clock.
function draw(
  lot: WeekLot,
  run: FilmRun,
  size: number,
  amount: number,
  from: number,
  to: number,
) {
  let remaining = amount;
  const span = Math.min(1, to - from);
  const at = (kg: number) => from + Math.round(((to - from) * kg) / amount);
  for (const unit of lot.units) {
    if (remaining <= eps) break;
    const available = unit.kg - unit.usedKg;
    if (available <= eps) continue;
    let take = Math.min(remaining, available);
    while (take > eps) {
      const first = indexAt(unit.usedKg, size) + 1;
      const start = Math.max(from, Math.min(to - span, at(amount - remaining)));
      // A dense pack may cross many boundaries in one simulated minute.
      // Keep that range compact, including for large imported pack sizes.
      const through = Math.max(
        first,
        Math.floor((unit.usedKg + amount / (to - from) + eps) / size),
      );
      const kg = Math.min(take, through * size - unit.usedKg);
      const end =
        remaining - kg <= eps
          ? to
          : Math.min(to, Math.max(start + span, at(amount - remaining + kg)));
      const last = lastAt(unit.usedKg + kg, size);
      unit.usedKg += kg;
      take -= kg;
      remaining -= kg;
      const leftKg = Math.max(0, Math.min(unit.kg, last * size) - unit.usedKg);
      const prev = run.draws.at(-1);
      if (
        prev &&
        prev.unitId === unit.id &&
        prev.last === first &&
        first === last &&
        prev.end === start
      ) {
        prev.end = end;
        prev.kg += kg;
        prev.leftKg = leftKg;
      } else
        run.draws.push({
          unitId: unit.id,
          first,
          last,
          start,
          end,
          kg,
          leftKg,
        });
      if (unit.kg - unit.usedKg <= eps) {
        unit.usedKg = unit.kg;
        unit.consumed = end;
      }
    }
  }
  return remaining;
}

export function advanceFilm(
  lot: WeekLot,
  job: Coating,
  step: FilmStep,
  left: number,
  from: number,
  to: number,
) {
  const { run, containerKg } = job;
  const elapsed = to - from;
  if (elapsed <= 0) return;
  switch (step.kind) {
    case "continuous": {
      // Legacy runs have a single crew and no scheduled handover. Record the
      // physical phase boundaries inside the interval without waking queues.
      let cursor = from;
      while (cursor < to && step.parts.length) {
        const part = step.parts[0];
        const end = Math.min(to, cursor + part.left);
        advanceFilm(lot, job, part.film, part.left, cursor, end);
        part.left -= end - cursor;
        if (part.left <= eps) step.parts.shift();
        cursor = end;
      }
      return;
    }
    case "setup":
      run.setupMinutes += elapsed;
      return;
    case "clean":
      run.cleanMinutes += elapsed;
      return;
    case "change":
      run.changeMinutes += elapsed;
      run.changes = Math.floor((run.changeMinutes + eps) / job.changeMinutes);
      return;
    case "coat": {
      run.coatingAt ??= from;
      run.coatingMinutes += elapsed;
      const target =
        elapsed === left
          ? step.toKg
          : step.fromKg +
            (step.toKg - step.fromKg) * (1 - (left - elapsed) / step.duration);
      const before = lot.usedKg;
      const remaining = draw(
        lot,
        run,
        containerKg,
        target - run.usedKg,
        from,
        to,
      );
      run.usedKg = Math.abs(remaining) <= eps ? target : target - remaining;
      lot.usedKg = step.base + run.usedKg;
      const web = run.webDraw;
      if (web) {
        const gross =
          web.startupTargetM + web.netTargetM + web.changeoverTargetM;
        const metres = gross * (run.usedKg / run.demandKg);
        web.startupM = Math.min(web.startupTargetM, metres);
        web.goodM = Math.min(
          web.netTargetM,
          Math.max(0, metres - web.startupTargetM),
        );
        web.changeoverM =
          step.final && left === elapsed && !remaining
            ? web.changeoverTargetM
            : Math.min(
                web.changeoverTargetM,
                Math.max(0, metres - web.startupTargetM - web.netTargetM),
              );
      }
      if (!job.changeMinutes)
        run.changes += Math.max(
          0,
          lastAt(lot.usedKg, containerKg) -
            Math.max(1, lastAt(before, containerKg)),
        );
      if (step.final && left === elapsed) {
        run.coatedAt = to;
        job.finish(to);
      }
    }
  }
}
