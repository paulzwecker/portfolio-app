import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const id = "11111111-1111-4111-8111-111111111111";
const path = ["financial-models", id, "narrative"];
const context = { params: Promise.resolve({ path }) };
const url = "https://app.example/api/research/" + path.join("/");
const projection = {
  model_id: id,
  company_id: id,
  listing_id: id,
  security_id: id,
  revision_id: id,
  assumptions: [],
  conditions: [],
};

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("API_BASE_URL", "https://api.example");
  vi.stubEnv("WEB_ACCESS_USERNAME", "");
  vi.stubEnv("WEB_ACCESS_PASSWORD", "");
  vi.stubEnv("API_ACCESS_TOKEN", "test-app");
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "test-reviewer");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function reviewRequest(streamKey: string) {
  return new Request(url, {
    method: "POST",
    headers: {
      origin: "https://app.example",
      "X-Model-Proposal-Token": "untrusted",
    },
    body: JSON.stringify({ stream_key: streamKey }),
  });
}
it("reads the exact model without sending the reviewer credential", async () => {
  const mock = vi.fn().mockResolvedValue(Response.json(projection));
  vi.stubGlobal("fetch", mock);
  expect((await GET(new Request(url), context)).status).toBe(200);
  const headers = new Headers(mock.mock.calls[0][1].headers);
  expect(headers.get("X-API-Access-Token")).toBe("test-app");
  expect(headers.has("X-Model-Proposal-Token")).toBe(false);
});
it("binds the review to its model and sends only the configured reviewer credential", async () => {
  const mock = vi
    .fn()
    .mockResolvedValue(
      Response.json({ detail: "Revision changed" }, { status: 409 }),
    );
  vi.stubGlobal("fetch", mock);
  expect(
    (await POST(reviewRequest("model-narrative:other:claim"), context)).status,
  ).toBe(422);
  expect(mock).not.toHaveBeenCalled();
  expect(
    (await POST(reviewRequest("model-narrative:" + id + ":claim"), context))
      .status,
  ).toBe(409);
  expect(mock).toHaveBeenCalledTimes(1);
  const headers = new Headers(mock.mock.calls[0][1].headers);
  expect(headers.get("X-API-Access-Token")).toBe("test-app");
  expect(headers.get("X-Model-Proposal-Token")).toBe("test-reviewer");
});
it("refuses publication when reviewer access is missing", async () => {
  vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "");
  const mock = vi.fn();
  vi.stubGlobal("fetch", mock);
  expect(
    (await POST(reviewRequest("model-narrative:" + id + ":claim"), context))
      .status,
  ).toBe(503);
  expect(mock).not.toHaveBeenCalled();
});
