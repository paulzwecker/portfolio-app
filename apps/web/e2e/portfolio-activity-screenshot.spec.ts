import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type {
  ActivityApproval,
  ActivityDraft,
  ActivityReceipt,
} from "../src/lib/activity-capture-contracts";
import { ledgerAnchor } from "./fixtures/ledger";
import { portfolioFixture } from "./fixtures/portfolio";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/research/portfolios/*/transactions?*", (route) =>
    route.fulfill({ json: { items: [], has_more: false } }),
  );
});

// Draw an original receipt for each browser. The browser has to recognize real
// pixels, including the decimal point and the hyphen in the broker reference.
async function brokerScreenshot(page: Page, lines: string[], dark = false) {
  const encoded = await page.evaluate(
    ({ lines, dark }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1160;
      canvas.height = 88 + lines.length * 74;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = dark ? "#172332" : "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = dark ? "#fff" : "#111";
      ctx.font = "36px Arial, sans-serif";
      lines.forEach((line, i) => ctx.fillText(line, 54, 68 + i * 74));
      return canvas.toDataURL("image/png").split(",")[1];
    },
    { lines, dark },
  );
  return {
    name: "synthetic-receipt.png",
    mimeType: "image/png",
    buffer: Buffer.from(encoded, "base64"),
  };
}

test("a broker image stays local, can be corrected before approval, and reopens its saved receipt", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const { portfolio } = portfolioFixture();
  const collection = `**/api/research/portfolios/${portfolio.id}/activity-captures`;
  const previews: ActivityDraft[] = [];
  const approvals: ActivityApproval[] = [];
  let saved: ActivityReceipt | null = null;
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [portfolio] }),
  );
  await page.route(`${collection}**`, async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      if (saved && new URL(request.url()).pathname.endsWith(`/${saved.id}`))
        return route.fulfill({ json: saved });
      return route.fulfill({
        json: { items: saved ? [saved] : [], has_more: false },
      });
    }
    const preview = new URL(request.url()).pathname.endsWith("/preview");
    const body = request.postDataJSON();
    const draft: ActivityDraft = preview ? body : body.draft;
    const reviewed = {
      draft,
      listing: null,
      review_sha256: "c".repeat(64),
      cash_effect: draft.amount!,
      quantity_effect: null,
    };
    if (preview) {
      previews.push(draft);
      return route.fulfill({
        json: {
          ...reviewed,
          existing_id: saved?.id ?? null,
          possible_duplicate_id: null,
        },
      });
    }
    approvals.push(body);
    saved = {
      ...reviewed,
      id: "78900000-0000-4000-8000-000000000001",
      portfolio_id: portfolio.id,
      approved_at: "2026-11-30T12:31:00Z",
    };
    return route.fulfill({ json: saved });
  });
  await page.goto("/portfolio/activity");
  await page.getByRole("button", { name: "Screenshot (OCR)" }).click();
  const screenshot = page.getByRole("region", { name: "Screenshot entry" });
  const input = page.getByLabel("Broker screenshot", { exact: true });
  const image = await brokerScreenshot(page, [
    "Cash deposit",
    "Account name: Fictional Account",
    "Booking date: 2026-11-30",
    "Reference: DEMO-4851",
    "Amount: 125.40 EUR",
  ]);
  const imageHash = createHash("sha256").update(image.buffer).digest("hex");
  const unexpectedDestinations: string[] = [];
  const postedBodies: string[] = [];
  const localOrigin = new URL(page.url()).origin;
  page.context().on("request", (req) => {
    const url = new URL(req.url());
    if (
      ["https:", "http:"].includes(url.protocol) &&
      url.origin !== localOrigin
    )
      unexpectedDestinations.push(url.hostname);
    if (req.method() === "POST") postedBodies.push(req.postData() ?? "");
  });
  await input.setInputFiles(image);
  const amount = screenshot.getByLabel("Cash amount", { exact: true });
  await expect(amount).toHaveValue(/^125\.4(?:0)?$/, { timeout: 60_000 });
  await expect(
    screenshot.getByLabel("Broker account", { exact: true }),
  ).toHaveValue("Fictional Account");
  await expect(
    page.getByRole("combobox", { name: "Activity type", exact: true }),
  ).toHaveValue("DEPOSIT");
  await expect(
    screenshot.getByLabel("Booking date", { exact: true }),
  ).toHaveValue("2026-11-30");
  await expect(
    screenshot.getByLabel("Cash currency", { exact: true }),
  ).toHaveValue("EUR");
  expect(previews).toHaveLength(0);
  expect(approvals).toHaveLength(0);
  await amount.fill("126.40");
  await page
    .getByRole("button", { name: "Preview import", exact: true })
    .click();
  const approve = page.getByRole("button", {
    name: "Approve import",
    exact: true,
  });
  await expect(approve).toBeEnabled();
  expect(previews).toHaveLength(1);
  const approvedDraft = previews[0];
  expect(approvedDraft).toMatchObject({
    kind: "DEPOSIT",
    booking_date: "2026-11-30",
    account_label: "Fictional Account",
    broker_reference: "DEMO-4851",
    currency: "EUR",
    amount: "126.40",
    source_sha256: imageHash,
  });
  expect(approvals).toHaveLength(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("review-deposit.png"),
    scale: "css",
  });
  await approve.click();
  await expect.poll(() => approvals.length).toBe(1);
  expect(approvals[0]).toMatchObject({
    draft: approvedDraft,
    expected_review_sha256: "c".repeat(64),
  });
  await page.reload();
  await page.getByRole("button", { name: "Screenshot (OCR)" }).click();
  await input.setInputFiles(image);
  await expect(amount).toHaveValue(/^125\.4(?:0)?$/, { timeout: 60_000 });
  await amount.fill("126.40");
  await page
    .getByRole("button", { name: "Preview import", exact: true })
    .click();
  await expect.poll(() => previews.length).toBe(2);
  expect(previews[1]).toEqual(approvedDraft);
  await expect(approve).toHaveCount(0);
  await page.getByRole("button", { name: "View saved receipt" }).click();
  await expect(
    page.getByRole("heading", { name: "Saved receipt" }),
  ).toBeVisible();
  expect(approvals).toHaveLength(1);
  expect(unexpectedDestinations).toEqual([]);
  const sent = postedBodies.join("\n");
  expect(sent).not.toContain(image.buffer.toString("base64").slice(0, 100));
  expect(sent).not.toContain(image.name);
  expect(sent).not.toContain("Account name: Fictional Account");
});

test("a pasted net dividend preserves the unknown breakdown and requires an exact listing", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { portfolio } = portfolioFixture();
  const base = `**/api/research/portfolios/${portfolio.id}`;
  const listing = ledgerAnchor.listings[0];
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [portfolio] }),
  );
  await page.route(`${base}/ledger/anchor`, (route) =>
    route.fulfill({
      json: {
        ...ledgerAnchor,
        portfolio_id: portfolio.id,
        snapshot: { ...ledgerAnchor.snapshot, portfolio_id: portfolio.id },
      },
    }),
  );
  await page.route(`${base}/activity-captures**`, (route) =>
    route.fulfill({ json: { items: [], has_more: false } }),
  );
  const previews: ActivityDraft[] = [];
  await page.route(`${base}/activity-captures/preview`, (route) => {
    const draft: ActivityDraft = route.request().postDataJSON();
    previews.push(draft);
    return route.fulfill({
      json: {
        draft,
        listing,
        review_sha256: "d".repeat(64),
        cash_effect: draft.net_cash,
        quantity_effect: null,
        existing_id: null,
        possible_duplicate_id: null,
      },
    });
  });
  await page.goto("/portfolio/activity");
  await page.getByRole("button", { name: "Screenshot (OCR)" }).click();
  const screenshot = page.getByRole("region", { name: "Screenshot entry" });
  await expect(
    page.getByRole("button", { name: "Choose screenshot" }),
  ).toBeVisible();
  const image = await brokerScreenshot(
    page,
    [
      "Dividende",
      "Depotname: Beispieldepot",
      "Buchungsdatum: 30.11.2026",
      "Referenz: DEMO-7900",
      "Nettogutschrift: 12,35 EUR",
      `Ticker: ${listing.ticker}`,
    ],
    true,
  );
  await page.evaluate((encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const clipboard = new DataTransfer();
    clipboard.items.add(
      new File([bytes], "synthetic-receipt.png", { type: "image/png" }),
    );
    document.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: clipboard,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, image.buffer.toString("base64"));
  await expect(
    screenshot.getByLabel("Net credit", { exact: true }),
  ).toHaveValue("12.35", { timeout: 60_000 });
  await expect(
    page.getByRole("combobox", { name: "Listing", exact: true }),
  ).toHaveValue("");
  await page.getByRole("button", { name: "Preview import" }).click();
  expect(previews).toHaveLength(0);
  await page
    .getByRole("combobox", { name: "Listing", exact: true })
    .selectOption(listing.listing_id);
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(
    page.getByText(/Net credit only · breakdown unavailable/),
  ).toBeVisible();
  expect(previews[0]).toMatchObject({
    kind: "DIVIDEND",
    net_cash: "12.35",
    listing_id: listing.listing_id,
    currency: "EUR",
  });
  for (const field of ["gross_cash", "taxes", "fees"])
    expect(previews[0]).not.toHaveProperty(field);
});

test("an unknown portfolio requires a choice before any booking history opens", async ({
  page,
}) => {
  const { portfolio } = portfolioFixture();
  const second = {
    ...portfolio,
    id: "29900000-0000-4000-8000-000000000002",
    name: "Second synthetic portfolio",
  };
  const histories: string[] = [];
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [portfolio, second] }),
  );
  await page.route(
    /\/api\/research\/portfolios\/[^/]+\/(?:activity-captures|transactions)(?:\?.*)?$/,
    (route) => {
      histories.push(new URL(route.request().url()).pathname);
      return route.fulfill({ json: { items: [], has_more: false } });
    },
  );
  await page.goto("/portfolio/activity?portfolio=unknown");
  const choice = page.getByRole("link", { name: second.name, exact: true });
  await expect(choice).toBeVisible();
  await expect(page.getByLabel("Broker screenshot")).toHaveCount(0);
  expect(histories).toEqual([]);
  await choice.click();
  await expect(
    page.getByRole("heading", { name: "Transaction details" }),
  ).toBeVisible();
  expect(histories).toEqual([]);
  await page.getByRole("link", { name: "View history" }).click();
  await expect.poll(() => histories.length).toBeGreaterThan(0);
  expect(new Set(histories)).toEqual(
    new Set([`/api/research/portfolios/${second.id}/transactions`]),
  );
});

test("cash deposits and withdrawals can be reviewed and historical matches need explicit approval", async ({
  page,
}) => {
  const { portfolio } = portfolioFixture();
  const base = `**/api/research/portfolios/${portfolio.id}`;
  const previews: ActivityDraft[] = [];
  const approvals: ActivityApproval[] = [];
  const duplicateId = "78900000-0000-4000-8000-000000000022";
  const historicalReceiptGets: string[] = [];
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [portfolio] }),
  );
  await page.route(`${base}/transactions/${duplicateId}`, (route) => {
    const draft = {
      account_id: "78900000-0000-4000-8000-000000000033",
      evidence: {
        source_record_id: "Synthetic withdrawal",
        source_sha256: "c".repeat(64),
      },
      kind: "WITHDRAWAL",
      booking_date: "2026-12-01",
      amount: "34.51",
      currency: "EUR",
    };
    return route.fulfill({
      json: {
        id: duplicateId,
        portfolio_id: portfolio.id,
        source: "LEDGER",
        draft,
        original: draft,
        revisions: [],
        revision: 0,
        version_sha256: "a".repeat(64),
        listing: null,
        cash_effect: "-34.51",
        quantity_effect: null,
      },
    });
  });
  await page.route(`${base}/activity-captures**`, (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      if (new URL(req.url()).pathname.endsWith(duplicateId))
        historicalReceiptGets.push(req.url());
      return route.fulfill({ json: { items: [], has_more: false } });
    }
    const reviewing = new URL(req.url()).pathname.endsWith("/preview");
    const body = req.postDataJSON();
    const draft: ActivityDraft = reviewing ? body : body.draft;
    const reviewed = {
      draft,
      listing: null,
      cash_effect: (draft.kind === "WITHDRAWAL" ? "-" : "") + draft.amount,
      quantity_effect: null,
      review_sha256: "c".repeat(64),
    };
    if (reviewing) {
      previews.push(draft);
      return route.fulfill({
        json: {
          ...reviewed,
          existing_id: null,
          possible_duplicate_id:
            draft.kind === "WITHDRAWAL" ? duplicateId : null,
          possible_duplicate_origin:
            draft.kind === "WITHDRAWAL" ? "ACCEPTED_LEDGER" : null,
        },
      });
    }
    approvals.push(body);
    return route.fulfill({
      json: {
        ...reviewed,
        id: "78900000-0000-4000-8000-000000000023",
        portfolio_id: portfolio.id,
        approved_at: "2026-12-01T10:00:00Z",
      },
    });
  });
  await page.goto("/portfolio/activity");
  const manual = page.getByRole("region", { name: "Manual entry" });
  const kind = manual.getByRole("combobox", { name: "Activity type" });
  await expect(
    page.getByRole("button", { name: "Manual", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await kind.selectOption("DEPOSIT");
  await expect(
    manual.getByLabel("Broker account", { exact: true }),
  ).toHaveCount(0);
  await manual.getByLabel("Cash currency", { exact: true }).selectOption("EUR");
  await manual.getByLabel("Cash amount", { exact: true }).fill("34,51");
  await expect(manual.getByRole("combobox", { name: "Listing" })).toHaveCount(
    0,
  );
  await manual.getByRole("button", { name: "Review transaction" }).click();
  await expect(manual.getByText("+34.51 EUR")).toBeVisible();
  expect(previews[0]).toMatchObject({
    kind: "DEPOSIT",
    amount: "34.51",
    source_method: "MANUAL",
  });
  expect(approvals).toHaveLength(0);
  await manual.getByRole("button", { name: "Edit fields" }).click();
  await kind.selectOption("WITHDRAWAL");
  await manual.getByLabel("Cash amount", { exact: true }).fill("34,51");
  await manual.getByRole("button", { name: "Review transaction" }).click();
  await expect(
    manual.getByText("−34.51 EUR", { exact: true }).first(),
  ).toBeVisible();
  expect(previews[1]).toMatchObject({
    kind: "WITHDRAWAL",
    source_sha256: previews[0].source_sha256,
  });
  expect(previews[1].source_sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(previews[1]).not.toHaveProperty("listing_id");
  const approve = manual.getByRole("button", { name: "Save transaction" });
  await expect(approve).toBeDisabled();
  await expect(manual.getByText("Matching booked transaction")).toBeVisible();
  await manual.getByRole("checkbox", { name: /separate booking/ }).check();
  await approve.click();
  await expect(
    page.getByRole("heading", { name: "Activity saved" }),
  ).toBeVisible();
  expect(approvals).toHaveLength(1);
  expect(approvals[0]).toMatchObject({
    draft: previews[1],
    acknowledged_duplicate_id: duplicateId,
  });
  expect(historicalReceiptGets).toEqual([]);
});

test("a manual trade uses the chosen listing and previews its booked total and fees", async ({
  page,
}) => {
  const { portfolio } = portfolioFixture();
  const base = `**/api/research/portfolios/${portfolio.id}`;
  const listing = ledgerAnchor.listings[0];
  const previews: ActivityDraft[] = [];
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [portfolio] }),
  );
  await page.route(`${base}/ledger/anchor`, (route) =>
    route.fulfill({
      json: {
        ...ledgerAnchor,
        portfolio_id: portfolio.id,
        snapshot: { ...ledgerAnchor.snapshot, portfolio_id: portfolio.id },
      },
    }),
  );
  await page.route(`${base}/activity-captures**`, (route) =>
    route.fulfill({ json: { items: [], has_more: false } }),
  );
  await page.route(`${base}/activity-captures/preview`, (route) => {
    const draft: ActivityDraft = route.request().postDataJSON();
    previews.push(draft);
    return route.fulfill({
      json: {
        draft,
        listing,
        review_sha256: "d".repeat(64),
        cash_effect: "-25.93",
        quantity_effect: "2.5",
        existing_id: null,
        possible_duplicate_id: null,
      },
    });
  });
  const overview = portfolioFixture();
  await page.route(`${base}/overview`, (route) =>
    route.fulfill({ json: overview }),
  );
  await page.goto("/portfolio/activity");
  const form = page.getByRole("region", { name: "Manual entry" });
  await expect(form.getByLabel("Broker account", { exact: true })).toHaveCount(
    0,
  );
  await form
    .getByRole("combobox", { name: "Listing", exact: true })
    .selectOption(listing.listing_id);
  await expect(form.getByLabel("Cash currency", { exact: true })).toHaveValue(
    portfolio.base_currency,
  );
  const bookedCurrency = listing.currency === "EUR" ? "USD" : "EUR";
  await form
    .getByLabel("Cash currency", { exact: true })
    .selectOption(bookedCurrency);
  await form
    .getByLabel("Booking date", { exact: true })
    .fill(overview.snapshot!.effective_at.slice(0, 10));
  const included = form.getByRole("checkbox", {
    name: /Already included in my/,
  });
  await expect(included).not.toBeChecked();
  await form.getByLabel("Quantity", { exact: true }).fill("2,5");
  await form.getByRole("textbox", { name: /^Price per share/ }).fill("10,25");
  await expect(form.getByLabel(/^Gross trade amount/)).toHaveValue("25.63");
  await form.getByText("Fees and taxes · 0").click();
  await form.getByLabel("Fees", { exact: true }).fill("0,30");
  await page.getByRole("button", { name: "Screenshot (OCR)" }).click();
  await page.getByRole("button", { name: "Manual", exact: true }).click();
  await expect(form.getByLabel("Fees", { exact: true })).toHaveValue("0,30");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expect(form.getByText("−25.93 " + bookedCurrency)).toBeVisible();
  expect(previews).toHaveLength(1);
  expect(previews[0]).toMatchObject({
    kind: "BUY",
    listing_id: listing.listing_id,
    quantity: "2.5",
    gross_cash: "25.63",
    fees: "0.30",
    taxes: "0",
    source_method: "MANUAL",
    settlement_currency_confirmed: true,
    currency: bookedCurrency,
  });
  expect(previews[0].balance_snapshot_id).toBe(overview.snapshot!.id);
  await form.getByRole("button", { name: "Edit fields" }).click();
  await included.check();
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expect(form.getByText("−25.93 " + bookedCurrency)).toBeVisible();
  expect(previews).toHaveLength(2);
  expect(previews[1]).not.toHaveProperty("balance_snapshot_id");
});

test("prepared bookings stay local until each manual entry is reviewed and saved", async ({
  page,
}) => {
  const { portfolio } = portfolioFixture();
  const base = `**/api/research/portfolios/${portfolio.id}`;
  const listing = ledgerAnchor.listings[0];
  const previews: ActivityDraft[] = [];
  const approvals: ActivityApproval[] = [];
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [portfolio] }),
  );
  await page.route(`${base}/ledger/anchor`, (route) =>
    route.fulfill({
      json: {
        ...ledgerAnchor,
        portfolio_id: portfolio.id,
        snapshot: { ...ledgerAnchor.snapshot, portfolio_id: portfolio.id },
      },
    }),
  );
  await page.route(`${base}/activity-captures**`, (route) => {
    const request = route.request();
    if (request.method() === "GET")
      return route.fulfill({ json: { items: [], has_more: false } });
    const preview = new URL(request.url()).pathname.endsWith("/preview");
    const body = request.postDataJSON();
    const draft: ActivityDraft = preview ? body : body.draft;
    const reviewed = {
      draft,
      listing: null,
      review_sha256: "c".repeat(64),
      cash_effect: draft.amount,
      quantity_effect: null,
    };
    if (preview) {
      previews.push(draft);
      return route.fulfill({
        json: { ...reviewed, existing_id: null, possible_duplicate_id: null },
      });
    }
    approvals.push(body);
    return route.fulfill({
      json: {
        ...reviewed,
        portfolio_id: portfolio.id,
        id: "78900000-0000-4000-8000-000000000024",
        approved_at: "2026-10-12T12:00:00Z",
      },
    });
  });
  const deposit = {
    kind: "DEPOSIT",
    account_label: "Synthetic account",
    booking_date: "2026-10-12",
    currency: "EUR",
    amount: "10",
    broker_reference: "fixture-only",
  };
  const trade = {
    kind: "BUY",
    listing_id: listing.listing_id,
    currency: listing.currency === "EUR" ? "USD" : "EUR",
    unit_price: "20",
    fees: "1",
    source_note: "Check the executed shares.",
  };
  await page.goto("/portfolio/activity");
  const manual = page.getByRole("region", { name: "Manual entry" });
  await page
    .getByText("Load prepared bookings", { exact: true })
    .first()
    .click();
  await page.getByLabel("Load prepared bookings").setInputFiles({
    name: "synthetic-bookings.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: "portfolio-manual-bookings-v1",
        portfolio_id: portfolio.id,
        bookings: [deposit, trade],
      }),
    ),
  });
  await page.getByRole("button", { name: "Review first draft" }).click();
  await expect(manual.getByLabel("Cash amount", { exact: true })).toHaveValue(
    "10",
  );
  expect(previews).toHaveLength(0);
  expect(approvals).toHaveLength(0);
  await manual.getByRole("button", { name: "Review transaction" }).click();
  const save = manual.getByRole("button", { name: "Save transaction" });
  await expect(save).toBeEnabled();
  expect(previews).toHaveLength(1);
  expect(previews[0]).toMatchObject({ ...deposit, source_method: "MANUAL" });
  expect(approvals).toHaveLength(0);
  await save.click();
  await page.getByRole("button", { name: "Review next draft" }).click();
  await expect(
    manual.getByRole("combobox", { name: "Listing", exact: true }),
  ).toHaveValue(listing.listing_id);
  await expect(manual.getByLabel("Cash currency", { exact: true })).toHaveValue(
    trade.currency,
  );
  await expect(
    manual.getByRole("checkbox", { name: /I confirm the broker booked/ }),
  ).toHaveCount(0);
  for (const label of ["Booking date", "Quantity"]) {
    await expect(manual.getByLabel(label, { exact: true })).toHaveValue("");
  }
  await expect(
    manual.getByRole("textbox", { name: /^Price per share/ }),
  ).toHaveValue("20");
  await manual.getByText("Fees and taxes", { exact: true }).click();
  await expect(manual.getByLabel("Fees", { exact: true })).toHaveValue("1");
  await expect(manual.getByLabel("Taxes", { exact: true })).toHaveValue("");
  await manual.getByRole("button", { name: "Review transaction" }).click();
  expect(previews).toHaveLength(1);
  expect(approvals).toHaveLength(1);
  expect(approvals[0].draft).toEqual(previews[0]);
});
