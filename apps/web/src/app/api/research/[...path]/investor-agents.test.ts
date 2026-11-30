import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const subject = "11111111-1111-4111-8111-111111111111";
const otherSubject = "22222222-2222-4222-8222-222222222222";
const origin = "https://workspace.example";
const routes = [
  {
    path: ["financial-models", subject, "agents", "market-expectations"],
    agent: "MARKET_EXPECTATIONS",
  },
  {
    path: ["portfolios", subject, "agents", "shared-exposures"],
    agent: "SHARED_EXPOSURES",
  },
];

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("API_BASE_URL", "https://api.example");
  vi.stubEnv("WEB_ACCESS_USERNAME", "");
  vi.stubEnv("WEB_ACCESS_PASSWORD", "");
  vi.stubEnv("API_ACCESS_TOKEN", "fixture-app");
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "fixture-reviewer");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each(routes)(
  "reads the scoped $agent history and rejects a different subject",
  async ({ path, agent }) => {
    const context = { params: Promise.resolve({ path }) };
    const req = new Request(`${origin}/api/research/${path.join("/")}`);
    const empty = {
      agent,
      subject_id: subject,
      disposition: null,
      latest: null,
      previous: null,
      history: [],
    };
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(Response.json(empty))
      .mockResolvedValueOnce(
        Response.json({ ...empty, subject_id: otherSubject }),
      );
    vi.stubGlobal("fetch", upstream);
    expect(await (await GET(req, context)).json()).toEqual(empty);
    const headers = new Headers(upstream.mock.calls[0][1].headers);
    expect(headers.get("X-API-Access-Token")).toBe("fixture-app");
    expect(headers.has("X-Model-Proposal-Token")).toBe(false);
    expect((await GET(req, context)).status).toBe(503);
  },
);

it.each(routes)(
  "requires a same-origin authorized $agent start and a bounded request",
  async ({ path }) => {
    const context = { params: Promise.resolve({ path }) };
    const url = `${origin}/api/research/${path.join("/")}`;
    const request = (body: object, from = origin) =>
      new Request(url, {
        method: "POST",
        headers: {
          origin: from,
          "X-Model-Proposal-Token": "untrusted-client-input",
        },
        body: JSON.stringify(body),
      });
    const upstream = vi
      .fn()
      .mockResolvedValue(
        Response.json({ detail: "Unknown subject" }, { status: 404 }),
      );
    vi.stubGlobal("fetch", upstream);
    expect(
      (await POST(request({}, "https://other.example"), context)).status,
    ).toBe(403);
    expect(
      (await POST(request({ subject_id: otherSubject }), context)).status,
    ).toBe(422);
    vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
    expect((await POST(request({}), context)).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
    vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "fixture-reviewer");
    expect((await POST(request({}), context)).status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(
      new Headers(upstream.mock.calls[0][1].headers).get(
        "X-Model-Proposal-Token",
      ),
    ).toBe("fixture-reviewer");
  },
);

it("rejects a market run for another model even when the envelope identifies the requested one", async () => {
  const { path, agent } = routes[0];
  const context = { params: Promise.resolve({ path }) };
  const req = new Request(`${origin}/api/research/${path.join("/")}`);
  const summary = {
    id: otherSubject,
    completed_at: "2026-10-10T12:00:00Z",
    input_fingerprint: "1".repeat(64),
    trigger: "INPUT_CHANGE",
  };
  const result = {
    company_id: subject,
    model_id: subject,
    listing_id: subject,
    revision_id: null,
    model_name: "Synthetic model",
    model_type: "SOURCE_SCENARIO_V1",
    currency: "EUR",
    methodology: null,
    required_return: null,
    market_price: null,
    accepted_return: null,
    return_basis: null,
    status: "UNAVAILABLE",
    reason: "No accepted revision.",
    drivers: [],
    evidence: [],
  };
  const receipt = (model_id: string) => ({
    agent,
    subject_id: subject,
    disposition: null,
    previous: null,
    history: [summary],
    latest: { ...summary, result: { ...result, model_id } },
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(receipt(subject)))
      .mockResolvedValueOnce(Response.json(receipt(otherSubject))),
  );
  expect((await GET(req, context)).status).toBe(200);
  expect((await GET(req, context)).status).toBe(503);
});
