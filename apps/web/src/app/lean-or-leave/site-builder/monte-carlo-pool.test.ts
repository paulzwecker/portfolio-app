import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialForm, parseForm, type MonteRequest } from "./monte-carlo";
import { runTrialSet, type TrialPair } from "./monte-carlo-engine";
import { trialSeed } from "./monte-carlo-inputs";
import {
  recommendedWorkers,
  startPool,
  type PoolReply,
  type PoolTask,
} from "./monte-carlo-pool";
import { baselineV7Study } from "./baseline-v7";
import { MAX_PROCESS_SEED } from "./week-model";

function example(trials: number): MonteRequest {
  return {
    input: {} as MonteRequest["input"],
    period: { weeks: 1, backlog: false },
    form: {
      ...initialForm(1),
      lever: "vehicles",
      values: "1, 2",
      trials: String(trials),
      seed: String(MAX_PROCESS_SEED),
    },
  };
}

class Lane {
  onmessage!: (event: { data: PoolReply }) => void;
  onerror!: (event: Event) => void;
  terminate = vi.fn();
  tasks: PoolTask[] = [];
  postMessage(task: PoolTask) {
    this.tasks.push(task);
  }
  finish(elapsed = 150) {
    const { start, count } = this.tasks.at(-1)!;
    this.onmessage({
      data: {
        elapsed,
        rows: [0, 1].map(() =>
          Array.from(
            { length: count },
            (_, i) =>
              ({
                seed: trialSeed(MAX_PROCESS_SEED, start + i),
              }) as TrialPair,
          ),
        ),
      },
    });
  }
}

describe("Monte Carlo pool", () => {
  let lanes: Lane[];
  beforeEach(() => {
    lanes = [];
    vi.stubGlobal(
      "Worker",
      class extends Lane {
        constructor() {
          super();
          lanes.push(this);
        }
      },
    );
  });

  async function launch(count: number, workers: number, start = 0) {
    const onBatch = vi.fn<(rows: TrialPair[][]) => void>();
    const onProgress = vi.fn(),
      onDone = vi.fn(),
      onError = vi.fn();
    const cancel = startPool(example(count), start, workers, {
      onBatch,
      onDone,
      onError,
      onProgress,
    });
    await Promise.resolve();
    return { onBatch, onProgress, onDone, onError, cancel };
  }

  it("orders whole paired seeds and bounds the queue behind a straggler", async () => {
    const { onBatch, onProgress, onDone } = await launch(7, 2);
    const [slow, fast] = lanes;
    expect(onProgress).toHaveBeenLastCalledWith({
      completedPairs: 0,
      trial: 1,
      seed: MAX_PROCESS_SEED,
      setting: 1,
      workers: 2,
    });
    slow.onmessage({ data: { completedPairs: 1 } });
    expect(onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ completedPairs: 1, setting: 2 }),
    );
    fast.finish();
    fast.finish();
    fast.finish();
    expect(fast.tasks.map((t) => t.start)).toEqual([1, 2, 3]);
    expect(fast.tasks.map((t) => !!t.request)).toEqual([true, false, false]);
    expect(onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ completedPairs: 7, setting: 2, trial: 1 }),
    );
    expect(onBatch).not.toHaveBeenCalled();
    slow.finish();
    expect(onBatch).toHaveBeenCalledTimes(4);
    fast.finish();
    fast.finish();
    expect(onDone).not.toHaveBeenCalled();
    slow.finish();
    for (const setting of [0, 1]) {
      expect(
        onBatch.mock.calls.flatMap(([rows]) =>
          rows[setting].map((r) => r.seed),
        ),
      ).toEqual([MAX_PROCESS_SEED, 1, 2, 3, 4, 5, 6]);
    }
    expect(onProgress).toHaveBeenLastCalledWith({
      completedPairs: 14,
      trial: 7,
      seed: 6,
      setting: 2,
      workers: 2,
    });
    expect(onDone).toHaveBeenCalledOnce();
    expect(lanes.every((lane) => lane.terminate.mock.calls.length === 1)).toBe(
      true,
    );
  });

  it("extends without running a completed seed and caps workers at remaining seeds", async () => {
    const { onBatch, onProgress, onDone } = await launch(22, 4, 20);
    expect(lanes.map((lane) => lane.tasks[0].start)).toEqual([20, 21]);
    expect(onProgress).toHaveBeenCalledWith({
      completedPairs: 40,
      trial: 21,
      seed: 20,
      setting: 1,
      workers: 2,
    });
    lanes[1].finish();
    lanes[0].finish();
    expect(onBatch.mock.calls.map(([rows]) => rows[0][0].seed)).toEqual([
      20, 21,
    ]);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("uses adaptive bounded chunks for fast trials", async () => {
    const { onBatch, onDone } = await launch(500, 1);
    const lane = lanes[0];
    for (let i = 0; i < 100 && !onDone.mock.calls.length; i++) lane.finish(1);
    expect(onDone).toHaveBeenCalledOnce();
    expect(lane.tasks.length).toBeLessThan(40);
    expect(Math.max(...lane.tasks.map((t) => t.count))).toBe(16);
    expect(
      onBatch.mock.calls.flatMap(([rows]) => rows[0].map((row) => row.seed)),
    ).toEqual(
      Array.from({ length: 500 }, (_, i) => trialSeed(MAX_PROCESS_SEED, i)),
    );
  });

  it("retains all 200,000 pairs in order when four workers finish shuffled chunks", async () => {
    const total = 100_000;
    const offsets = [0, 0, 0, 0];
    let delivered = 0,
      batches = 0,
      turns = 0,
      peak = 0,
      shuffled = false,
      previous = 0;
    const onDone = vi.fn();
    startPool(example(total), 0, 4, {
      onDone,
      onError: (message) => {
        throw Error(message);
      },
      onProgress: ({ completedPairs }) => {
        if (completedPairs < previous) throw Error("Progress moved backwards");
        previous = completedPairs;
      },
      onBatch: ([a, b]) => {
        if (a.length !== b.length) throw Error("Unpaired settings");
        for (let i = 0; i < a.length; ++i) {
          const expected = trialSeed(MAX_PROCESS_SEED, delivered++);
          if (a[i].seed !== expected || b[i].seed !== expected)
            throw Error("A seed is out of order or missing");
        }
        batches++;
      },
    });
    await Promise.resolve();
    expect(lanes).toHaveLength(4);
    while (delivered < total && turns < total) {
      const queued =
        lanes.reduce((sum, w) => sum + w.tasks.length, 0) - batches;
      peak = Math.max(peak, queued);
      const busy = [0, 1, 2, 3].filter(
        (i) => lanes[i].tasks.length > offsets[i],
      );
      if (!busy.length) throw Error("Workers stalled");
      // Finish the initial four in reverse order, then vary the order and cost.
      const which = turns < 4 ? 3 - turns : busy[(7 * turns + 3) % busy.length];
      const lane = lanes[which];
      if (lane.tasks[offsets[which]++].start !== delivered) shuffled = true;
      lane.finish(++turns % 17 === 0 ? 150 : 2);
    }
    expect(shuffled).toBe(true);
    expect(peak).toBeLessThanOrEqual(8);
    expect(delivered).toBe(total);
    expect(previous).toBe(2 * total);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("allows an ordered precision stop before a later failed seed", async () => {
    const { onBatch, onError, onDone, cancel } = await launch(10, 2);
    lanes[1].onmessage({ data: { error: "Trial 2" } });
    expect(onError).not.toHaveBeenCalled();
    onBatch.mockImplementation(cancel);
    lanes[0].finish();
    expect(onBatch).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(lanes.every((lane) => lane.terminate.mock.calls.length === 1)).toBe(
      true,
    );
  });

  it("publishes the whole seed prefix of a failed chunk before reporting the error", async () => {
    const { onBatch, onError, onDone } = await launch(10, 1);
    lanes[0].finish(1);
    expect(lanes[0].tasks[1].count).toBe(2);
    const rows = [0, 1].map(() => [{ seed: 1 } as TrialPair]);
    lanes[0].onmessage({ data: { error: "Trial 3", rows } });
    expect(onBatch).toHaveBeenLastCalledWith(rows);
    expect(onBatch.mock.invocationCallOrder[1]).toBeLessThan(
      onError.mock.invocationCallOrder[0],
    );
    expect(onError).toHaveBeenCalledWith("Trial 3");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("reserves CPU for the interface, falls back to one and caps auto sizing", async () => {
    vi.stubGlobal("navigator", {});
    expect(recommendedWorkers()).toBe(1);
    vi.stubGlobal("navigator", { hardwareConcurrency: 2 });
    expect(recommendedWorkers()).toBe(1);
    vi.stubGlobal("navigator", { hardwareConcurrency: 4 });
    expect(recommendedWorkers()).toBe(3);
    vi.stubGlobal("navigator", { hardwareConcurrency: 32 });
    expect(recommendedWorkers()).toBe(4);
    const small = await launch(3, 0);
    expect(lanes).toHaveLength(1);
    small.cancel();
    lanes = [];
    const auto = await launch(10, 0);
    expect(lanes).toHaveLength(4);
    auto.cancel();
  });

  it("redistributes a failed startup without losing or duplicating the first seed", async () => {
    const { onBatch, onDone, onError } = await launch(3, 2);
    lanes[0].onerror(new Event("error"));
    expect(lanes[0].terminate).toHaveBeenCalledOnce();
    lanes[1].finish();
    lanes[1].finish();
    lanes[1].finish();
    expect(lanes[1].tasks.map((t) => t.start)).toEqual([1, 0, 2]);
    expect(onBatch.mock.calls.map(([rows]) => rows[0][0].seed)).toEqual([
      MAX_PROCESS_SEED,
      1,
      2,
    ]);
    expect(onDone).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
  });

  it("discards pending and late messages on stop or a simulation error", async () => {
    for (const failed of [false, true]) {
      lanes = [];
      const { onBatch, cancel, onError, onDone } = await launch(3, 2);
      lanes[1].finish();
      if (failed)
        lanes[0].onmessage({ data: { error: "Trial 1 · Invalid plan" } });
      else cancel();
      lanes[0].finish();
      lanes[1].onerror(new Event("error"));
      cancel();
      expect(
        lanes.every((lane) => lane.terminate.mock.calls.length === 1),
      ).toBe(true);
      expect(onBatch).not.toHaveBeenCalled();
      expect(onDone).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(failed ? 1 : 0);
    }
  });

  it("rejects an unpaired or stale response before the tracker sees it", async () => {
    const { onBatch, onError } = await launch(3, 2);
    const stale = { seed: 1 } as TrialPair;
    lanes[0].onmessage({ data: { elapsed: 1, rows: [[stale], [stale]] } });
    lanes[1].finish();
    expect(onBatch).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      expect.stringContaining("mismatched pairs"),
    );
  });

  it("ignores a queued startup when the view is closed immediately", async () => {
    const callback = vi.fn();
    const cancel = startPool(example(10), 0, 4, {
      onDone: callback,
      onBatch: callback,
      onProgress: callback,
      onError: callback,
    });
    cancel();
    await Promise.resolve();
    expect(lanes).toHaveLength(0);
    expect(callback).not.toHaveBeenCalled();
  });

  it("rejects an invalid offset before starting a worker", async () => {
    const { onError } = await launch(3, 1, 3);
    expect(onError).toHaveBeenCalledOnce();
    expect(lanes).toHaveLength(0);
  });
});

it("reuses the compiled worker across chunks and reproduces the serial engine at seed wraparound", async () => {
  const results: TrialPair[][][] = [];
  const scope = {
    postMessage(data: PoolReply) {
      if ("error" in data) throw Error(data.error);
      if ("rows" in data) results.push(structuredClone(data.rows));
    },
    onmessage: undefined as ((event: { data: PoolTask }) => void) | undefined,
  };
  vi.stubGlobal("self", scope);
  await import("./monte-carlo.worker");
  const baseline = baselineV7Study();
  baseline.plan.orders = baseline.plan.orders.slice(0, 1);
  const request = example(3);
  request.input = { baseline, variant: baseline };
  scope.onmessage!({ data: { request, start: 0, count: 1 } });
  scope.onmessage!({ data: { start: 1, count: 2 } });
  const { gaps } = parseForm(request.form);
  const runs = [MAX_PROCESS_SEED, 1, 2].map((seed) =>
    runTrialSet(request.input, request.period, request.form.inputs, seed, gaps),
  );
  for (const setting of [0, 1]) {
    expect(results.flatMap((rows) => rows[setting])).toEqual(
      runs.map((rows) => rows[setting]),
    );
  }
  expect(results[0][0][0].a).toBe(results[0][1][0].a);
});
