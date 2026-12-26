import { createDecipheriv, scrypt, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { gate } from "./gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function html(content: string, status = 200, unlocked = false) {
  const sources = unlocked
    ? "script-src 'unsafe-inline'; media-src data:; font-src data:; form-action 'none'"
    : "form-action 'self'";
  return new Response(content, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; " +
        sources,
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Referrer-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
}

// No cookie, URL token or workspace session ever grants access on a fresh visit.
export function GET() {
  return html(gate());
}

function reject(status: number) {
  return html(gate(status), status);
}

// Bound the number of costly checks per client on each warm instance.
const attempts = new Map<string, { count: number; until: number }>();
function limited(request: Request) {
  const ip = process.env.VERCEL
    ? (request.headers.get("x-real-ip") ?? "unknown")
    : "local";
  const now = Date.now();
  let bucket = attempts.get(ip);
  if (!bucket || bucket.until <= now) {
    for (const [id, entry] of attempts)
      if (entry.until <= now) attempts.delete(id);
    if (attempts.size >= 2048) return true;
    bucket = { count: 0, until: now + 60_000 };
    attempts.set(ip, bucket);
  }
  return ++bucket.count > 8;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (
    !origin ||
    !URL.canParse(origin) ||
    new URL(origin).host !== request.headers.get("host") ||
    (process.env.VERCEL && new URL(origin).protocol !== "https:") ||
    (request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin"
  )
    return reject(403);
  if (
    request.headers.get("content-type")?.split(";")[0] !==
    "application/x-www-form-urlencoded"
  )
    return reject(415);
  if (Number(request.headers.get("content-length")) > 2048) return reject(413);
  const config = process.env.WEIHNACHTEN_SECRET;
  if (!config || !/^[a-f0-9]{32}:[a-f0-9]{64}:[a-f0-9]{64}$/.test(config))
    return reject(503);
  const password = new URLSearchParams(await request.text()).get("password");
  if (!password || password.length > 256) return reject(400);
  if (limited(request)) return reject(429);
  const [salt, verifier, key] = config
    .split(":")
    .map((x) => Buffer.from(x, "hex"));
  try {
    const hash = await new Promise<Buffer>((resolve, fail) =>
      scrypt(
        password,
        salt,
        32,
        { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
        (error, result) => (error ? fail(error) : resolve(result)),
      ),
    );
    if (!timingSafeEqual(hash, verifier)) return reject(401);
    // AES-GCM envelope: 12-byte nonce, 16-byte tag, then encrypted gzip data.
    const file = await readFile(
      join(process.cwd(), "src/app/weihnachten/game.bin"),
    );
    const decipher = createDecipheriv("aes-256-gcm", key, file.subarray(0, 12));
    decipher.setAuthTag(file.subarray(12, 28));
    const game = gunzipSync(
      Buffer.concat([decipher.update(file.subarray(28)), decipher.final()]),
    );
    return html(game.toString("utf8"), 200, true);
  } catch {
    return reject(503);
  }
}
