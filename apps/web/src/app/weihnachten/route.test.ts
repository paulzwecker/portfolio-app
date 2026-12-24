import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { expect, it, vi } from "vitest";
import { GET, POST } from "./route";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));

const origin = "https://hub.example";
const phrase = "test only + ü!";
function submit(password: string, from = origin) {
  return POST(
    new Request(origin + "/weihnachten", {
      method: "POST",
      headers: { origin: from, host: "hub.example" },
      body: new URLSearchParams({ password }),
    }),
  );
}

function fixture() {
  const salt = randomBytes(16),
    key = randomBytes(32),
    iv = randomBytes(12);
  const verifier = scryptSync(phrase, salt, 32, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
  vi.stubEnv(
    "WEIHNACHTEN_SECRET",
    [salt, verifier, key].map((buf) => buf.toString("hex")).join(":"),
  );
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([
    cipher.update(gzipSync("private fixture")),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

it("only serves the neutral gate on GET and fails closed before touching the archive", async () => {
  vi.stubEnv("WEIHNACHTEN_SECRET", undefined);
  const response = GET();
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("x-robots-tag")).toContain("noindex");
  const text = await response.text();
  expect(text).toContain('type="password"');
  expect(text).not.toMatch(
    /<img|<script|base64,|<audio|private fixture|<dialog/,
  );
  expect((await submit(phrase)).status).toBe(503);
  expect((await submit(phrase, "https://other.example")).status).toBe(403);
  expect(readFile).not.toHaveBeenCalled();
});

it(
  "requires a correct password on every visit and authenticated archive contents",
  { timeout: 30000 },
  async () => {
    const data = fixture();
    const refused = await submit("incorrect");
    expect(refused.status).toBe(401);
    expect(await refused.text()).not.toContain("incorrect");
    expect(readFile).not.toHaveBeenCalled();
    vi.mocked(readFile).mockResolvedValueOnce(data);
    const game = await submit(phrase);
    expect(game.status).toBe(200);
    expect(game.headers.has("set-cookie")).toBe(false);
    expect(game.headers.get("cache-control")).toContain("no-store");
    expect(await game.text()).toBe("private fixture");
    expect(await GET().text()).not.toContain("private fixture");
    data[28] ^= 1;
    vi.mocked(readFile).mockResolvedValueOnce(data);
    expect((await submit(phrase)).status).toBe(503);
  },
);
