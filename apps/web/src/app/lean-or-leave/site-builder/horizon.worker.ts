import {
  compareHorizon,
  type HorizonRequest,
  type HorizonMessage,
} from "./horizon";

function send(message: HorizonMessage) {
  self.postMessage(message);
}

self.onmessage = (event: MessageEvent<HorizonRequest>) => {
  try {
    send({
      result: compareHorizon(event.data.input, event.data.period, () =>
        send({ comparing: true }),
      ),
    });
  } catch (e) {
    send({
      error: e instanceof Error ? e.message : "Comparison failed.",
    });
  }
};
