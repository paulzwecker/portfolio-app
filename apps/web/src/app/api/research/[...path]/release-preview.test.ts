import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const id = "00000000-0000-4000-8000-000000000001";
const draft = "00000000-0000-4000-8000-000000000002";
const path = ["portfolios", id, "earnings-inbox", "drafts", draft, "preview"];
const payload = {
  draft_id: draft,
  impact: null,
  uncertainty: "Check the audited report.",
  digest: "a".repeat(64),
  revision_ids: [],
  items: [
    {
      revision: 2,
      source: "https://www.sec.gov/Archives/test",
      listing: "NASDAQ:BKNG",
      conclusion: "RETAIN",
      driver: "revenue_growth",
      accepted_value: "8%",
      comparable_period: "Annual",
      rationale: "Guidance reiterated.",
      passage: "Unchanged annual outlook.",
    },
  ],
};
function request() {
  return POST(
    new Request("http://localhost/api/research/" + path.join("/"), {
      method: "POST",
      body: JSON.stringify({ snapshot_id: id }),
    }),
    { params: Promise.resolve({ path }) },
  );
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("requires reviewer credentials and binds release preview to the selected draft", async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:8000");
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await request()).status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "test-reviewer");
  fetch.mockResolvedValueOnce(Response.json(payload));
  expect((await request()).status).toBe(200);
  expect(fetch.mock.calls[0][1].headers["X-Model-Proposal-Token"]).toBe(
    "test-reviewer",
  );
  fetch.mockResolvedValueOnce(Response.json({ ...payload, draft_id: id }));
  expect((await request()).status).toBe(503);
  fetch.mockResolvedValueOnce(
    Response.json({
      ...payload,
      items: [{ ...payload.items[0], conclusion: "CHANGE" }],
    }),
  );
  expect((await request()).status).toBe(503);
});
