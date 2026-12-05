import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const pid = "10000000-0000-4000-8000-000000000001";
const tid = "20000000-0000-4000-8000-000000000002";
const base = ["portfolios", pid, "transactions"];
const item = [...base, tid],
  edit = [...item, "corrections"],
  preview = [...edit, "preview"];
const original = {
  kind: "DEPOSIT",
  booking_date: "2026-11-25",
  currency: "EUR",
  account_label: "Synthetic",
  source_sha256: "a".repeat(64),
  source_method: "MANUAL",
  amount: "25.00",
};
const draft = { ...original, kind: "WITHDRAWAL" };
const version = "b".repeat(64);
const reason = "Broker statement shows a withdrawal";
const input = { expected_version_sha256: version, draft };
const approval = { ...input, reason, expected_review_sha256: "d".repeat(64) };
const amended = {
  id: tid,
  portfolio_id: pid,
  source: "CAPTURE",
  draft,
  listing: null,
  cash_effect: "-25",
  quantity_effect: null,
  revision: 1,
  version_sha256: "c".repeat(64),
};
const detail = {
  ...amended,
  original,
  revisions: [
    { revision: 1, recorded_at: "2026-11-30T12:15:00Z", draft, reason },
  ],
};
const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });
function request(path: string[], query = "") {
  return new Request("http://localhost/api/research/" + path.join("/") + query);
}
function post(path: string[], body: unknown) {
  return POST(
    new Request(request(path), {
      method: "POST",
      headers: { origin: "http://localhost" },
      body: JSON.stringify(body),
    }),
    ctx(path),
  );
}
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:8000");
});

it("accepts imported account interest and immutable export rows at their scoped endpoints", async () => {
  const draft = {
    export_row: 17,
    kind: "INTEREST",
    booking_date: "2026-01-21",
    currency: "EUR",
    isin: null,
    listing_id: null,
    gross_cash: "1.25",
    taxes: "0.1",
    fees: "0",
    quantity: null,
    price: null,
  };
  const row = {
    ...amended,
    source: "PARQET_EXPORT",
    revision: 0,
    draft,
    cash_effect: "1.15",
  };
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  fetch.mockResolvedValueOnce(Response.json({ items: [row], has_more: false }));
  expect((await GET(request(base, "?kind=INTEREST"), ctx(base))).status).toBe(
    200,
  );
  expect(fetch.mock.calls[0][0].searchParams.get("kind")).toBe("INTEREST");
  fetch.mockResolvedValueOnce(
    Response.json({ ...row, original: draft, revisions: [] }),
  );
  expect((await GET(request(item), ctx(item))).status).toBe(200);
  for (const invalid of [
    { ...row, revision: -1 },
    { ...row, draft: { ...draft, price: "8" } },
    { ...row, draft: { ...draft, kind: "BUY" } },
  ]) {
    fetch.mockResolvedValueOnce(
      Response.json({ items: [invalid], has_more: false }),
    );
    expect((await GET(request(base), ctx(base))).status).toBe(503);
  }
  fetch.mockResolvedValueOnce(
    Response.json({
      ...row,
      original: { ...draft, gross_cash: "3" },
      revisions: [],
    }),
  );
  expect((await GET(request(item), ctx(item))).status).toBe(503);
  expect((await post(edit, { ...input, draft, reason })).status).toBe(422);
  const updated = { ...draft, gross_cash: "2.50" };
  const reviewed = {
    draft: updated,
    cash_effect: "2.4",
    listing: null,
    quantity_effect: null,
    existing_id: null,
    possible_duplicate_id: null,
    review_sha256: "d".repeat(64),
  };
  fetch.mockResolvedValueOnce(Response.json(reviewed));
  expect((await post(preview, { ...input, draft: updated })).status).toBe(200);
  fetch.mockResolvedValueOnce(
    Response.json({ ...reviewed, draft: { ...updated, export_row: 18 } }),
  );
  expect((await post(preview, { ...input, draft: updated })).status).toBe(503);
  fetch.mockResolvedValueOnce(
    Response.json({
      ...row,
      original: draft,
      draft: updated,
      cash_effect: "2.4",
      revision: 1,
      version_sha256: "f".repeat(64),
      revisions: [
        {
          revision: 1,
          recorded_at: "2026-02-01T10:00:00Z",
          reason,
          draft: updated,
        },
      ],
    }),
  );
  expect((await post(edit, { ...approval, draft: updated })).status).toBe(200);
});
it("only permits scoped read filters and versioned, reviewed correction requests", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const query of [
    "?offset=-1",
    "?kind=DELETE",
    "?limit=1&limit=2",
    "?company_id=wrong",
  ])
    expect((await GET(request(base, query), ctx(base))).status).toBe(400);
  expect(
    (await POST(new Request(request(item), { method: "POST" }), ctx(item)))
      .status,
  ).toBe(404);
  expect((await GET(request(edit), ctx(edit))).status).toBe(404);
  expect((await post(edit, { draft, reason })).status).toBe(422);
  expect((await post(edit, { ...input, reason, origin: "other" })).status).toBe(
    422,
  );
  expect(
    (
      await post(preview, {
        ...input,
        draft: { ...draft, screenshot: "denied" },
      })
    ).status,
  ).toBe(422);
  expect((await post(edit, { ...input, reason })).status).toBe(422);
  expect(
    (await post(edit, { ...approval, expected_review_sha256: "invalid" }))
      .status,
  ).toBe(422);
  const imported = {
    kind: "DIVIDEND",
    booking_date: "2026-11-25",
    listing_id: tid,
    currency: "EUR",
    amount: "4.50",
    quantity: null,
  };
  expect((await post(edit, { ...approval, draft: imported })).status).toBe(422);
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(
    Response.json({ items: [amended], has_more: false }),
  );
  expect(
    (await GET(request(base, "?kind=WITHDRAWAL&offset=0&limit=10"), ctx(base)))
      .status,
  ).toBe(200);
  expect(fetch.mock.calls[0][0].searchParams.get("kind")).toBe("WITHDRAWAL");
});
it("checks each record and revision against the requested portfolio, identity and submitted draft", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const [result, path] of [
    [{ items: [{ ...amended, portfolio_id: tid }], has_more: false }, base],
    [{ ...detail, id: pid }, item],
    [{ ...detail, revisions: [] }, item],
  ] as const) {
    fetch.mockResolvedValueOnce(Response.json(result));
    expect((await GET(request([...path]), ctx([...path]))).status).toBe(503);
  }
  for (const [result, expected] of [
    [detail, 200],
    [{ ...detail, version_sha256: version }, 503],
    [
      { ...detail, revisions: [{ ...detail.revisions[0], draft: original }] },
      503,
    ],
    [{ ...detail, portfolio_id: tid }, 503],
  ] as const) {
    fetch.mockResolvedValueOnce(Response.json(result));
    expect((await post(edit, approval)).status).toBe(expected);
  }
  fetch.mockResolvedValueOnce(
    Response.json({
      review_sha256: "d".repeat(64),
      draft,
      listing: null,
      cash_effect: "-25",
      quantity_effect: null,
      existing_id: null,
      possible_duplicate_id: null,
    }),
  );
  expect((await post(preview, input)).status).toBe(200);
  fetch.mockResolvedValueOnce(
    Response.json({ detail: "private broker account" }, { status: 409 }),
  );
  const conflict = await post(edit, approval);
  expect(conflict.status).toBe(409);
  expect(await conflict.text()).not.toContain("private broker account");
  fetch.mockResolvedValueOnce(
    Response.json(
      {
        detail: "This broker reference already belongs to another transaction",
      },
      { status: 409 },
    ),
  );
  expect(await (await post(edit, approval)).json()).toMatchObject({
    code: "DUPLICATE",
  });
});
