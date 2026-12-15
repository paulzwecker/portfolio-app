import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";
const portfolio_id = "10000000-0000-4000-8000-000000000001";
const path = ["portfolios", portfolio_id, "strategy"];
const context = { params: Promise.resolve({ path }) };
const url = "http://localhost/api/research/" + path.join("/");
const rules = {
  horizon_years: 10,
  annual_return_pct: "12",
  screening: "sales",
  quality: "quality",
  durability: "moat",
  valuation: "valuation",
  pipeline: "pipeline",
  risk: "risk",
  sizing: "sizing",
};
const revision = {
  portfolio_id,
  rules,
  version: 1,
  recorded_at: "2026-12-15T00:00:00Z",
  reason: "First",
};
const request = () =>
  new Request(url, {
    method: "POST",
    body: JSON.stringify({ base_version: 0, reason: "First", rules }),
  });
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:8000");
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "test");
  vi.stubEnv("API_ACCESS_TOKEN", "");
});
it("requires a reviewer and checks the requested portfolio on both methods", async () => {
  const fetch = vi
    .fn()
    .mockImplementation(() =>
      Promise.resolve(Response.json({ portfolio_id, revisions: [revision] })),
    );
  vi.stubGlobal("fetch", fetch);
  expect((await GET(new Request(url), context)).status).toBe(200);
  expect((await POST(request(), context)).status).toBe(200);
  expect(fetch.mock.calls[1][1].headers["X-Model-Proposal-Token"]).toBe("test");
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
  expect((await POST(request(), context)).status).toBe(503);
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("rejects foreign, incomplete or misordered strategy history", async () => {
  for (const bad of [
    { ...revision, portfolio_id: "other" },
    { ...revision, rules: { ...rules, quality: "" } },
    { ...revision, version: 2 },
  ]) {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(Response.json({ portfolio_id, revisions: [bad] })),
    );
    expect((await GET(new Request(url), context)).ok).toBe(false);
  }
});
it("keeps stale edit conflicts without passing upstream details to the browser", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(Response.json({ detail: "private" }, { status: 409 })),
  );
  const response = await POST(request(), context);
  expect(response.status).toBe(409);
  expect(await response.text()).not.toContain("private");
});
