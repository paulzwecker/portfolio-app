import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("binds a source preview to the reviewed model, base and server reviewer", async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("API_BASE_URL", "https://api.example");
  vi.stubEnv("WEB_ACCESS_USERNAME", "");
  vi.stubEnv("WEB_ACCESS_PASSWORD", "");
  vi.stubEnv("API_ACCESS_TOKEN", "fixture-app");
  const model = "11111111-1111-4111-8111-111111111111";
  const base = "22222222-2222-4222-8222-222222222222";
  const path = [
    "canonical-financial-models",
    model,
    "source-scenarios",
    "revisions",
    "preview",
  ];
  const origin = "https://workspace.example";
  const url = origin + "/api/research/" + path.join("/");
  const context = { params: Promise.resolve({ path }) };
  const request = (from = origin) =>
    new Request(url, {
      method: "POST",
      headers: { origin: from, "X-Model-Proposal-Token": "client" },
      body: JSON.stringify({ base_revision_id: base, changes: {} }),
    });
  const impact = {
    weighted_fv: "101",
    bear_fv: "60",
    base_fv: "100",
    bull_fv: "144",
    expected_cash_flow_irr: null,
  };
  const response = {
    model_id: model,
    base_revision_id: base,
    revision_number: 1,
    preview_id: "a".repeat(64),
    accepted: impact,
    proposed: impact,
    drivers: {
      "BASE.revenue_growth.1": {
        scenario: "BASE",
        field: "revenue_growth",
        year: 1,
        percent: "10",
      },
    },
    price: null,
    price_at: null,
    price_status: "NO_DATA",
    replaces_imported_cagr: false,
  };
  const upstream = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...response, model_id: base }))
    .mockResolvedValueOnce(
      Response.json({ ...response, base_revision_id: model }),
    )
    .mockResolvedValueOnce(Response.json(response));
  vi.stubGlobal("fetch", upstream);
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
  expect((await GET(new Request(url), context)).ok).toBe(false);
  expect((await POST(request("https://other.example"), context)).status).toBe(
    403,
  );
  expect((await POST(request(), context)).status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "server-reviewer");
  expect((await POST(request(), context)).status).toBe(503);
  expect((await POST(request(), context)).status).toBe(503);
  expect((await POST(request(), context)).status).toBe(200);
  expect(
    new Headers(upstream.mock.calls[0][1].headers).get(
      "X-Model-Proposal-Token",
    ),
  ).toBe("server-reviewer");
});
