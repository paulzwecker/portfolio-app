import {
  evaluateSensitivity,
  type SensitivityReply,
  type SensitivityTask,
} from "./sensitivity-study";

const send = (message: SensitivityReply) => self.postMessage(message);

self.onmessage = ({ data }: MessageEvent<SensitivityTask>) => {
  try {
    const results = evaluateSensitivity(data, (completed) =>
      send({ completed }),
    );
    send({ results });
  } catch (e) {
    send({
      error: e instanceof Error ? e.message : "Check the plan and try again.",
    });
  }
};
