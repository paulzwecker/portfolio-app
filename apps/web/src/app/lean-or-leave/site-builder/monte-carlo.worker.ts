import { coveragePlan } from "./input-coverage";
import { prepareTrialSet, type TrialPair } from "./monte-carlo-engine";
import { trialSeed } from "./monte-carlo-inputs";
import { parseForm, type MonteRequest } from "./monte-carlo";
import type { PoolReply, PoolTask } from "./monte-carlo-pool";

const send = (message: PoolReply) => self.postMessage(message);

// Compile the plans once in each worker. Later chunks only carry seed indices.
function prepare({ input, period, form }: MonteRequest) {
  const { first, gaps } = parseForm(form);
  const simulate = prepareTrialSet(input, period, gaps, form.choices);
  const coverage = form.monitor.automatic
    ? coveragePlan(input, form)
    : undefined;
  return { first, gaps, inputs: form.inputs, simulate, coverage };
}
let plan: ReturnType<typeof prepare> | undefined;
self.onmessage = ({ data }: MessageEvent<PoolTask>) => {
  let trial = "";
  let rows: TrialPair[][] = [];
  try {
    if (data.request) plan = prepare(data.request);
    if (!plan) throw Error("Start the experiment again.");
    const { first, gaps, inputs, simulate } = plan;
    const { count, start } = data;
    rows = gaps.map(() => []);
    const started = performance.now();
    let lastUpdate = started;
    for (let i = 0; i < count; i++) {
      const seed = trialSeed(first, start + i);
      trial = "Trial " + (start + i + 1) + " · Seed " + seed + " · ";
      const sample = plan.coverage?.collect();
      const pairs = simulate(
        inputs,
        seed,
        (done) => {
          const completedPairs = i * gaps.length + done;
          const now = performance.now();
          if (completedPairs < count * gaps.length && now - lastUpdate >= 120) {
            send({ completedPairs });
            lastUpdate = now;
          }
        },
        sample?.record,
      );
      sample?.finish(pairs);
      pairs.forEach((pair, j) => rows[j].push(pair));
    }
    send({ rows, elapsed: performance.now() - started });
  } catch (e) {
    send({
      rows,
      error:
        trial +
        (e instanceof Error ? e.message : "Check the plan and try again."),
    });
  }
};
