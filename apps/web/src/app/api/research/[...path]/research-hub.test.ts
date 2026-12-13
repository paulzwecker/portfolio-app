import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const id = "10000000-0000-4000-8000-000000000033";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it.each([
  {
    endpoint: "portfolios/" + id + "/assumption-reviews",
    data: { portfolio_id: id, items: [] },
    review: true,
  },
  {
    endpoint: "portfolios/" + id + "/assumption-history",
    data: { portfolio_id: id, threads: [] },
    review: true,
  },
  {
    endpoint: "portfolios/" + id + "/earnings-calendar/2026-11",
    data: { month: "2026-11", portfolio_id: id, events: [] },
    review: false,
  },
  {
    endpoint: "universe/earnings-calendar/2026-11",
    data: { month: "2026-11", portfolio_id: null, events: [] },
    review: false,
  },
])(
  "restricts $endpoint to its exact read scope",
  async ({ endpoint, data, review }) => {
    vi.stubEnv("API_BASE_URL", "https://api.example");
    vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "server-reviewer");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json(data))
      .mockResolvedValueOnce(
        Response.json({
          ...data,
          portfolio_id: "10000000-0000-4000-8000-000000000044",
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    const url = "https://app.example/api/research/" + endpoint;
    const ctx = { params: Promise.resolve({ path: endpoint.split("/") }) };
    expect((await POST(new Request(url, { method: "POST" }), ctx)).status).toBe(
      404,
    );
    expect((await GET(new Request(url + "?portfolio=other"), ctx)).status).toBe(
      400,
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(await (await GET(new Request(url), ctx)).json()).toEqual(data);
    expect(
      new Headers(fetcher.mock.calls[0][1].headers).get(
        "X-Model-Proposal-Token",
      ),
    ).toBe(review ? "server-reviewer" : null);
    expect((await GET(new Request(url), ctx)).status).toBe(503);
  },
);
