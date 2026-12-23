import { describe, expect, it } from "vitest";
import {
  filmRun,
  filmTrial,
  initialFilm,
  probability,
  windowMinutes,
} from "./film-model";

describe("Film and tape line demonstration", () => {
  it("draws the selected triangular time distribution including a fixed time", () => {
    for (const spread of [0, 1, 11]) {
      const settings = { ...initialFilm, spread };
      const chances = Array.from({ length: 61 }, (_, t) =>
        probability(t, settings),
      );
      expect(chances.reduce((a, b) => a + b)).toBeCloseTo(1);
      expect(chances.reduce((s, chance, t) => s + chance * t, 0)).toBeCloseTo(
        settings.typical,
      );
      expect(chances[settings.typical]).toBeCloseTo(1 / (spread + 1));
      expect(chances[settings.typical - spread - 1]).toBe(0);
    }
  });

  it("supplies the tape line from initial stock, then waits for both film rolls and transport", () => {
    const run = filmRun({ ...initialFilm, length: 2000, spread: 0 }, 1);
    expect(run.tape[0].start).toBeCloseTo(1000 / 11);
    expect(run.tape[1].kind).toBe("wait");
    expect(run.tape[1].start).toBeCloseTo(2000 / 11 + 12);
    expect(run.tape[1].end).toBeCloseTo((2 * 2000) / 24 + 20 + 60);
    expect(run.tape[2].start).toBe(run.tape[1].end);
  });

  it("clips events to the window and counts only lost production minutes", () => {
    for (const length of [500, 1000, 2000]) {
      for (const typical of [12, 20, 48]) {
        const run = filmRun({ length, typical, spread: 11 }, 1234);
        for (const line of [run.film, run.tape]) {
          let previous = 0;
          for (const event of line) {
            expect(event.start).toBeGreaterThanOrEqual(previous);
            expect(event.end).toBeGreaterThan(event.start);
            expect(event.end).toBeLessThanOrEqual(windowMinutes);
            previous = event.end;
          }
        }
        const stopped = run.film.reduce((sum, s) => sum + (s.end - s.start), 0);
        expect(run.oee).toBeCloseTo(
          (100 * (windowMinutes - stopped)) / windowMinutes,
        );
      }
    }
  });

  it("avoids phantom changeovers and waits when exact boundaries coincide", () => {
    for (const [typical, spread] of [
      [13, 9],
      [27, 7],
      [32, 10],
    ]) {
      const { tape, film } = filmRun({ length: 700, typical, spread }, 1234);
      expect([...film, ...tape].some((s) => s.end - s.start < 1e-8)).toBe(
        false,
      );
    }
  });

  it("replays identical trials and responds to duration, spread and roll length", () => {
    const baseline = filmTrial(initialFilm);
    const fixed = filmTrial({ ...initialFilm, spread: 0 });
    const fast = filmTrial({ ...initialFilm, typical: 12 });
    const long = filmTrial({ ...initialFilm, length: 2000 });
    expect(filmTrial(initialFilm)).toEqual(baseline);
    expect(fixed.p90).toBeCloseTo(fixed.wait);
    expect(baseline.p90).toBeGreaterThan(fixed.p90);
    expect(fast.oee).toBeGreaterThan(baseline.oee);
    expect(fast.wait).toBeLessThan(baseline.wait);
    expect(long.oee).toBeGreaterThan(baseline.oee);
    expect(long.wait).toBeGreaterThan(baseline.wait);
    expect(long.example.film.length).toBeLessThan(baseline.example.film.length);
    const changes = (run: typeof long) =>
      run.example.tape.filter((s) => s.kind === "change").length;
    expect(changes(long)).toBeLessThan(changes(baseline));
  });
});
