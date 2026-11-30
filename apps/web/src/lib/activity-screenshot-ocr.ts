export const activityScreenshotAccept = "image/png,image/jpeg";

const maxBytes = 10 * 1024 * 1024;

function screenshotDimensions(bytes: DataView): [number, number] | undefined {
  if (
    bytes.byteLength >= 24 &&
    bytes.getUint32(0) === 0x89504e47 &&
    bytes.getUint32(4) === 0x0d0a1a0a &&
    bytes.getUint32(8) === 13 &&
    bytes.getUint32(12) === 0x49484452
  ) {
    return [bytes.getUint32(16), bytes.getUint32(20)];
  }
  if (bytes.byteLength < 4 || bytes.getUint16(0) !== 0xffd8) return;
  // JPEG dimensions follow the start-of-frame marker, after optional metadata.
  let offset = 2;
  while (offset + 3 < bytes.byteLength && bytes.getUint8(offset++) === 0xff) {
    const marker = bytes.getUint8(offset++);
    if (marker === 0xff) {
      offset--;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return;
    const length = bytes.getUint16(offset);
    if (length < 2 || offset + length > bytes.byteLength) return;
    if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8) {
      return [bytes.getUint16(offset + 5), bytes.getUint16(offset + 3)];
    }
    offset += length;
  }
}

export async function validateActivityScreenshot(file: File) {
  if (file.size > maxBytes) {
    throw new Error(
      "Choose a screenshot under 10 MB or crop it to one transaction.",
    );
  }
  const bytes = new DataView(await file.arrayBuffer());
  const size = screenshotDimensions(bytes);
  if (
    !size ||
    !size[0] ||
    !size[1] ||
    (file.type && !["image/png", "image/jpeg"].includes(file.type))
  ) {
    throw new Error("Choose a PNG or JPEG screenshot.");
  }
  if (size[0] * size[1] > 12_500_000 || Math.max(...size) > 6500) {
    throw new Error("Crop the image to one transaction before reading it.");
  }
}

type ActivityOcrOptions = {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
};

type ActivityOcrResult = { text: string; confidence: number };

export async function recognizeActivityScreenshot(
  file: File,
  { signal, onProgress }: ActivityOcrOptions = {},
): Promise<ActivityOcrResult> {
  const cancelled = () => new DOMException("Reading cancelled.", "AbortError");
  if (signal?.aborted) throw cancelled();
  await validateActivityScreenshot(file);
  if (signal?.aborted) throw cancelled();

  const worker = new Worker("/activity-ocr/recognize.js");
  let timer: ReturnType<typeof setTimeout>;
  let abort: (() => void) | undefined;
  try {
    return await new Promise<ActivityOcrResult>((resolve, reject) => {
      const failed = () =>
        reject(
          new Error(
            "The screenshot could not be read. Try a clearer crop or enter its details.",
          ),
        );
      abort = () => reject(cancelled());
      signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(failed, 120_000);
      worker.onerror = failed;
      worker.onmessageerror = failed;
      worker.onmessage = ({ data }) => {
        if (typeof data?.progress === "number") {
          onProgress?.(data.progress);
        } else if (
          typeof data?.text === "string" &&
          Number.isFinite(data.confidence)
        ) {
          resolve({ text: data.text, confidence: data.confidence });
        } else {
          failed();
        }
      };
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
    clearTimeout(timer!);
    if (abort) signal?.removeEventListener("abort", abort);
  }
}
