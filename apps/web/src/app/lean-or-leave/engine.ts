import { days, setupCall, type Choice } from "./story";

export const stations = [
  "Mischer",
  "Film Line",
  "Tape Line",
  "Slitter",
] as const;
export const modes = ["Schonend", "Normal", "Sprint"] as const;
export type Tempo = 0 | 1 | 2;
export type Plan = { speed: [Tempo, Tempo]; helper: Choice };
export const initialPlan: Plan = { speed: [1, 1], helper: 0 };
export const minutes = 480,
  batch = 10,
  target = 620;
export const limits = [15, 5, 4];
const callsAt = [84, 300];
export const clock = (minute: number) =>
  String(6 + Math.floor(minute / 60)).padStart(2, "0") +
  ":" +
  String(minute % 60).padStart(2, "0");
export const euros = (n: number) => n.toLocaleString("de-DE") + " €";
export const width = (lot: number, index: number) =>
  (lot + index) % 2 === 0 ? 12 : 24;
export const size = (lot: number, index: number) =>
  ((lot + index) % 3 === 0 ? 3 : 4) * batch;
export const lotName = (lot: number, index: number) =>
  String.fromCharCode(65 + index) + String(lot + 1).padStart(2, "0");
export const lineStart = () => ({
  lot: 0,
  made: 0,
  mixed: 0,
  buffers: [0, 0, 0],
  work: [0, 0, 0, 0],
  stop: [0, 0, 0, 0],
  change: 0,
  duration: 0,
  good: 0,
  rejects: 0,
  changeMinutes: 0,
});
export type Line = ReturnType<typeof lineStart>;
type Totals = {
  good: number;
  rejects: number;
  cash: number;
  mood: number;
  changes: number;
  changeMinutes: number;
  byLine: number[];
};
export type Decision = {
  time: number;
  event: number;
  answer: Choice;
  line: number;
};
type Shift = { plan: Plan; choices: Decision[]; before: Totals };
export type State = {
  day: number;
  minute: number;
  lines: Line[];
  cash: number;
  mood: number;
  trained: boolean;
  repaired: boolean;
  waste: number;
  speedPenalty: boolean;
  shifts: Shift[];
  phase: "plan" | "running" | "report" | "final";
  pending: number[];
  method: Choice | null;
};
export function start(): State {
  return {
    day: 0,
    minute: 0,
    lines: [lineStart(), lineStart()],
    cash: 1750,
    mood: 75,
    trained: false,
    repaired: false,
    waste: 0,
    speedPenalty: false,
    shifts: [],
    phase: "plan",
    pending: [],
    method: null,
  };
}
export function totals(s: State): Totals {
  const [a, b] = s.lines;
  return {
    good: a.good + b.good,
    rejects: a.rejects + b.rejects,
    cash: s.cash,
    mood: s.mood,
    changes: a.lot + b.lot,
    changeMinutes: a.changeMinutes + b.changeMinutes,
    byLine: [a.good, b.good],
  };
}
export const success = (s: State) =>
  s.phase === "final" &&
  totals(s).good >= target &&
  s.mood >= 40 &&
  s.cash >= 0;
export const score = (s: State) =>
  10 * (totals(s).good + s.mood - totals(s).rejects) + s.cash;
export const activePlan = (s: State) => s.shifts[s.day]?.plan ?? initialPlan;
const clamp = (n: number) => Math.max(0, Math.min(n, 100));
export const paceCost = (t: Tempo) => [0, 0, 95][t];
export const paceMood = (t: Tempo) => [4, 0, -8][t];

export function begin(prev: State, plan: Plan) {
  if (prev.phase !== "plan") return prev;
  const s = structuredClone(prev);
  s.shifts.push({
    plan: structuredClone(plan),
    choices: [],
    before: totals(s),
  });
  s.phase = "running";
  s.speedPenalty = s.mood < 40;
  s.mood = clamp(s.mood + paceMood(plan.speed[0]) + paceMood(plan.speed[1]));
  s.cash -= paceCost(plan.speed[0]) + paceCost(plan.speed[1]);
  if (s.day === 4 && !s.repaired) s.lines[0].stop[3] += 90;
  return s;
}

// Work is measured in hundredths of a nominal machine minute. A roll stays
// in the upstream buffer until processing finishes. Work survives shift ends.
export function cycles(i: number, lot: number) {
  const wide = width(lot, i) === 24;
  return wide ? [3600, 500, 400, 400] : [3200, 400, 500, 400];
}
export function reason(l: Line, i: number, k: number) {
  if (l.change) return "Rüsten";
  if (l.stop[k]) return "Stopp";
  if (k === 0 && l.mixed === size(l.lot, i)) return "Fertig";
  if (k > 0 && !l.buffers[k - 1]) return "Wartet";
  if (k < 3 && l.buffers[k] + (k === 0 ? batch : 1) > limits[k]) return "Voll";
  return "Aktiv";
}

function step(s: State, l: Line, i: number) {
  if (l.change) {
    l.changeMinutes++;
    if (--l.change === 0) {
      l.lot++;
      l.mixed = 0;
      l.made = 0;
      l.duration = 0;
    }
    return;
  }
  const plan = activePlan(s);
  const tempo = plan.speed[i];
  const rate = Math.round(
    [91, 100, 121][tempo] *
      (plan.helper === i ? 1.12 : 1) *
      (s.speedPenalty ? 0.88 : 1),
  );
  const duration = cycles(i, l.lot);
  // Downstream first prevents a roll from crossing multiple stations in one minute.
  for (let k = 3; k >= 0; k--) {
    if (l.stop[k]) {
      l.stop[k]--;
      continue;
    }
    if (reason(l, i, k) !== "Aktiv") continue;
    l.work[k] += rate;
    if (l.work[k] < duration[k]) continue;
    l.work[k] -= duration[k];
    if (k === 0) {
      l.mixed += batch;
      l.buffers[0] += batch;
      continue;
    }
    l.buffers[k - 1]--;
    if (k < 3) {
      l.buffers[k]++;
      continue;
    }
    l.made++;
    const risk = Math.max(1, [2, 5, 12][tempo] - (s.trained ? 2 : 0));
    const defect = ((l.good + l.rejects + 1) * 37 + i * 47) % 100 < risk;
    if (defect || s.waste) {
      if (!defect) s.waste--;
      l.rejects++;
      s.cash -= 5;
    } else l.good++;
    if (l.made === size(l.lot, i)) {
      // The old batch must have drained fully. No fractional work or material crosses a lot boundary.
      l.work.fill(0);
      if (s.method === null) {
        if (!s.pending.includes(2)) s.pending.push(2);
      } else changeover(l, s.method);
      break;
    }
  }
}
function changeover(l: Line, method: Choice) {
  l.duration = l.change = method === 0 ? 48 : 22;
}
export function advance(prev: State, delta: number) {
  if (prev.phase !== "running" || prev.pending.length) return prev;
  const s = structuredClone(prev);
  for (let t = 0; t < delta && s.minute < minutes && !s.pending.length; t++) {
    s.minute++;
    s.lines.forEach((l, i) => step(s, l, i));
    const event = callsAt.indexOf(s.minute);
    if (event !== -1) s.pending.push(event);
  }
  if (s.minute === minutes && !s.pending.length) s.phase = "report";
  return s;
}
export function eventAt(day: number, event: number) {
  return event === 2 ? setupCall(day) : days[day].calls[event];
}
export function decide(prev: State, answer: Choice) {
  if (prev.phase !== "running" || !prev.pending.length) return prev;
  const s = structuredClone(prev);
  const event = s.pending.shift()!;
  const { impact } = eventAt(s.day, event).options[answer];
  const line =
    event === 2
      ? s.lines.findIndex((l, i) => !l.change && l.made === size(l.lot, i))
      : (impact.stop?.[0] ?? -1);
  s.shifts[s.day].choices.push({ time: s.minute, event, answer, line });
  if (event === 2) {
    s.method = answer;
    s.lines.forEach((l, i) => {
      if (!l.change && l.made === size(l.lot, i)) changeover(l, answer);
    });
  }
  if (impact.stop) {
    const [i, k, n] = impact.stop;
    s.lines[i].stop[k] += n;
  }
  s.cash += impact.cash ?? 0;
  s.mood = clamp(s.mood + (impact.mood ?? 0));
  s.waste += impact.waste ?? 0;
  s.repaired ||= !!impact.service;
  s.trained ||= !!impact.training;
  if (s.minute === minutes && !s.pending.length) s.phase = "report";
  return s;
}
export function next(prev: State): State {
  if (prev.phase !== "report") return prev;
  if (prev.day + 1 === days.length) return { ...prev, phase: "final" };
  return { ...prev, phase: "plan", day: prev.day + 1, minute: 0, method: null };
}

export const saveKey = "lean-or-leave.v2";
export function serialize(s: State, best: number | null) {
  return JSON.stringify({
    best,
    phase: s.phase,
    minute: s.minute,
    shifts: s.shifts.map(({ plan, choices }) => ({
      plan,
      answers: choices.map((c) => c.answer),
    })),
  });
}
// Only replay valid decisions. Production totals, timers and lot IDs are derived.
export function restore(raw: string | null) {
  const empty = { state: start(), best: null };
  if (!raw) return empty;
  try {
    const { phase, minute, shifts, best } = JSON.parse(raw);
    if (
      !Array.isArray(shifts) ||
      shifts.length > days.length ||
      !Number.isInteger(minute) ||
      minute < 0 ||
      minute > minutes
    )
      return empty;
    let state = start();
    for (let d = 0; d < shifts.length; d++) {
      const { plan, answers } = shifts[d];
      if (
        ![0, 1].includes(plan.helper) ||
        !Array.isArray(plan.speed) ||
        plan.speed.length !== 2 ||
        plan.speed.some((t: number) => ![0, 1, 2].includes(t)) ||
        !Array.isArray(answers) ||
        answers.length > 3
      )
        return empty;
      state = begin(state, plan);
      for (const a of answers) {
        if (a !== 0 && a !== 1) return empty;
        state = advance(state, minutes);
        if (!state.pending.length) return empty;
        state = decide(state, a);
      }
      const end =
        d === shifts.length - 1 && phase === "running" ? minute : minutes;
      if (state.minute > end) return empty;
      state = advance(state, end - state.minute);
      if (d < shifts.length - 1 || phase === "plan" || phase === "final")
        state = next(state);
    }
    if (state.phase !== phase || state.minute !== minute) return empty;
    return {
      state,
      best: Number.isSafeInteger(best) && best >= 0 ? best : null,
    };
  } catch {
    return empty;
  }
}
