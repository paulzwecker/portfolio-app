import { expect, test } from "@playwright/test";
import { portfolioFixture } from "./fixtures/portfolio";
import type { ActivityDraft } from "../src/lib/activity-capture-contracts";
import { ledgerAnchor } from "./fixtures/ledger";

test("inspect without writes and correct a historical deposit to a withdrawal", async ({
  page,
}) => {
  const { portfolio } = portfolioFixture();
  const base = "**/api/research/portfolios/" + portfolio.id;
  const id = "20000000-0000-4000-8000-000000000001";
  const original: ActivityDraft = {
    source_sha256: "a".repeat(64),
    source_method: "MANUAL",
    kind: "DEPOSIT",
    account_label: "Synthetic account",
    booking_date: "2026-11-25",
    amount: "48.25",
    currency: "EUR",
  };
  let draft = original;
  const saves: {
    draft: ActivityDraft;
    reason: string;
    expected_version_sha256: string;
    expected_review_sha256: string;
  }[] = [];
  const revision = () => saves.length;
  const row = () => ({
    portfolio_id: portfolio.id,
    id,
    source: "CAPTURE",
    revision: revision(),
    version_sha256: (revision() ? "c" : "b").repeat(64),
    draft,
    listing: null,
    cash_effect: revision() ? "-48.25" : "48.25",
    quantity_effect: null,
  });
  const detail = () => ({
    ...row(),
    original,
    revisions: saves.map((s, i) => ({
      draft: s.draft,
      reason: s.reason,
      revision: i + 1,
      recorded_at: "2026-12-01T10:00:00Z",
    })),
  });
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [portfolio] }),
  );
  await page.route(base + "/activity-captures**", (r) =>
    r.fulfill({ json: { items: [], has_more: false } }),
  );
  await page.route(base + "/ledger/anchor", (r) =>
    r.fulfill({ json: { ...ledgerAnchor, portfolio_id: portfolio.id } }),
  );
  await page.route(base + "/transactions**", (r) => {
    const req = r.request(),
      url = new URL(req.url());
    if (req.method() === "GET")
      return r.fulfill({
        json: url.pathname.endsWith("/" + id)
          ? detail()
          : { items: [row()], has_more: false },
      });
    const body = req.postDataJSON();
    if (url.pathname.endsWith("/corrections/preview"))
      return r.fulfill({
        json: {
          draft: body.draft,
          review_sha256: "d".repeat(64),
          listing: null,
          cash_effect: "-48.25",
          quantity_effect: null,
          existing_id: null,
          possible_duplicate_id: null,
        },
      });
    expect(url.pathname.endsWith("/" + id + "/corrections")).toBe(true);
    saves.push(body);
    draft = body.draft;
    return r.fulfill({ json: detail() });
  });
  await page.goto(
    "/portfolio/transactions?portfolio=" +
      portfolio.id +
      "#transaction-history",
  );
  const history = page.getByRole("region", { name: "Transaction history" });
  await expect(history.getByText("+48.25 EUR")).toBeVisible();
  await history.getByRole("button", { name: /^Inspect Cash deposit/ }).click();
  await expect(history.getByText("Synthetic account")).toBeVisible();
  expect(saves).toHaveLength(0);
  await history.getByRole("button", { name: "Edit transaction" }).click();
  await history
    .getByLabel("Reason for correction")
    .fill("Broker confirmed cash out");
  await history
    .getByRole("combobox", { name: "Activity type" })
    .selectOption("WITHDRAWAL");
  await history.getByLabel("Cash amount", { exact: true }).fill("48.25");
  await history.getByRole("button", { name: "Review changes" }).click();
  await expect(history.getByText("−48.25 EUR")).toBeVisible();
  expect(saves).toHaveLength(0);
  await history.getByRole("button", { name: "Save correction" }).click();
  await expect(
    history.getByText(/Correction saved · Revision 1/),
  ).toBeVisible();
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({
    expected_version_sha256: "b".repeat(64),
    expected_review_sha256: "d".repeat(64),
    reason: "Broker confirmed cash out",
    draft: {
      kind: "WITHDRAWAL",
      source_sha256: original.source_sha256,
      amount: "48.25",
    },
  });
  await history.getByText("Correction history · 1").click();
  await expect(history.getByText("Broker confirmed cash out")).toBeVisible();
  await history.getByText("Original transaction").click();
  await expect(
    history.locator("dd").filter({ hasText: /^Cash deposit$/ }),
  ).toBeVisible();
});

test("imported bookings preserve their identity and stop on a conflicting correction", async ({
  page,
}) => {
  const { portfolio } = portfolioFixture();
  const base = "**/api/research/portfolios/" + portfolio.id;
  const id = "20000000-0000-4000-8000-000000000002";
  const listing = ledgerAnchor.listings[0];
  const draft = {
    kind: "BUY",
    booking_date: "2026-10-01",
    listing_id: listing.listing_id,
    currency: "EUR",
    amount: "200.10",
    quantity: "2",
  };
  const row = {
    portfolio_id: portfolio.id,
    id,
    source: "IMPORTED",
    revision: 0,
    version_sha256: "a".repeat(64),
    draft,
    listing,
    cash_effect: "-200.10",
    quantity_effect: "2",
  };
  const writes: unknown[] = [];
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [portfolio] }),
  );
  await page.route(base + "/activity-captures**", (r) =>
    r.fulfill({ json: { items: [], has_more: false } }),
  );
  await page.route(base + "/transactions**", (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({
        json: new URL(r.request().url()).pathname.endsWith("/" + id)
          ? { ...row, original: draft, revisions: [] }
          : { items: [row], has_more: false },
      });
    writes.push(r.request().postDataJSON());
    return r.fulfill({ status: 409, json: { detail: "Conflict" } });
  });
  await page.goto("/portfolio/transactions?portfolio=" + portfolio.id);
  const history = page.getByRole("region", { name: "Transaction history" });
  await history.getByRole("button", { name: /^Inspect Buy/ }).click();
  await history.getByRole("button", { name: "Edit transaction" }).click();
  await history
    .getByLabel("Reason for correction")
    .fill("Correct settled cash");
  await history.getByLabel("Net cash amount · EUR").fill("210,35");
  await history.getByRole("button", { name: "Review changes" }).click();
  await expect(history.getByText("210.35 EUR")).toBeVisible();
  expect(writes).toHaveLength(0);
  await history.getByRole("button", { name: "Save correction" }).click();
  await expect(
    history.getByRole("button", { name: "Reload transaction" }),
  ).toBeVisible();
  expect(writes).toEqual([
    {
      expected_version_sha256: row.version_sha256,
      reason: "Correct settled cash",
      draft: { ...draft, amount: "210.35" },
    },
  ]);
  await history.getByRole("button", { name: "Reload transaction" }).click();
  await expect(
    history.getByRole("button", { name: "Edit transaction" }),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
});
test("correct a source-linked export booking and filter cash interest", async ({
  page,
}) => {
  const { portfolio } = portfolioFixture();
  const base = `**/api/research/portfolios/${portfolio.id}`;
  const id = "20000000-0000-4000-8000-000000000022";
  const buy = {
    portfolio_id: portfolio.id,
    id,
    revision: 0,
    version_sha256: "a".repeat(64),
    source: "PARQET_EXPORT",
    listing: null,
    draft: {
      export_row: 2,
      kind: "BUY",
      booking_date: "2026-10-01",
      currency: "EUR",
      isin: "ZZ0000000001",
      listing_id: null,
      gross_cash: "34",
      price: "17",
      quantity: "2",
      taxes: "0",
      fees: "0.5",
    },
    quantity_effect: "2",
    cash_effect: "-34.5",
  };
  const interest = {
    ...buy,
    id: "20000000-0000-4000-8000-000000000023",
    draft: {
      ...buy.draft,
      export_row: 3,
      kind: "INTEREST",
      isin: null,
      quantity: null,
      price: null,
      gross_cash: "1.25",
      fees: "0",
    },
    cash_effect: "1.25",
    quantity_effect: null,
  };
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [portfolio] }),
  );
  await page.route(base + "/activity-captures**", (r) =>
    r.fulfill({ json: { items: [], has_more: false } }),
  );
  let corrected: typeof buy.draft | null = null;
  await page.route(base + "/transactions**", (r) => {
    const url = new URL(r.request().url());
    const detail = () => ({
      ...buy,
      original: buy.draft,
      draft: corrected ?? buy.draft,
      cash_effect: corrected ? "-34.75" : buy.cash_effect,
      version_sha256: (corrected ? "b" : "a").repeat(64),
      revision: corrected ? 1 : 0,
      revisions: corrected
        ? [
            {
              revision: 1,
              reason: "Updated booking fees",
              recorded_at: "2026-12-01T10:00:00Z",
              draft: corrected,
            },
          ]
        : [],
    });
    if (r.request().method() === "POST") {
      const body = r.request().postDataJSON();
      expect(body.draft).toEqual({ ...buy.draft, fees: "0.75" });
      if (url.pathname.endsWith("/preview"))
        return r.fulfill({
          json: {
            draft: body.draft,
            review_sha256: "d".repeat(64),
            listing: null,
            cash_effect: "-34.75",
            quantity_effect: "2",
            existing_id: null,
            possible_duplicate_id: null,
          },
        });
      expect(body.expected_review_sha256).toBe("d".repeat(64));
      corrected = body.draft;
      return r.fulfill({ json: detail() });
    }
    const row = [buy, interest].find((b) => url.pathname.endsWith("/" + b.id));
    return r.fulfill({
      json: row
        ? row.id === buy.id
          ? detail()
          : { ...row, original: row.draft, revisions: [] }
        : {
            items:
              url.searchParams.get("kind") === "INTEREST"
                ? [interest]
                : [detail(), interest],
            has_more: false,
          },
    });
  });
  await page.goto("/portfolio/transactions?portfolio=" + portfolio.id);
  const history = page.getByRole("region", { name: "Transaction history" });
  await history
    .getByRole("button", { name: /Inspect Buy · ZZ0000000001/ })
    .click();
  await expect(history.getByText("Unit price")).toBeVisible();
  await expect(history.getByText("17 EUR")).toBeVisible();
  await expect(history.getByText("0.5 EUR")).toBeVisible();
  await history.getByRole("button", { name: "Edit transaction" }).click();
  await history
    .getByLabel("Reason for correction")
    .fill("Updated booking fees");
  await history.getByLabel("Fees · EUR", { exact: true }).fill("0.75");
  await history.getByRole("button", { name: "Review changes" }).click();
  await expect(history.getByText("−34.75 EUR")).toBeVisible();
  await history.getByRole("button", { name: "Save correction" }).click();
  await expect(
    history.getByText(/Correction saved · Revision 1/),
  ).toBeVisible();
  await history
    .getByRole("combobox", { name: "Filter by transaction type" })
    .selectOption("INTEREST");
  await expect(
    history.getByRole("button", { name: /Inspect Buy/ }),
  ).toHaveCount(0);
  await history.getByRole("button", { name: /Inspect Interest/ }).click();
  await expect(history.getByText("+1.25 EUR")).toBeVisible();
  await expect(history.getByText("Export row", { exact: true })).toBeVisible();
});
