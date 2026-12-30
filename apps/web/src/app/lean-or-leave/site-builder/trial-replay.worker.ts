import type { TrialPair, Replay } from "./monte-carlo-engine";
import { replayPair } from "./monte-carlo-engine";
import { trialSeed } from "./monte-carlo-inputs";
import { parseForm, type MonteRequest } from "./monte-carlo";

export type ReplayTask = {
  request: MonteRequest;
  selected: number;
  index: number;
  pair: TrialPair;
};
export type ReplayReply = { replay: Replay } | { error: string };

self.onmessage = ({ data }: MessageEvent<ReplayTask>) => {
  try {
    const {
      request: { input, period, form },
      selected,
      index,
      pair,
    } = data;
    const { gaps, first, count } = parseForm(form);
    if (
      !Object.hasOwn(gaps, selected) ||
      index >= (form.monitor.automatic ? Number(form.trials) : count) ||
      trialSeed(first, index) !== pair.seed
    )
      throw Error("The trial is outside this experiment. Select another run.");
    const replay = replayPair(
      input,
      period,
      gaps[selected],
      form.choices,
      form.inputs,
      pair,
    );
    self.postMessage({ replay } satisfies ReplayReply);
  } catch (error) {
    self.postMessage({
      error:
        error instanceof Error
          ? error.message
          : "Could not reconstruct this trial.",
    } satisfies ReplayReply);
  }
};
