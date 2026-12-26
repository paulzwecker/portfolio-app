import { prepareTrialSet } from "./monte-carlo-engine";
import { trialSeed } from "./monte-carlo-inputs";
import {
  parseForm,
  type MonteMessage,
  type MonteRequest,
  type MonteOutput,
} from "./monte-carlo";

const send = (message: MonteMessage) => self.postMessage(message);

// One disposable worker per series. Only complete, paired sets are published.
// Terminating the worker also interrupts a long year inside simulatePeriod.
self.onmessage = ({ data }: MessageEvent<MonteRequest>) => {
  let trial = "";
  try {
    const { input, period, form } = data;
    const { count, first, gaps } = parseForm(form);
    const result: MonteOutput = {
      rows: gaps.map(() => []),
      gaps,
      identical: gaps.map(() => true),
    };
    const simulate = prepareTrialSet(input, period, gaps, form.choices);
    const total = count * gaps.length;
    let lastUpdate = -Infinity;
    for (let i = 0; i < count; i++) {
      const seed = trialSeed(first, i);
      trial = "Trial " + (i + 1) + " · Seed " + seed + " · ";
      const pairs = simulate(form.inputs, seed, (settingsDone) => {
        const completedPairs = i * gaps.length + settingsDone;
        // A fast sweep can otherwise post up to 36,000 React updates.
        const now = performance.now();
        if (completedPairs < total && now - lastUpdate >= 150) {
          send({ completedPairs });
          lastUpdate = now;
        }
      });
      pairs.forEach((pair, j) => {
        result.rows[j].push(pair);
        result.identical[j] &&= pair.a === pair.b;
      });
    }
    send({ result });
  } catch (e) {
    send({
      error:
        trial +
        (e instanceof Error ? e.message : "Check the plan and try again."),
    });
  }
};
