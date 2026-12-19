import { describe, expect, it } from "vitest";
import {
  start,
  settings,
  simulate,
  score,
  restore,
  success,
  bufferSize,
  type Plan,
} from "./engine";

const regular: Plan = { helper: 1, tempo: 1, choice: 0 };
function week(choices: Plan["choice"][]) {
  return choices.reduce(
    (state, choice) => simulate(state, { ...regular, choice }).after,
    start(),
  );
}
describe("Lean or Leaf", () => {
  it("balances parts and bounded buffers, including during inspection downtime", () => {
    const before = week([0, 1]);
    const { frames, after } = simulate(before, { ...regular, choice: 1 });
    expect(frames[120].second).toBe(bufferSize);
    expect(frames[120].active).toEqual([false, false, false]);
    expect(
      frames.every(
        (s) =>
          s.pressed === s.good + s.rejects + s.first + s.second &&
          [s.first, s.second].every((n) => n >= 0 && n <= bufferSize),
      ),
    ).toBe(true);
    expect(after.cash).toBe(before.cash - 5 * (after.rejects - before.rejects));
    expect(settings(after, regular).defects).toBe(2);
  });
  it("carries deferred maintenance and buffer stock into Friday", () => {
    const before = week([1, 1, 0, 0]);
    const friday = simulate(before, regular);
    expect(friday.frames[0].first).toBe(before.first);
    expect(friday.frames[150].completed[0]).toBe(0);
    expect(friday.setup.minutes).toBe(540);
    expect(settings(week([0, 1, 0, 0]), regular).stops[0]).toBe(0);
  });
  it("requires a complete week, good parts, budget and morale for a high score", () => {
    const winner = week([0, 1, 0, 0, 1]);
    expect(success(winner)).toBe(true);
    expect(score(winner)).toBe(score(week([0, 1, 0, 0, 1])));
    expect(success(week([1, 1, 0, 0, 1]))).toBe(false);
    for (const failure of [
      { day: 4 },
      { good: 619 },
      { cash: -1 },
      { mood: 39 },
    ])
      expect(success({ ...winner, ...failure })).toBe(false);
    expect(
      settings({ ...start(), mood: 39 }, regular).cycle[0],
    ).toBeGreaterThan(settings(start(), regular).cycle[0]);
  });
  it("rejects malformed or oversized local saves", () => {
    const saved = { plans: [regular], best: 7280 };
    expect(restore(JSON.stringify(saved))).toEqual(saved);
    for (const raw of [
      null,
      "{",
      "null",
      JSON.stringify({ plans: Array(6).fill(regular) }),
      JSON.stringify({ plans: [{ ...regular, helper: -1 }] }),
    ]) {
      expect(restore(raw)).toEqual({ plans: [], best: null });
    }
  });
});
