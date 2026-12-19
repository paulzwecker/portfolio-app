import { describe, it, expect } from "vitest";
import {
  advance,
  begin,
  decide,
  initialPlan,
  limits,
  minutes,
  next,
  restore,
  serialize,
  size,
  start,
  success,
  totals,
  width,
  type State,
  type Tempo,
} from "./engine";

function completeDay(s: State, mode: Tempo = 1) {
  let current = begin(s, { helper: 0, speed: [mode, mode] });
  while (current.phase === "running") {
    current = advance(current, minutes);
    if (current.pending.length)
      current = decide(current, current.pending[0] === 2 ? 1 : 0);
  }
  return current;
}
describe("Lean or Leave", () => {
  it("waits for a complete batch and conserves material across a week", () => {
    let s = begin(start(), initialPlan);
    expect(advance(s, 28).lines[0].mixed).toBe(0);
    expect(advance(s, 29).lines[0].buffers).toEqual([10, 0, 0]);
    for (let d = 0; d < 5; d++) {
      if (d) s = begin(next(s), initialPlan);
      while (s.phase === "running") {
        s = advance(s, 3);
        for (const [i, l] of s.lines.entries()) {
          expect(l.buffers.every((n, k) => n >= 0 && n <= limits[k])).toBe(
            true,
          );
          expect(l.mixed).toBe(l.buffers.reduce((a, b) => a + b, 0) + l.made);
          expect(l.mixed % 10).toBe(0);
          if (l.change) expect(l.made).toBe(size(l.lot, i));
        }
        if (s.pending.length) s = decide(s, 1);
      }
      expect(s.shifts[d].choices).toHaveLength(3);
    }
    expect(s.lines.every((l) => l.lot > 5)).toBe(true);
  });
  it("stops fast forward for radio, then only stops the affected machine", () => {
    const s = advance(begin(start(), initialPlan), minutes);
    expect(s.minute).toBe(84);
    expect(advance(s, minutes)).toEqual(s);
    const t = advance(decide(s, 0), 25);
    expect(t.lines[0].made).toBe(s.lines[0].made);
    expect(t.lines[1].made).toBeGreaterThan(s.lines[1].made);
    expect(t.lines[0].stop[3]).toBe(1);
  });
  it("drains the lot and locks its width until the selected changeover ends", () => {
    let s = advance(begin(start(), initialPlan), minutes);
    s = advance(decide(s, 0), minutes);
    expect(s.pending).toEqual([2]);
    const i = s.lines.findIndex((l, k) => l.made === size(l.lot, k));
    expect(s.lines[i].buffers).toEqual([0, 0, 0]);
    const slow = decide(s, 0),
      fast = decide(s, 1);
    expect(fast.cash).toBe(slow.cash - 180);
    expect(advance(slow, 22).lines[i].change).toBe(26);
    expect(advance(fast, 21).lines[i].lot).toBe(0);
    const after = advance(fast, 22);
    expect(after.lines[i].lot).toBe(1);
    expect(width(after.lines[i].lot, i)).not.toBe(width(0, i));
    expect(after.lines[i].made).toBe(0);
    expect(after.lines[i].changeMinutes).toBe(22);
  });
  it("handles two coincident lot changes and a call without charging twice", () => {
    const s = begin(start(), initialPlan);
    s.minute = 83;
    s.lines.forEach((l, i) => {
      l.mixed = size(l.lot, i);
      l.made = l.mixed - 1;
      l.buffers = [0, 0, 1];
      l.work[3] = 399;
    });
    const waiting = advance(s, 60);
    expect(waiting.pending).toEqual([2, 0]);
    const changes = decide(waiting, 1);
    expect(changes.cash).toBe(s.cash - 180);
    expect(changes.lines.map((l) => l.change)).toEqual([22, 22]);
    expect(advance(changes, 60).minute).toBe(84);
    expect(advance(decide(changes, 1), 22).lines.map((l) => l.lot)).toEqual([
      1, 1,
    ]);
  });
  it("applies the Monday maintenance decision to Friday", () => {
    const firstCall = advance(begin(start(), initialPlan), minutes);
    for (const choice of [0, 1] as const) {
      let s = decide(firstCall, choice);
      while (s.phase === "running") {
        s = advance(s, minutes);
        if (s.pending.length) s = decide(s, 0);
      }
      for (let day = 1; day < 4; day++) s = completeDay(next(s));
      const fri = begin(next(s), initialPlan);
      expect(fri.lines[0].stop[3]).toBe(choice === 1 ? 90 : 0);
      expect(fri.lines[1].stop[3]).toBe(0);
    }
  });
  it("resumes mid-decision, during changeover, at shift end and in the final", () => {
    const check = (s: State) =>
      expect(restore(serialize(s, 1234))).toEqual({ state: s, best: 1234 });
    let s = advance(begin(start(), initialPlan), minutes);
    check(s);
    s = advance(decide(s, 0), minutes);
    check(s);
    check(advance(decide(s, 1), 10));
    let week = start();
    for (let i = 0; i < 5; i++) {
      const last = completeDay(week);
      check(last);
      week = next(last);
      check(week);
      expect(week.lines).toEqual(last.lines);
    }
    expect(success(week)).toBe(true);
    expect(totals(week).good).toBeGreaterThanOrEqual(620);
    let rush = start();
    for (let d = 0; d < 5; d++) rush = next(completeDay(rush, 2));
    expect(success(rush)).toBe(false);
    expect(rush.mood).toBeLessThan(40);
  });
  it("ignores corrupted saves", () => {
    for (const raw of [
      null,
      "{",
      "null",
      JSON.stringify({
        phase: "running",
        minute: 1,
        shifts: [{ plan: initialPlan, answers: [0] }],
      }),
      JSON.stringify({ phase: "plan", minute: 0, shifts: Array(7).fill(null) }),
    ])
      expect(restore(raw)).toEqual({ state: start(), best: null });
  });
});
