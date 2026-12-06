import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const portfolio = "11111111-1111-4111-8111-111111111111";
const run = "22222222-2222-4222-8222-222222222222";
const company = "33333333-3333-4333-8333-333333333333";
const challenge = "44444444-4444-4444-8444-444444444444";
const source = "https://workspace.example";
const base = ["portfolios", portfolio, "execution-challenges"];
const url = `${source}/api/research/${base.join("/")}`;
const question = "Which quarters use the new retention definition?";
const date = "2026-10-15T20:00:00Z";
const queued = {
  id: challenge,
  portfolio_id: portfolio,
  run_id: run,
  company_id: company,
  company_name: "Meridian Payments",
  ticker: "T01",
  question,
  status: "QUEUED",
  created_at: date,
  completed_at: null,
  error_message: null,
  market_session: "2026-10-15",
  original_pace: "BUILD",
  original_rationale: "Valuation permits a measured build.",
  attempts: 0,
  retryable: false,
  result: null,
  decision: null,
};
const context = (path = base) => ({ params: Promise.resolve({ path }) });
const post = (body: object, origin = source, target = url) =>
  new Request(target, {
    method: "POST",
    headers: { origin, "X-Model-Proposal-Token": "client-supplied" },
    body: JSON.stringify(body),
  });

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

it("relays a scoped list and rejects duplicate filters and cross-scope data", async () => {
  const list = { items: [queued], enabled: true, acceptance_enabled: false };
  const upstream = vi
    .fn()
    .mockResolvedValueOnce(Response.json(list))
    .mockResolvedValueOnce(
      Response.json({ ...list, items: [{ ...queued, portfolio_id: company }] }),
    )
    .mockResolvedValueOnce(
      Response.json({ ...list, items: [{ ...queued, run_id: company }] }),
    );
  vi.stubGlobal("fetch", upstream);
  expect(
    (
      await GET(
        new Request(`${url}?run_id=${run}&run_id=${company}`),
        context(),
      )
    ).status,
  ).toBe(400);
  expect((await GET(new Request(`${url}?unscoped=1`), context())).status).toBe(
    400,
  );
  expect(upstream).not.toHaveBeenCalled();
  expect(
    await (
      await GET(new Request(`${url}?challenge_id=${challenge}`), context())
    ).json(),
  ).toEqual(list);
  expect(
    new Headers(upstream.mock.calls[0][1].headers).has(
      "X-Model-Proposal-Token",
    ),
  ).toBe(false);
  expect((await GET(new Request(url), context())).status).toBe(503);
  expect(
    (await GET(new Request(`${url}?run_id=${run}`), context())).status,
  ).toBe(503);
});

it("requires a same-origin reviewer and binds the saved record to the submitted question", async () => {
  const body = { run_id: run, company_id: company, question };
  const upstream = vi
    .fn()
    .mockResolvedValueOnce(Response.json(queued))
    .mockResolvedValueOnce(
      Response.json({ ...queued, question: "An unrelated challenge." }),
    );
  vi.stubGlobal("fetch", upstream);
  expect(
    (await POST(post(body, "https://elsewhere.example"), context())).status,
  ).toBe(403);
  expect(
    (await POST(post({ ...body, question: "short" }), context())).status,
  ).toBe(422);
  expect(
    (await POST(post({ ...body, portfolio_id: portfolio }), context())).status,
  ).toBe(422);
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
  expect((await POST(post(body), context())).status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "fixture-reviewer");
  expect(await (await POST(post(body), context())).json()).toEqual(queued);
  expect(
    new Headers(upstream.mock.calls[0][1].headers).get(
      "X-Model-Proposal-Token",
    ),
  ).toBe("fixture-reviewer");
  expect((await POST(post(body), context())).status).toBe(503);
});

it("exposes only the exact decision route and reports a stale proposal", async () => {
  const target = `${url}/${challenge}/decision`;
  const params = context([...base, challenge, "decision"]);
  const upstream = vi
    .fn()
    .mockResolvedValue(Response.json({ detail: "private" }, { status: 409 }));
  vi.stubGlobal("fetch", upstream);
  expect((await GET(new Request(target), params)).status).toBe(404);
  expect(
    (
      await POST(
        post({ action: "ACCEPT", note: "x".repeat(501) }, source, target),
        params,
      )
    ).status,
  ).toBe(422);
  expect(
    (
      await POST(
        post(
          { action: "ACCEPT", statement: "Unreviewed replacement" },
          source,
          target,
        ),
        params,
      )
    ).status,
  ).toBe(422);
  expect(upstream).not.toHaveBeenCalled();
  const response = await POST(
    post({ action: "REJECT" }, source, target),
    params,
  );
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({
    detail:
      "The thesis, evidence or decision changed. Open the latest recommendation and ask a new question.",
  });
});
