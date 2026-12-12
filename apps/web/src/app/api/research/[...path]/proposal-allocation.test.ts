import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const id = "10000000-0000-4000-8000-000000000033";
const path = ["model-revision-proposals", id, "allocation"];
const context = { params: Promise.resolve({ path }) };
const url = "https://app.example/api/research/" + path.join("/");
const result = {
  proposal_id: id,
  portfolio_id: "10000000-0000-4000-8000-000000000011",
  company_id: "10000000-0000-4000-8000-000000000012",
  valuation_listing_id: "10000000-0000-4000-8000-000000000013",
  accepted_revision_id: "10000000-0000-4000-8000-000000000014",
  checked_at: "2026-10-16T12:00:00Z",
  market_session: "2026-10-15",
  pace: "NORMAL_EXIT",
  current_weight: "0.02",
  target_weight: "0",
  gap: "-0.02",
  reason: "Explicit exit target.",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("checks only the recorded proposal with the server reviewer identity", async () => {
  vi.stubEnv("API_BASE_URL", "https://api.example");
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "server-reviewer");
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(
      Response.json({ ...result, proposal_id: result.company_id }),
    )
    .mockResolvedValueOnce(Response.json({ ...result, target_weight: null }));
  vi.stubGlobal("fetch", fetcher);
  expect(
    (await GET(new Request(url + "?portfolio_id=" + id), context)).status,
  ).toBe(400);
  expect(
    (await POST(new Request(url, { method: "POST" }), context)).status,
  ).toBe(404);
  expect(fetcher).not.toHaveBeenCalled();
  const response = await GET(
    new Request(url, { headers: { "X-Model-Proposal-Token": "untrusted" } }),
    context,
  );
  expect(await response.json()).toEqual(result);
  expect(
    new Headers(fetcher.mock.calls[0][1].headers).get("X-Model-Proposal-Token"),
  ).toBe("server-reviewer");
  expect((await GET(new Request(url), context)).status).toBe(503);
  expect((await GET(new Request(url), context)).status).toBe(503);
});
