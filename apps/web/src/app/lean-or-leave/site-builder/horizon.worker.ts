import { compareHorizon, type HorizonInput, type YearMessage } from "./horizon";

function send(message: YearMessage) {
  self.postMessage(message);
}

self.onmessage = (event: MessageEvent<HorizonInput>) => {
  try {
    send({
      result: compareHorizon(event.data, 52, () => send({ comparing: true })),
    });
  } catch (e) {
    send({
      error: e instanceof Error ? e.message : "Jahresvergleich fehlgeschlagen.",
    });
  }
};
