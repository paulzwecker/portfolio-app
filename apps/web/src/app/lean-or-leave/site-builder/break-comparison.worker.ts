import {
  compareBreaks,
  type BreakRequest,
  type BreakReply,
} from "./break-comparison";

const send = (reply: BreakReply) => self.postMessage(reply);

self.onmessage = ({ data }: MessageEvent<BreakRequest>) => {
  try {
    send({ results: compareBreaks(data, (running) => send({ running })) });
  } catch (e) {
    send({
      error: e instanceof Error ? e.message : "Break comparison failed.",
    });
  }
};
