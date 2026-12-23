import { describe, expect, it } from "vitest";
import {
  distribution,
  filmRun,
  filmTrial,
  firstSet,
  initialFilm,
  lineCapacity,
  speeds,
  tapeCount,
  windowMinutes,
} from "./film-model";

describe("Film and tape line demonstration", () => {
  it("calibrates a right tail to the two changeover controls", () => {
    const curve = distribution(initialFilm);
    expect(curve.at(0)).toBeCloseTo(13);
    expect(curve.at(1.2815515655446004)).toBeCloseTo(25);
    expect(curve.at(4)).toBeGreaterThan(60);
    expect(curve.height(4)).toBe(0);
    expect(curve.mean).toBeGreaterThan(13);
    const wider = distribution({ ...initialFilm, spread: 28 });
    expect(wider.at(0)).toBeCloseTo(13);
    expect(wider.mean).toBeGreaterThan(curve.mean);
  });
  it("moves the sustained bottleneck in both directions with only the change time", () => {
    const base = filmTrial(initialFilm);
    const slow = filmTrial({ ...initialFilm, median: 30 });
    const fast = filmTrial({ ...initialFilm, median: 8 });
    expect(base.capacity.bottleneck).toBe("Tape line");
    expect(base.capacity.film).toBeGreaterThan(base.capacity.tape);
    expect(base.wait).toBeLessThan(1);
    expect(base.example.campaigns).toBeGreaterThan(0);
    expect(base.example.buffer.some((b) => b.install > b.arrival)).toBe(true);
    expect(slow.capacity.bottleneck).toBe("Film line");
    expect(slow.capacity.tape).toBe(base.capacity.tape);
    expect(slow.capacity.film).toBeLessThan(slow.capacity.tape);
    expect(slow.wait).toBeGreaterThan(100);
    expect(fast.capacity.bottleneck).toBe("Tape line");
    expect(fast.wait).toBeLessThan(2);
    expect(fast.tapeOee).toBeGreaterThan(slow.tapeOee);
    expect(filmTrial(initialFilm)).toEqual(base);
  });
  it("changes the limiting line at the crossing of the two sustained rates", () => {
    const shorter = lineCapacity({ ...initialFilm, median: 23 });
    const longer = lineCapacity({ ...initialFilm, median: 24 });
    expect(shorter.bottleneck).toBe("Tape line");
    expect(longer.bottleneck).toBe("Film line");
    expect(shorter.tape).toBeCloseTo(1000 / (1000 / 9 + 12 + 3 + 40 / 6));
    expect(longer.film).toBeCloseTo(
      1000 /
        (2 * (1000 / 24 + distribution({ ...initialFilm, median: 24 }).mean)),
    );
  });
  it("can eliminate tape starvation for the whole simulated day", () => {
    const enough = filmTrial({
      ...initialFilm,
      length: 600,
      median: 8,
      spread: 3,
    });
    expect(enough.wait).toBe(0);
    expect(enough.example.tape.some((e) => e.kind === "wait")).toBe(false);
  });
  it("waits after one opening pair until both new films have been made and delivered", () => {
    const { example, capacity } = filmTrial({ ...initialFilm, length: 2000 });
    const wait = example.tape.find((e) => e.kind === "wait")!;
    expect(example.buffer[0]).toEqual({ arrival: 0, install: 0 });
    expect(wait.start).toBeCloseTo(12 + firstSet / speeds.tape + 3);
    expect(example.film[0].start).toBeCloseTo(2000 / speeds.film);
    expect(wait.end).toBeCloseTo(example.film[0].end + 2000 / speeds.film + 60);
    expect(example.buffer[1].install).toBe(wait.end);
    // A late first delivery does not establish a sustained bottleneck.
    expect(capacity.bottleneck).toBe("Tape line");
  });
  it("changes creels between tapes within the same pair", () => {
    expect(tapeCount(1800)).toBe(3);
    const short = filmTrial({ ...initialFilm, creel: 5000 });
    const long = filmTrial({ ...initialFilm, creel: 8000 });
    const i = short.example.tape.findIndex((e) => e.kind === "creel");
    expect(i).toBeGreaterThan(0);
    expect(short.example.tape[i + 1].label).toBe("Tape roll change");
    expect(short.example.tape[i + 1].start).toBe(short.example.tape[i].end);
    expect(short.filmOee).toBeCloseTo(long.filmOee);
    expect(short.tapeOee).toBeLessThan(long.tapeOee);
  });
  it("conserves time and clips stops and buffer residence to 24 h", () => {
    for (const length of [500, 900, 1000, 1800, 2000])
      for (const median of [8, 30])
        for (const spread of [3, 28]) {
          const run = filmRun({ ...initialFilm, length, median, spread }, 1234);
          for (const [events, oee] of [
            [run.film, run.filmOee],
            [run.tape, run.tapeOee],
          ] as const) {
            let previous = 0,
              stops = 0;
            for (const e of events) {
              expect(e.start).toBeGreaterThanOrEqual(previous);
              expect(e.end - e.start).toBeGreaterThan(1e-8);
              expect(e.end).toBeLessThanOrEqual(windowMinutes);
              stops += e.end - e.start;
              previous = e.end;
            }
            expect(oee).toBeCloseTo(
              (100 * (windowMinutes - stops)) / windowMinutes,
            );
          }
          for (const b of run.buffer) {
            expect(b.install).toBeGreaterThanOrEqual(b.arrival);
            expect(b.install).toBeLessThanOrEqual(windowMinutes);
          }
        }
  });
});
