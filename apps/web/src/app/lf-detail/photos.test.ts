import { expect, it } from "vitest";
import { makeDraft } from "./photos";

it("keeps the recipient fixed and round-trips UTF-8 and binary photos in an unsent local draft", async () => {
  const text = "Grüße aus München\nBcc: other@example.org";
  const bytes = new Uint8Array(8888).fill(200);
  const image = new File([bytes], "private.jpg\r\nBcc: leak", {
    type: "image/jpeg",
  });
  const result = await makeDraft(text, [image]);
  expect(result.type).toBe("message/rfc822");
  const raw = await result.text();
  expect(raw).toContain("X-Unsent: 1\r\nTo: info@lf-detail.de\r\n");
  expect(raw).not.toMatch(/Bcc|private/);
  expect(raw).toContain('filename="Fahrzeug-1.jpg"');
  expect(raw.split("\r\n").every((line) => line.length <= 76)).toBe(true);
  const [, message, attachment, end] = raw.split("--LF-Detail-Anfrage");
  expect(end).toBe("--\r\n");
  expect(Buffer.from(message.split("\r\n\r\n")[1], "base64").toString()).toBe(
    text.replace("\n", "\r\n"),
  );
  expect(Buffer.from(attachment.split("\r\n\r\n")[1], "base64")).toEqual(
    Buffer.from(bytes),
  );
});

it("limits accepted types, total size and number of photos", async () => {
  const jpg = new File(["sample"], "car.jpg", { type: "image/jpeg" });
  const big = new File([new Uint8Array(10_000_000)], "car.jpg", {
    type: "image/jpeg",
  });
  for (const files of [
    [],
    [new File(["url"], "car.svg", { type: "image/svg+xml" })],
    [jpg, big],
    [jpg, jpg, jpg, jpg],
  ]) {
    await expect(makeDraft("Text", files)).rejects.toThrow("10 MB");
  }
});
