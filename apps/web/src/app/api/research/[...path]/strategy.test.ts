import { progressMedia, readAgentReply } from "@/lib/agent-progress";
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
it("limits discussion to reviewer POSTs and validates the portfolio, draft and edit anchors", async () => {
  const context = { params: Promise.resolve({ path: [...path, "discuss"] }) };
  const endpoint = url + "/discuss";
  const submit = (stream = false) =>
    POST(
      new Request(endpoint, {
        method: "POST",
        headers: stream ? { Accept: progressMedia } : {},
        body: JSON.stringify({
          base_version: 1,
          draft_version: 7,
          mode: "suggest",
          markdown: "Review risk.",
        }),
      }),
      context,
    );
  const reply = {
    portfolio_id,
    base_version: 1,
    draft_version: 7,
    reply: "Clarify the trigger.",
    edits: [{ before: "risk", after: "risk every quarter" }],
  };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(reply));
  vi.stubGlobal("fetch", fetch);
  expect((await GET(new Request(endpoint), context)).ok).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  expect((await submit()).ok).toBe(true);
  expect(fetch.mock.calls[0][1].headers["X-Model-Proposal-Token"]).toBe("test");
  for (const bad of [
    { draft_version: 6 },
    { base_version: 0 },
    { portfolio_id: "other" },
    { edits: [{ before: "wrong", after: "new" }] },
  ]) {
    fetch.mockResolvedValueOnce(Response.json({ ...reply, ...bad }));
    expect((await submit()).ok).toBe(false);
  }
  const framed = (data: unknown, status = 200) =>
    new Response(
      JSON.stringify({ event: "generating", debug: "private" }) +
        "\n" +
        JSON.stringify({ event: "result", status, data }) +
        "\n",
      { headers: { "Content-Type": progressMedia } },
    );
  fetch.mockResolvedValueOnce(framed(reply));
  const events: string[] = [];
  const stream = await submit(true);
  expect(fetch.mock.calls.at(-1)?.[1].headers.Accept).toBe(progressMedia);
  expect(await stream.clone().text()).not.toContain("private");
  const result = await readAgentReply(stream, (e) => events.push(e));
  expect(await result.json()).toEqual(reply);
  expect(events).toEqual(["generating"]);
  for (const [data, status, expected] of [
    [{ ...reply, portfolio_id: "private" }, 200, 503],
    [{ detail: "private" }, 409, 409],
    [{ detail: "private" }, 504, 504],
  ] as const) {
    fetch.mockResolvedValueOnce(framed(data, status));
    const failure = await readAgentReply(await submit(true), () => {});
    expect(failure.status).toBe(expected);
    expect(await failure.text()).not.toContain("private");
  }
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
  expect((await submit()).status).toBe(503);
});
it("binds document suggestions to the reviewer, company, section and revision", async () => {
  const company_id = portfolio_id;
  const route = ["companies", company_id, "documents", "discuss"];
  const ctx = { params: Promise.resolve({ path: route }) };
  const endpoint = "http://localhost/api/research/" + route.join("/");
  const fields = {
    base_id: "10000000-0000-4000-8000-000000000003",
    base_version: 3,
    draft_version: 5,
    section: "Thesis breakers",
    document: "Company thesis",
  };
  const submit = () =>
    POST(
      new Request(endpoint, {
        method: "POST",
        body: JSON.stringify({
          ...fields,
          markdown: "Risk",
          mode: "suggest",
          context: "",
          question: "Explain",
          limit: 4000,
        }),
      }),
      ctx,
    );
  const reply = {
    company_id,
    ...fields,
    reply: "Consider retention.",
    edits: [{ before: "Risk", after: "Retention risk" }],
  };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(reply));
  vi.stubGlobal("fetch", fetch);
  expect((await GET(new Request(endpoint), ctx)).ok).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  expect((await submit()).ok).toBe(true);
  expect(fetch.mock.calls[0][1].headers["X-Model-Proposal-Token"]).toBe("test");
  for (const bad of [
    { company_id: "other" },
    { section: "Other" },
    { document: "Other" },
    { base_id: null },
    { draft_version: 2 },
  ]) {
    fetch.mockResolvedValueOnce(Response.json({ ...reply, ...bad }));
    expect((await submit()).ok).toBe(false);
  }
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
  expect((await submit()).status).toBe(503);
});

it("binds figure reads to the selected company, listing and archive cutoff", async () => {
  const listing_id = "10000000-0000-4000-8000-000000000002";
  const revision_id = "10000000-0000-4000-8000-000000000003";
  const segments = ["companies", portfolio_id, "paper-data", listing_id];
  const endpoint = "http://localhost/api/research/" + segments.join("/");
  const ctx = { params: Promise.resolve({ path: segments }) };
  const get = (query = "") => GET(new Request(endpoint + query), ctx);
  const packet = {
    company_id: portfolio_id,
    listing_id,
    revision_id: null,
    series: [],
    models: [],
  };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(packet));
  vi.stubGlobal("fetch", fetch);
  expect((await get()).ok).toBe(true);
  expect((await get("?revision_id=invalid")).ok).toBe(false);
  expect(
    (await get("?revision_id=" + revision_id + "&revision_id=" + revision_id))
      .ok,
  ).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  for (const change of [
    { company_id: listing_id },
    { listing_id: portfolio_id },
    { revision_id: null },
  ]) {
    fetch.mockResolvedValueOnce(
      Response.json({ ...packet, revision_id, ...change }),
    );
    expect((await get("?revision_id=" + revision_id)).ok).toBe(false);
  }
  fetch.mockResolvedValueOnce(Response.json({ ...packet, revision_id }));
  expect((await get("?revision_id=" + revision_id)).ok).toBe(true);
  expect(String(fetch.mock.calls.at(-1)?.[0])).toContain(
    "revision_id=" + revision_id,
  );
});
