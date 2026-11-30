import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const company = "00000000-0000-4000-8000-000000000001";
const model = "00000000-0000-4000-8000-000000000002";
const listing = "00000000-0000-4000-8000-000000000003";
const capture = "00000000-0000-4000-8000-000000000004";
const revision = "00000000-0000-4000-8000-000000000005";
const path = ["companies", company, "earnings-expectations"];
const scope = {
  model_id: model,
  listing_id: listing,
  revision_id: revision,
  reporting_period_end: "2027-03-31",
  expected_release_date: "2027-04-30",
  release_source_url: "https://issuer.example/calendar",
};
const gap = {
  metric: "Revenue",
  kind: "ANALYST_CONSENSUS",
  fiscal_period: "Q1 2027",
  period_end: "2027-03-31",
  source_url: "https://issuer.example/calendar",
  reason: "No comparable figure at this source.",
};
const request = { ...scope, evidence_ids: [], gaps: [gap] };
const frozen = {
  ...scope,
  gaps: [gap],
  observations: [],
  context_actuals: [],
  assumptions: [],
  id: capture,
  company_id: company,
  captured_at: "2027-02-01T00:00:00Z",
  model_type: "UFCF_DCF_10Y_FADE",
  year_one_anchor: null,
};
const ctx = (parts: string[]) => ({ params: Promise.resolve({ path: parts }) });
const call = (parts: string[], query = "") =>
  new Request("http://localhost/api/research/" + parts.join("/") + query);

describe("earnings expectations proxy", () => {
  beforeEach(() => {
    vi.stubEnv("API_BASE_URL", "http://127.0.0.1:8000");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
    vi.stubEnv("WEB_ACCESS_USERNAME", "");
    vi.stubEnv("WEB_ACCESS_PASSWORD", "");
  });
  it("keeps list identity and dates bound while dropping unrelated query strings", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json([frozen]));
    vi.stubGlobal("fetch", fetch);
    const response = await GET(
      call(path, `?model_id=${model}&listing_id=${listing}&extra=omit`),
      ctx(path),
    );
    expect(response.status).toBe(200);
    expect(fetch.mock.calls[0][0].searchParams.toString()).toBe(
      `model_id=${model}&listing_id=${listing}`,
    );
    fetch.mockResolvedValue(
      Response.json([{ ...frozen, listing_id: company }]),
    );
    expect(
      (
        await GET(
          call(path, `?model_id=${model}&listing_id=${listing}`),
          ctx(path),
        )
      ).status,
    ).toBe(503);
  });
  it("rejects missing or duplicated scoped identities locally", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const q of [
      "",
      `?model_id=${model}&listing_id=${listing}&listing_id=${company}`,
    ]) {
      expect((await GET(call(path, q), ctx(path))).status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it("writes only with reviewer credentials and verifies receipt revision", async () => {
    const fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(Response.json(frozen)));
    vi.stubGlobal("fetch", fetch);
    const post = () =>
      POST(
        new Request(call(path), {
          method: "POST",
          headers: { origin: "http://localhost" },
          body: JSON.stringify(request),
        }),
        ctx(path),
      );
    expect((await post()).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "synthetic-reviewer");
    expect((await post()).status).toBe(200);
    expect(fetch.mock.calls[0][1].headers["X-Model-Proposal-Token"]).toBe(
      "synthetic-reviewer",
    );
    fetch.mockResolvedValue(
      Response.json({
        ...frozen,
        release_source_url: "https://issuer.example/other",
      }),
    );
    expect((await post()).status).toBe(503);
    fetch.mockResolvedValue(Response.json({ ...frozen, revision_id: listing }));
    expect((await post()).status).toBe(503);
  });
  it("allows source comparisons as reads and rejects direct writes", async () => {
    const p = [
      "financial-models",
      model,
      "expectations",
      capture,
      "comparisons",
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([])));
    expect((await GET(call(p), ctx(p))).status).toBe(200);
    expect(
      (await POST(new Request(call(p), { method: "POST" }), ctx(p))).status,
    ).toBe(404);
  });
  it("requires a valid decision before forwarding and never forwards an acceptance action", async () => {
    const p = [...path, capture, "decisions"];
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "synthetic-reviewer");
    const res = await POST(
      new Request(call(p), {
        method: "POST",
        body: JSON.stringify({ outcome: "ACCEPT" }),
      }),
      ctx(p),
    );
    expect(res.status).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
  });
});
