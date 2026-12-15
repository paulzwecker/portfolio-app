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
  await expect(history.getByRole("cell", { name: "48.25 EUR" })).toBeVisible();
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
  await expect(
    history.getByRole("cell", { name: "0.5 EUR", exact: true }),
  ).toBeVisible();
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
    .getByRole("button", { name: "Filter Type", exact: true })
    .click();
  const filter = page.getByRole("dialog", { name: "Filter Type" });
  await filter.getByRole("checkbox", { name: "Interest", exact: true }).check();
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(
    history.getByRole("button", { name: /Inspect Buy/ }),
  ).toHaveCount(0);
  await history.getByRole("button", { name: /Inspect Interest/ }).click();
  await expect(
    history.getByRole("cell", { name: "+1.25 EUR", exact: true }),
  ).toBeVisible();
  await expect(history.getByText("Export row", { exact: true })).toBeVisible();
});

test("the history tab filters and sorts across the complete booking history", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const id = overview.portfolio.id;
  const listing = ledgerAnchor.listings[0];
  const base = `**/api/research/portfolios/${id}`;
  const version = "a".repeat(64);
  const recent = Array.from({ length: 100 }, (_, i) => ({
    id: `30000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    portfolio_id: id,
    source: "CAPTURE",
    revision: 0,
    version_sha256: version,
    listing: null,
    cash_effect: i === 0 ? "-0.12" : "30",
    quantity_effect: null,
    draft: {
      source_sha256: version,
      source_method: "MANUAL",
      kind: i === 0 ? "FEE" : "DEPOSIT",
      account_label: "Synthetic cash",
      booking_date: "2026-11-25",
      amount: i === 0 ? "0.12" : "30",
      currency: i === 1 ? "USD" : "EUR",
    },
  }));
  const older = {
    id: "30000000-0000-4000-8000-000000000101",
    portfolio_id: id,
    source: "PARQET_EXPORT",
    revision: 0,
    version_sha256: version,
    listing,
    cash_effect: "-42.75",
    quantity_effect: "2",
    effective_at: "2026-10-01T10:30:00Z",
    draft: {
      export_row: 1,
      kind: "BUY",
      booking_date: "2026-10-01",
      listing_id: listing.listing_id,
      currency: "EUR",
      isin: "ZZ0000000001",
      gross_cash: "40",
      price: "20",
      quantity: "2",
      fees: "0.75",
      taxes: "2",
    },
  };
  const offsets: number[] = [];
  let reachedOlder = false;
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(base + "/overview", (r) => r.fulfill({ json: overview }));
  await page.route(base + "/gain-history", (r) =>
    r.fulfill({ status: 404, json: {} }),
  );
  await page.route(base + "/transactions?**", (r) => {
    const params = new URL(r.request().url()).searchParams;
    expect(params.get("limit")).toBe("100");
    const offset = Number(params.get("offset"));
    offsets.push(offset);
    if (offset > 0) reachedOlder = true;
    return r.fulfill({
      json: {
        items: offset === 0 ? recent : [older],
        has_more: offset === 0,
        history_sha256: (reachedOlder ? "c" : "b").repeat(64),
      },
    });
  });

  await page.goto(`/portfolio/overview?portfolio=${id}`);
  const tabs = page.getByRole("navigation", { name: "Portfolio sections" });
  const tab = tabs.getByRole("link", {
    name: "Transaction history",
    exact: true,
  });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(
    new RegExp(`/portfolio/overview\\?portfolio=${id}#portfolio-transactions$`),
  );

  const table = page.getByRole("table", {
    name: "Portfolio transaction history",
  });
  await expect(table.getByRole("columnheader")).toHaveCount(6);
  await expect.poll(() => offsets.slice(-4)).toEqual([0, 100, 0, 100]);
  await table.getByRole("button", { name: "Sort by Fees" }).click();
  await expect(table.getByRole("row").nth(1)).toContainText(listing.ticker);
  await expect(
    table.getByRole("cell", { name: "0.12 EUR", exact: true }),
  ).toHaveCount(1);
  await expect(
    table.getByRole("cell", { name: "−0.12 EUR", exact: true }),
  ).toBeVisible();
  await expect(table.locator("time")).toHaveAttribute(
    "datetime",
    older.effective_at,
  );

  await table.getByRole("button", { name: "Filter Fees" }).click();
  const fees = page.getByRole("dialog", { name: "Filter Fees" });
  await expect(
    fees.getByRole("spinbutton", { name: "Minimum" }),
  ).toBeDisabled();
  await fees.getByLabel("Booking currency").selectOption("EUR");
  await fees.getByRole("spinbutton", { name: "Minimum" }).fill("0.5");
  await fees.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 101 matches" }),
  ).toBeVisible();
  await expect(
    table.getByRole("cell", { name: "−42.75 EUR", exact: true }),
  ).toBeVisible();
  await expect(
    table.getByRole("cell", { name: "40 EUR", exact: true }),
  ).toHaveCount(0);
  await expect(
    table.getByRole("cell", { name: "0.75 EUR", exact: true }),
  ).toBeVisible();
  await expect(
    table.getByRole("cell", { name: "2 EUR", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reset all filters" }).click();

  await table
    .getByRole("button", { name: "Filter Cash effect", exact: true })
    .click();
  const cash = page.getByRole("dialog", { name: "Filter Cash effect" });
  await cash.getByLabel("Booking currency").selectOption("USD");
  await cash.getByRole("spinbutton", { name: "Minimum" }).fill("30");
  await cash.getByRole("button", { name: "Done" }).click();
  await expect(
    table.getByRole("cell", { name: "+30.00 USD", exact: true }),
  ).toBeVisible();
  await expect(
    table.getByRole("cell", { name: "+30.00 EUR", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Reset all filters" }).click();

  await table
    .getByRole("button", { name: "Filter Booking date", exact: true })
    .click();
  const time = page.getByRole("dialog", { name: "Filter Booking date" });
  await time.getByLabel("Through").fill("2026-10-15");
  await time.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 101 matches" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Choose columns" }).click();
  const columns = page.getByRole("dialog", { name: "Visible columns" });
  await columns
    .getByRole("checkbox", { name: "Currency", exact: true })
    .check();
  await columns
    .getByRole("checkbox", { name: "Gross amount", exact: true })
    .check();
  await columns.getByRole("button", { name: "Done" }).click();
  await expect(
    table.getByRole("cell", { name: "40 EUR", exact: true }),
  ).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveCount(8);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test("a manual deposit draft survives History and Back without submitting", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const id = overview.portfolio.id;
  const writes: string[] = [];
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(`**/api/research/portfolios/${id}/**`, (r) => {
    if (r.request().method() !== "GET") writes.push(r.request().url());
    const url = new URL(r.request().url());
    return r.fulfill({
      json: url.pathname.endsWith("/overview")
        ? overview
        : { items: [], has_more: false, history_sha256: "a".repeat(64) },
    });
  });
  await page.goto(`/portfolio/activity?portfolio=${id}`);
  const kind = page.getByLabel("Activity type");
  const amount = page.getByLabel("Cash amount", { exact: true });
  await kind.selectOption("DEPOSIT");
  await amount.fill("123.45");
  await page.getByRole("link", { name: "View history" }).click();
  await expect(
    page.getByRole("heading", { name: "Transaction history" }),
  ).toBeVisible();
  await page.goBack();
  await expect(kind).toHaveValue("DEPOSIT");
  await expect(amount).toHaveValue("123.45");
  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(kind).toHaveValue("BUY");
  await page.reload();
  await expect(kind).toHaveValue("BUY");
  expect(writes).toEqual([]);
});
