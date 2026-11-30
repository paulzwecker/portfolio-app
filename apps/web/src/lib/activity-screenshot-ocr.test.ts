import { afterEach, describe, expect, it, vi } from "vitest";
import {
  recognizeActivityScreenshot,
  validateActivityScreenshot,
} from "./activity-screenshot-ocr";

function pngHeader(width: number, height: number) {
  const view = new DataView(new ArrayBuffer(24));
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, height].forEach((value, i) =>
    view.setUint32(i * 4, value),
  );
  return new File([view.buffer], "activity.png", { type: "image/png" });
}

afterEach(() => vi.unstubAllGlobals());

describe("reading a broker screenshot", () => {
  it("checks pixel dimensions before starting an image decoder", async () => {
    await expect(
      validateActivityScreenshot(pngHeader(1080, 2400)),
    ).resolves.toBeUndefined();
    await expect(
      validateActivityScreenshot(pngHeader(6000, 6000)),
    ).rejects.toThrow("Crop");
    await expect(
      validateActivityScreenshot(pngHeader(1, 20000)),
    ).rejects.toThrow("Crop");
  });

  it("rejects a renamed document and truncated JPEG metadata", async () => {
    const renamed = new File(
      ["<svg xmlns='http://www.w3.org/2000/svg'/>"],
      "receipt.png",
      { type: "image/png" },
    );
    await expect(validateActivityScreenshot(renamed)).rejects.toThrow(
      "PNG or JPEG",
    );
    const truncated = new File(
      [Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff)],
      "receipt.jpg",
    );
    await expect(validateActivityScreenshot(truncated)).rejects.toThrow(
      "PNG or JPEG",
    );
  });

  it("accepts a progressive JPEG after its metadata segment", async () => {
    const header = Uint8Array.of(
      0xff,
      0xd8,
      0xff,
      0xe1,
      0,
      4,
      1,
      2,
      0xff,
      0xc2,
      0,
      8,
      8,
      1,
      0,
      2,
      0,
      1,
    );
    await expect(
      validateActivityScreenshot(new File([header], "example.jpg")),
    ).resolves.toBeUndefined();
  });

  it("terminates a loading worker on cancellation", async () => {
    const controller = new AbortController();
    const terminate = vi.fn();
    vi.stubGlobal(
      "Worker",
      class {
        terminate = terminate;
        postMessage() {
          controller.abort();
        }
      },
    );
    await expect(
      recognizeActivityScreenshot(pngHeader(600, 400), {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(terminate).toHaveBeenCalledOnce();
  });
});
