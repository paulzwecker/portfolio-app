/* global importScripts, Tesseract */
// The outer worker owns the engine's lifetime, including model loading. Cancelling
// the capture also stops its nested recognition worker before any result is saved.
self.onmessage = async ({ data: file }) => {
  const assets = new URL("vendor/", self.location.href).href;
  try {
    importScripts(assets + "tesseract.min.js");
    const worker = await Tesseract.createWorker(
      ["deu", "eng"],
      Tesseract.OEM.LSTM_ONLY,
      {
        workerPath: assets + "worker.min.js",
        workerBlobURL: false,
        corePath: assets,
        langPath: assets,
        logger(message) {
          if (message.status === "recognizing text") {
            self.postMessage({ progress: message.progress });
          }
        },
        errorHandler() {
          self.postMessage({ failed: true });
        },
      },
    );
    const { data } = await worker.recognize(file);
    self.postMessage({ text: data.text, confidence: data.confidence });
  } catch {
    self.postMessage({ failed: true });
  }
};
