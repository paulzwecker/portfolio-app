import { createTracker, type Snapshot } from "./convergence";
import {
  parseForm,
  trialProgress,
  type MonteRequest,
  type MonteOutput,
} from "./monte-carlo";
import { startPool, type PoolProgress } from "./monte-carlo-pool";

export type RunResult = {
  request: MonteRequest;
  output: MonteOutput;
  snapshot: Snapshot;
  workers: number;
  elapsed: number;
  added: number;
  reason: "limit" | "precision" | "manual" | "safety" | "missing";
  planned: number;
};
export type LiveRun = Omit<RunResult, "reason"> &
  PoolProgress & { remaining?: number };

export function canResume({ request: { form }, reason, snapshot }: RunResult) {
  return (
    !!form.monitor.automatic &&
    reason === "manual" &&
    !!snapshot.coverage &&
    !snapshot.missing &&
    !snapshot.coverage.truncated &&
    snapshot.size < parseForm(form).count
  );
}

// Automatic runs resume a paused prefix with exactly the original criteria.
// Fixed runs can instead add a chosen number of new trials.
export function extendRun(previous: RunResult, additional: number) {
  const { request } = previous;
  const { form } = request;
  if (form.monitor.automatic) {
    if (additional !== 0 || !canResume(previous))
      throw Error(
        "Only paused automatic runs with complete readings can resume.",
      );
    return request;
  }
  if (!Number.isInteger(additional) || additional < 1)
    throw Error("Add at least one whole trial.");
  const next = {
    ...request,
    form: {
      ...form,
      trials: String(previous.snapshot.size + additional),
      monitor: { ...form.monitor, early: false },
    },
  };
  parseForm(next.form);
  return next;
}

type Handlers = {
  update: (live: LiveRun) => void;
  finish: (result: RunResult) => void;
  fail: (message: string) => void;
};
export function launchSeries(
  source: MonteRequest | RunResult,
  additional: number,
  parallelism: number,
  events: Handlers,
) {
  const previous = "output" in source ? source : undefined;
  const request = "output" in source ? extendRun(source, additional) : source;
  const { form } = request;
  const { count, first, gaps } = parseForm(form);
  const settings = gaps.length;
  const start = previous?.snapshot.size ?? 0;
  const tracker = createTracker(
    form,
    settings,
    request.input,
    previous?.snapshot.coverage,
  );
  const output: MonteOutput = {
    gaps,
    rows: gaps.map((_, i) => previous?.output.rows[i].slice() ?? []),
    identical: previous?.output.identical.slice() ?? gaps.map(() => true),
  };
  if (start) tracker.ingest(output.rows, false);
  const started = performance.now();
  let active = true;
  const position = trialProgress(start * settings, settings, first);
  let progress: PoolProgress = {
    ...position,
    completedPairs: start * settings,
    workers: 0,
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const elapsed = () => Math.max(0.001, (performance.now() - started) / 1000);
  const result = () => ({
    request,
    output,
    snapshot: tracker.snapshot(),
    elapsed: elapsed(),
    workers: progress.workers,
    added: output.rows[0].length - start,
    planned: count,
  });
  function publish() {
    if (!active) return;
    const complete = progress.completedPairs - start * settings;
    const remaining =
      form.monitor.automatic || complete < 2
        ? undefined
        : Math.ceil(
            (elapsed() * (count * settings - progress.completedPairs)) /
              complete,
          );
    events.update({ ...result(), ...progress, remaining });
  }
  function refresh() {
    if (!timer)
      timer = setTimeout(() => {
        timer = undefined;
        publish();
      }, 220);
  }
  function cancel() {
    active = false;
    clearTimeout(timer);
    terminate();
  }
  function finish(reason: RunResult["reason"]) {
    if (!active || output.rows[0].length < Math.max(2, start + 1)) return;
    cancel();
    const final = result();
    const size = final.snapshot.size;
    events.finish({
      ...final,
      reason,
      request: {
        ...request,
        form: { ...form, trials: String(size) },
      },
    });
  }
  const terminate = startPool(request, start, parallelism, {
    onProgress: (p) => {
      progress = p;
      refresh();
    },
    onBatch: (batch) => {
      const { take, stop } = tracker.ingest(batch, true);
      for (let j = 0; j < settings; j++) {
        for (let i = 0; i < take; i++) {
          const pair = batch[j][i];
          if (pair.coverage) delete pair.coverage;
          output.rows[j].push(pair);
          output.identical[j] &&= pair.a === pair.b;
        }
      }
      if (stop)
        finish(
          form.monitor.automatic && !tracker.snapshot().autoReady
            ? "missing"
            : "precision",
        );
      else refresh();
    },
    onDone: () =>
      finish(
        form.monitor.automatic
          ? tracker.snapshot().missing || tracker.snapshot().coverage?.truncated
            ? "missing"
            : "safety"
          : "limit",
      ),
    onError: (message) => {
      if (!active) return;
      cancel();
      events.fail(message);
    },
  });
  publish();
  return { cancel, keep: () => finish("manual") };
}
