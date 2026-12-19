import { beforeEach, expect, it, vi } from "vitest";
import type { Analysis } from "@/components/features/plants/types";
import { POST } from "./route";

const analyze = vi.fn<typeof fetch>();
const submitted = JSON.stringify({ image: "private photo" });
const analysis: Analysis = {
  species: "Fensterblatt",
  confidence: "medium",
  observation: "Gelbliche Blattränder.",
  concern: "watch",
  action: "Prüfe die Erde.",
  water_days: 5,
  feed_days: null,
  reason: "Die Erde wirkt noch feucht.",
};

function request(headers: Record<string, string> = {}, body = submitted) {
  return new Request("https://localhost/api/plants/analyze", {
    method: "POST",
    body,
    headers: {
      host: "app.example",
      origin: "https://app.example",
      authorization: "Basic " + btoa("user:test"),
      "content-type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("WEB_ACCESS_USERNAME", "user");
  vi.stubEnv("WEB_ACCESS_PASSWORD", "test");
  vi.stubEnv("API_BASE_URL", "https://api.example/");
  vi.stubEnv("API_ACCESS_TOKEN", "test-token");
  vi.stubGlobal("fetch", analyze.mockReset());
});

it("forwards a same-origin upload only to the protected endpoint without browser credentials", async () => {
  analyze.mockResolvedValueOnce(Response.json(analysis));
  const result = await POST(request({ cookie: "local" }));
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(await result.json()).toEqual(analysis);
  const [url, options] = analyze.mock.calls[0];
  expect(String(url)).toBe("https://api.example/v1/plants/analyze");
  expect(options).toEqual({
    method: "POST",
    body: submitted,
    headers: {
      "Content-Type": "application/json",
      "X-API-Access-Token": "test-token",
    },
    cache: "no-store",
    redirect: "error",
    signal: expect.any(AbortSignal),
  });
});

it("requires workspace credentials, matching origin, HTTPS backend and API token", async () => {
  expect((await POST(request({ authorization: "" }))).status).toBe(401);
  for (const origin of [
    "",
    "null",
    "https://other.example",
    "http://app.example",
  ]) {
    expect((await POST(request({ origin }))).status).toBe(403);
  }
  vi.stubEnv("API_BASE_URL", "http://api.example/");
  expect((await POST(request())).status).toBe(503);
  vi.stubEnv("API_BASE_URL", "https://api.example/");
  vi.stubEnv("API_ACCESS_TOKEN", "");
  expect((await POST(request())).status).toBe(503);
  expect(analyze).not.toHaveBeenCalled();
});

it("rejects malformed, non-JSON and oversized uploads even with a false length", async () => {
  expect((await POST(request({ "content-type": "text/plain" }))).status).toBe(
    415,
  );
  expect((await POST(request({}, "{invalid"))).status).toBe(400);
  const oversized = request(
    { "content-length": "2" },
    JSON.stringify("ü".repeat(1_050_000)),
  );
  expect((await POST(oversized)).status).toBe(413);
  expect(analyze).not.toHaveBeenCalled();
});

it("hides private details in backend, connection and validation failures", async () => {
  analyze
    .mockResolvedValueOnce(
      Response.json({ detail: submitted }, { status: 422 }),
    )
    .mockRejectedValueOnce(new Error(submitted))
    .mockResolvedValueOnce(new Response(submitted))
    .mockResolvedValueOnce(Response.json("x".repeat(17_000)));
  for (const status of [422, 502, 502, 502]) {
    const result = await POST(request());
    expect(result.status).toBe(status);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(await result.text()).not.toContain("private photo");
  }
});

it("only passes bounded analysis fields to the browser", async () => {
  for (const fields of [
    { species: null },
    { confidence: "certain" },
    { action: "" },
    { observation: "x".repeat(501) },
    { concern: "other" },
    { water_days: 0 },
    { feed_days: 6 },
    { feed_days: 7.5 },
    { reason: undefined },
    { image: submitted },
  ]) {
    analyze.mockResolvedValueOnce(Response.json({ ...analysis, ...fields }));
    expect((await POST(request())).status).toBe(502);
  }
});
