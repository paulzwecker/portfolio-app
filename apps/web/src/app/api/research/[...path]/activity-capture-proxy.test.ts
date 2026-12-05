import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const portfolio = "00000000-0000-4000-8000-000000000001";
const record = "00000000-0000-4000-8000-000000000002";
const path = ["portfolios", portfolio, "activity-captures"];
const draft = {
  source_sha256: "a".repeat(64),
  account_label: "Example",
  kind: "DEPOSIT",
  booking_date: "2026-10-10",
  currency: "EUR",
  amount: "12.30",
};
const review = {
  draft: { ...draft, amount: "12.3", broker_reference: null },
  listing: null,
  review_sha256: "b".repeat(64),
  cash_effect: "12.3",
  quantity_effect: null,
};
const receipt = {
  ...review,
  id: record,
  portfolio_id: portfolio,
  approved_at: "2026-10-11T12:00:00Z",
};
const preview = { ...review, existing_id: null, possible_duplicate_id: null };
const approve = { draft, expected_review_sha256: review.review_sha256 };
const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });
const request = (path: string[], query = "") =>
  new Request("http://localhost/api/research/" + path.join("/") + query);
const post = (path: string[], body: unknown, origin = "http://localhost") =>
  POST(
    new Request(request(path), {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    ctx(path),
  );
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:8000");
});
it("refuses image or OCR text in a draft and enforces the same-origin gate", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(
    (await post([...path, "preview"], { ...draft, ocr_text: "private" }))
      .status,
  ).toBe(422);
  expect((await post(path, { ...approve, screenshot: "private" })).status).toBe(
    422,
  );
  expect((await post(path, approve, "https://outside.invalid")).status).toBe(
    403,
  );
  expect(fetch).not.toHaveBeenCalled();
});
it("checks all reviewed draft fields, the approval digest and portfolio on responses", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const [response, body, parts, status] of [
    [preview, draft, [...path, "preview"], 200],
    [
      preview,
      { ...draft, balance_snapshot_id: portfolio },
      [...path, "preview"],
      503,
    ],
    [
      { ...preview, existing_id: record },
      { ...draft, balance_snapshot_id: portfolio },
      [...path, "preview"],
      200,
    ],
    [
      { ...preview, existing_id: record },
      { ...draft, balance_snapshot_id: portfolio, amount: "99" },
      [...path, "preview"],
      503,
    ],
    [
      { ...preview, draft: { ...review.draft, source_method: "SCREENSHOT" } },
      draft,
      [...path, "preview"],
      200,
    ],
    [
      { ...preview, draft: { ...review.draft, source_method: "MANUAL" } },
      { ...draft, source_method: "MANUAL" },
      [...path, "preview"],
      200,
    ],
    [preview, { ...draft, source_method: "MANUAL" }, [...path, "preview"], 503],
    [
      { ...preview, draft: { ...draft, currency: "DKK" } },
      draft,
      [...path, "preview"],
      503,
    ],
    [receipt, approve, path, 200],
    [{ ...receipt, review_sha256: "c".repeat(64) }, approve, path, 503],
    [{ ...receipt, portfolio_id: record }, approve, path, 503],
  ] as const) {
    fetch.mockResolvedValueOnce(Response.json(response));
    expect((await post([...parts], body)).status).toBe(status);
  }
});
it("reads bounded pages and exact receipts only within their portfolio", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await GET(request(path, "?limit=101"), ctx(path))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(
    Response.json({ items: [receipt], has_more: false }),
  );
  expect(
    (await GET(request(path, "?offset=30&limit=10"), ctx(path))).status,
  ).toBe(200);
  expect(fetch.mock.calls[0][0].searchParams.get("offset")).toBe("30");
  fetch.mockResolvedValueOnce(Response.json({ ...receipt, id: portfolio }));
  expect(
    (await GET(request([...path, record]), ctx([...path, record]))).status,
  ).toBe(503);
  fetch.mockResolvedValueOnce(Response.json(receipt));
  expect(
    (await GET(request([...path, record]), ctx([...path, record]))).status,
  ).toBe(200);
  expect((await post([...path, record], approve)).status).toBe(404);
});
