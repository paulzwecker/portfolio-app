import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type {
  ActivityApproval,
  ActivityDraft,
  ActivityReceipt,
} from "../src/lib/activity-capture-contracts";
import { ledgerAnchor } from "./fixtures/ledger";
import { portfolioFixture } from "./fixtures/portfolio";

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
  const amount = page.getByLabel("Cash amount", { exact: true });
  await expect(amount).toHaveValue(/^125\.4(?:0)?$/, { timeout: 60_000 });
  await expect(page.getByLabel("Broker account", { exact: true })).toHaveValue(
    "Fictional Account",
  );
  await expect(
    page.getByRole("combobox", { name: "Activity type", exact: true }),
  ).toHaveValue("DEPOSIT");
  await expect(page.getByLabel("Booking date", { exact: true })).toHaveValue(
    "2026-11-30",
  );
  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("EUR");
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
  await expect(
    page.getByText("Fictional Account", { exact: false }).first(),
  ).toBeVisible();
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
  await expect(page.getByLabel("Net credit", { exact: true })).toHaveValue(
    "12.35",
    { timeout: 60_000 },
  );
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
    "**/api/research/portfolios/*/activity-captures**",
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
    page.getByRole("heading", { name: "Import a broker screenshot" }),
  ).toBeVisible();
  await expect(
    page.getByText("No approved activity on this page."),
  ).toBeVisible();
  expect(new Set(histories)).toEqual(
    new Set([`/api/research/portfolios/${second.id}/activity-captures`]),
  );
});
