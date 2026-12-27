import type { Setting } from "./experiment-design";
import type { MonteRequest } from "./monte-carlo";
import type { TrialPair } from "./monte-carlo-engine";
import { recommendedWorkers } from "./monte-carlo-pool";
import {
  packReadings,
  sensitivitySources,
  type SensitivityReply,
  type SensitivityResult,
  type SensitivityTask,
} from "./sensitivity-study";

export {
  sensitivitySeed,
  sensitivitySources,
  type Effect,
  type SensitivityResult,
  type SensitivitySource,
} from "./sensitivity-study";

type Handlers = {
  progress: (completed: number, total: number) => void;
  done: (results: SensitivityResult[]) => void;
  fail: (message: string) => void;
};

// Split by source, not trial. This keeps every statistic in seed order,
// compiles each worker's plan once and only returns summaries to the UI.
export function startSensitivity(
  request: MonteRequest,
  setting: Setting | undefined,
  rows: TrialPair[],
  count: number,
  ids: string[],
  handlers: Handlers,
  parallelism = 0,
) {
  const workers: Worker[] = [];
  let stopped = false;
  function cancel() {
    stopped = true;
    for (const worker of workers) worker.terminate();
    workers.length = 0;
  }
  function fail(message: string) {
    if (stopped) return;
    cancel();
    handlers.fail(message);
  }
  const unavailable =
    "Could not run sensitivity. Try fewer workers or a smaller sample.";
  function launch() {
    const byId = new Map(sensitivitySources(request).map((s) => [s.id, s]));
    if (!ids.length || new Set(ids).size !== ids.length)
      throw Error("Choose one or more distinct sources.");
    const sources = ids.map((id) => {
      const row = byId.get(id);
      if (!row) throw Error("Choose an active source from this experiment.");
      return row;
    });
    const original = packReadings(rows, count, Number(request.form.seed));
    const total = sources.length * count;
    const limit = parallelism || (total < 8 ? 1 : recommendedWorkers());
    const size = Math.max(1, Math.min(4, sources.length, Math.floor(limit)));
    for (let i = 0; i < size; i++) {
      try {
        workers.push(
          new Worker(new URL("./sensitivity.worker.ts", import.meta.url), {
            type: "module",
          }),
        );
      } catch {
        if (!workers.length) throw Error(unavailable);
        break;
      }
    }

    const completed = workers.map(() => 0);
    const results = new Map<string, SensitivityResult>();
    const progress = () =>
      handlers.progress(
        completed.reduce((n, k) => n + k, 0),
        total,
      );
    progress();
    workers.forEach((worker, lane) => {
      const group = sources.filter((_, i) => i % workers.length === lane);
      const maximum = group.length * count;
      worker.onerror = worker.onmessageerror = (event: Event) => {
        event.preventDefault();
        fail(unavailable);
      };
      worker.onmessage = ({ data }: MessageEvent<SensitivityReply>) => {
        if (stopped) return;
        if ("error" in data) return fail(data.error);
        if ("completed" in data) {
          if (
            !Number.isInteger(data.completed) ||
            data.completed < completed[lane] ||
            data.completed > maximum
          )
            return fail(unavailable);
          completed[lane] = data.completed;
          progress();
          return;
        }
        if (
          data.results.length !== group.length ||
          data.results.some((r, i) => group[i].id !== r.id || results.has(r.id))
        )
          return fail(unavailable);
        for (const result of data.results) results.set(result.id, result);
        completed[lane] = maximum;
        progress();
        if (!stopped && results.size === sources.length) {
          cancel();
          handlers.done(sources.map((s) => results.get(s.id)!));
        }
      };
      worker.postMessage({
        request,
        setting,
        original,
        sources: group,
      } satisfies SensitivityTask);
    });
  }
  queueMicrotask(() => {
    if (stopped) return;
    try {
      launch();
    } catch (e) {
      fail(e instanceof Error ? e.message : unavailable);
    }
  });
  return cancel;
}
