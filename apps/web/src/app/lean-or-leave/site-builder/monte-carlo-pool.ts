import { parseForm, type MonteRequest } from "./monte-carlo";
import type { TrialPair } from "./monte-carlo-engine";
import { trialSeed } from "./monte-carlo-inputs";

export type PoolProgress = {
  completedPairs: number;
  trial: number;
  seed: number;
  setting: number;
  workers: number;
};

type Handlers = {
  onProgress: (progress: PoolProgress) => void;
  onBatch: (rows: TrialPair[][]) => void;
  onDone: () => void;
  onError: (message: string) => void;
};

export type PoolTask = {
  request?: MonteRequest;
  start: number;
  count: number;
};
export type PoolReply =
  | { error: string; rows?: TrialPair[][] }
  | { completedPairs: number }
  | { rows: TrialPair[][]; elapsed: number };

type Chunk = {
  start: number;
  count: number;
  completedPairs: number;
  rows?: TrialPair[][];
  error?: string;
  assigned: boolean;
};

type Lane = {
  worker: Worker;
  ready: boolean;
  size: number;
  task?: Chunk;
};

const unavailable =
  "Could not run the simulation in this browser. Check the plan and retry with fewer workers.";

// Leave a core for the interface. A worker holds its own compiled plans.
export function recommendedWorkers() {
  const cores = globalThis.navigator?.hardwareConcurrency || 1;
  return Math.min(4, Math.max(1, Math.floor(cores) - 1));
}

// Every task covers whole seeds, so the baseline runs just once for all settings.
// Buffer at most two chunks per worker, even if the first seed takes much longer
// than the rest. Only the contiguous prefix is safe to analyse or continue.
export function startPool(
  request: MonteRequest,
  start: number,
  parallelism: number,
  handlers: Handlers,
) {
  const lanes: Lane[] = [];
  const queue: Chunk[] = [];
  let stopped = false;
  function cancel() {
    stopped = true;
    for (const { worker } of lanes) worker.terminate();
    lanes.length = queue.length = 0;
  }
  function fail(message: string) {
    cancel();
    handlers.onError(message);
  }
  function run() {
    const { count, first, gaps } = parseForm(request.form);
    if (!Number.isInteger(start) || start < 0 || start >= count)
      throw Error("Check the number of completed trials.");
    const settings = gaps.length;
    const remaining = count - start;
    const limit = parallelism || (remaining < 8 ? 1 : recommendedWorkers());
    const workers = Math.max(1, Math.min(4, remaining, Math.floor(limit)));
    let next = start;

    function progress() {
      const active = queue.find((item) => item.assigned && !item.rows);
      const index = active
        ? active.start + Math.floor(active.completedPairs / settings)
        : count - 1;
      handlers.onProgress({
        completedPairs: queue.reduce(
          (sum, chunk) => sum + chunk.completedPairs,
          (queue[0]?.start ?? next) * settings,
        ),
        trial: index + 1,
        seed: trialSeed(first, index),
        setting: active ? (active.completedPairs % settings) + 1 : settings,
        workers: lanes.length,
      });
    }

    function lost(lane: Lane) {
      if (stopped || !lanes.includes(lane)) return;
      if (lane.ready || lanes.length === 1) {
        fail(unavailable);
        return;
      }
      // A browser may refuse extra workers. Reassign the untouched chunk.
      lane.worker.terminate();
      lanes.splice(lanes.indexOf(lane), 1);
      if (lane.task) lane.task.assigned = false;
      dispatch();
    }

    function dispatch() {
      if (stopped) return;
      for (const lane of lanes) {
        if (lane.task) continue;
        let task = queue.find((job) => !job.assigned);
        if (!task) {
          if (
            next >= count ||
            queue.length >= 2 * workers ||
            queue.some((item) => item.error !== undefined)
          )
            break;
          const size = Math.min(
            lane.size,
            Math.ceil((count - next) / lanes.length),
          );
          task = {
            start: next,
            count: size,
            completedPairs: 0,
            assigned: false,
          };
          queue.push(task);
          next += size;
        }
        lane.task = task;
        task.assigned = true;
        try {
          lane.worker.postMessage({
            request: lane.ready ? undefined : request,
            start: task.start,
            count: task.count,
          } satisfies PoolTask);
        } catch {
          lost(lane);
          return;
        }
      }
      progress();
    }

    function receive(lane: Lane, data: PoolReply) {
      const task = lane.task;
      if (stopped || !task || !lanes.includes(lane)) return;
      lane.ready = true;
      if ("completedPairs" in data) {
        if (
          !Number.isInteger(data.completedPairs) ||
          data.completedPairs < task.completedPairs ||
          data.completedPairs >= task.count * settings
        ) {
          fail(
            "The simulation returned invalid progress. Run the study again.",
          );
          return;
        }
        task.completedPairs = data.completedPairs;
        progress();
        return;
      }
      lane.task = undefined;
      task.rows = data.rows ?? [];
      const length = task.rows[0]?.length ?? 0;
      // Do not mix a stale response or a missing setting into a paired study.
      if (
        (length && task.rows.length !== settings) ||
        ("error" in data ? length > task.count : length !== task.count) ||
        task.rows.some(
          (rows) =>
            rows.length !== length ||
            rows.some(
              (pair, i) => pair.seed !== trialSeed(first, task.start + i),
            ),
        )
      ) {
        fail("The simulation returned mismatched pairs. Run the study again.");
        return;
      }
      task.completedPairs = Math.max(task.completedPairs, length * settings);
      if ("error" in data) {
        task.error = data.error;
      } else {
        // Target ~120 ms of compute per message, with an absolute memory bound.
        lane.size = Math.min(
          16,
          2 * task.count,
          Math.max(
            1,
            Math.floor((120 * task.count) / Math.max(1, data.elapsed)),
          ),
        );
      }
      // A later failure must not preempt a precision stop at an earlier seed,
      // including a completed prefix in the very same chunk.
      while (queue[0]?.rows) {
        const { rows, error } = queue[0];
        queue.shift();
        if (rows[0]?.length) handlers.onBatch(rows);
        if (stopped) return;
        if (error !== undefined) {
          fail(error);
          return;
        }
      }
      if (!queue.length && next === count) {
        progress();
        if (stopped) return;
        cancel();
        handlers.onDone();
      } else {
        dispatch();
      }
    }

    for (let i = 0; i < workers; i++) {
      let worker: Worker;
      try {
        worker = new Worker(
          new URL("./monte-carlo.worker.ts", import.meta.url),
          {
            type: "module",
          },
        );
      } catch {
        if (lanes.length) break;
        fail(unavailable);
        return;
      }
      const lane: Lane = { worker, ready: false, size: 1 };
      lanes.push(lane);
      worker.onmessage = ({ data }: MessageEvent<PoolReply>) =>
        receive(lane, data);
      worker.onerror = worker.onmessageerror = (event: Event) => {
        event.preventDefault();
        lost(lane);
      };
    }
    dispatch();
  }

  // Let the owner install the cancellation handle before any callbacks run.
  queueMicrotask(() => {
    if (stopped) return;
    try {
      run();
    } catch (e) {
      fail(e instanceof Error ? e.message : unavailable);
    }
  });
  return cancel;
}
