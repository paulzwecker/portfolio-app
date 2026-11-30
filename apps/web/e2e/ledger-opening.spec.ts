import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  ledgerAnchor,
  ledgerPortfolioId,
  ledgerReport,
} from "./fixtures/ledger";
import { isPortfolioLedgerPreview } from "../src/lib/domain-contracts";

const previewPath = `/api/research/portfolios/${ledgerPortfolioId}/ledger/preview`;
const acknowledgement =
  "I confirm the entered source balances are as of the observed anchor date.";
const extraListing = {
  ...ledgerAnchor.listings[0],
  listing_id: "99999999-9999-4999-8999-999999999999",
  ticker: "SYNNEW",
  venue: "NYSE",
  currency: "USD",
  identity_source_ref: "synthetic-new-listing",
};

async function setup(page: Page, status = 200, drift = false) {
  const calls: { path: string; text: string }[] = [];
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        database: "connected",
        schema: "current",
        checked_at: ledgerAnchor.snapshot.effective_at,
      },
    }),
  );
  await page.route("**/api/research/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      const text = request.postData() ?? "";
      calls.push({ path, text });
      if (path !== previewPath)
        return route.fulfill({
          status: 403,
          json: { detail: "Synthetic read-only test" },
        });
      if (status !== 200)
        return route.fulfill({
          status,
          json: { detail: "Synthetic changed anchor" },
        });
      const packet = JSON.parse(text);
      const report = ledgerReport();
      report.contract_version = "portfolio-ledger-preview-v2";
      report.projection_version = "settled-booking-v2";
      report.as_of = packet.as_of;
      report.activity_count = packet.activity.length;
      const hasExtra = packet.activity.some(
        (row: { listing_id?: string }) =>
          row.listing_id === extraListing.listing_id,
      );
      if (hasExtra) {
        report.consumed_listings = [
          ...report.consumed_listings,
          {
            ...extraListing,
            identity_source_ref: drift
              ? "changed-source"
              : extraListing.identity_source_ref,
          },
        ];
        report.positions.push({
          listing_id: extraListing.listing_id,
          quantity: "0.5000000000",
        });
        report.accounts[0].positions.push({
          listing_id: extraListing.listing_id,
          quantity: "0.5000000000",
        });
      }
      if (packet.accounts.length === 2) {
        report.accounts.push({
          account_id: packet.accounts[1].account_id,
          positions: [],
          cash: [],
        });
      }
      if (packet.activity.length > 0) {
        const hasBuy = packet.activity.some(
          (row: { kind: string }) => row.kind === "BUY",
        );
        const hasDividend = packet.activity.some(
          (row: { kind: string }) => row.kind === "DIVIDEND",
        );
        const hasTransfer = packet.activity.some(
          (row: { kind: string }) => row.kind === "CASH_TRANSFER",
        );
        const hasSecurityTransfer = packet.activity.some(
          (row: { kind: string }) => row.kind === "SECURITY_TRANSFER",
        );
        const usd =
          hasTransfer || hasSecurityTransfer
            ? "100.0000000000"
            : hasBuy
              ? "89.7500000000"
              : hasDividend
                ? "100.0000000000"
                : "101.2500000000";
        if (hasDividend) {
          report.cash.find((row) => row.currency === "EUR")!.balance =
            "1.1000000000";
          report.accounts[0].cash.find(
            (row) => row.currency === "EUR",
          )!.balance = "1.1000000000";
        }
        report.cash.find((row) => row.currency === "USD")!.balance = usd;
        report.accounts[0].cash.find((row) => row.currency === "USD")!.balance =
          usd;
        if (hasBuy && !hasExtra) {
          report.positions[0].quantity = "3.0000000000";
          report.accounts[0].positions[0].quantity = "3.0000000000";
        }
        if (hasTransfer && report.accounts.length === 2) {
          report.accounts[0].cash.find(
            (row) => row.currency === "USD",
          )!.balance = "90.0000000000";
          report.accounts[1].cash = [
            { currency: "USD", balance: "10.0000000000" },
          ];
        }
        if (hasSecurityTransfer && report.accounts.length === 2) {
          report.accounts[0].positions[0].quantity = "2.0000000000";
          report.accounts[1].positions = [
            {
              listing_id: ledgerAnchor.listings[0].listing_id,
              quantity: "0.5000000000",
            },
          ];
        }
      }
      if (packet.ending_statement) {
        report.status = "ENDING_RECONCILED";
        report.ending_status = "MATCH";
        report.ending_statement_at = packet.as_of;
        report.ending_reconciliation = report.ending_reconciliation.map(
          (row) => ({
            ...row,
            account_id: row.account_id ? packet.accounts[0].account_id : null,
            ...(packet.activity.length > 0 && row.key === "USD"
              ? {
                  projected: hasExtra ? "89.7500000000" : "101.2500000000",
                  observed: hasExtra ? "89.7500000000" : "101.2500000000",
                }
              : {}),
          }),
        );
        if (hasExtra)
          report.ending_reconciliation.push(
            ...[null, packet.accounts[0].account_id].map((account_id) => ({
              account_id,
              domain: "POSITION" as const,
              key: extraListing.listing_id,
              projected: "0.5000000000",
              observed: "0.5000000000",
              difference: "0",
              status: "MATCH" as const,
            })),
          );
        if (
          !packet.ending_statement.accounts[0].cash.some(
            (row: { currency: string }) => row.currency === "EUR",
          )
        ) {
          report.status = "BLOCKED";
          report.ending_status = "MISMATCH";
          report.issues = [
            {
              code: "ENDING_MISMATCH",
              activity_id: null,
              account_id: null,
              asset_key: "EUR",
            },
          ];
          report.ending_reconciliation = report.ending_reconciliation.map(
            (row) =>
              row.key === "EUR"
                ? {
                    ...row,
                    observed: null,
                    difference: null,
                    status: "MISSING_OBSERVATION",
                  }
                : row,
          );
        }
      } else {
        report.status = "OPENING_RECONCILED";
        report.ending_status = "NOT_PROVIDED";
        report.ending_statement_at = null;
        report.ending_reconciliation = [];
      }
      report.accounts[0].account_id = packet.accounts[0].account_id;
      expect(isPortfolioLedgerPreview(report)).toBe(true);
      return route.fulfill({ json: report });
    }
    if (path === "/api/research/portfolios")
      return route.fulfill({
        json: [
          {
            id: ledgerPortfolioId,
            name: "Synthetic portfolio",
            base_currency: "EUR",
            created_at: ledgerAnchor.snapshot.effective_at,
            is_demo: false,
          },
        ],
      });
    if (path.endsWith("/ledger/anchor"))
      return route.fulfill({ json: ledgerAnchor });
    if (path.endsWith("/ledger/listings"))
      return route.fulfill({
        json: {
          results: [
            {
              ...extraListing,
              security_name: "Synthetic fund",
              company_name: null,
              share_class: null,
              is_demo: true,
            },
          ],
          truncated: false,
          unsupported_results: true,
        },
      });
    if (path.endsWith("/ledger/candidates"))
      return route.fulfill({
        json: {
          portfolio_id: ledgerPortfolioId,
          current_accepted_candidate_id: null,
          current_revision_number: 0,
          candidates: [],
        },
      });
    return route.fulfill({
      status: 404,
      json: { detail: "Unknown synthetic read" },
    });
  });
  await page.goto("/portfolio/ledger");
  await expect(
    page.getByText("Build an opening review", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add opening account", exact: true })
    .click();
  await page
    .getByLabel("Account name", { exact: true })
    .fill("Synthetic account");
  await page
    .getByLabel("Broker name", { exact: true })
    .fill("Synthetic broker");
  await page
    .getByLabel("Statement reference", { exact: true })
    .fill("synthetic-opening-1");
  await page
    .getByLabel("Source document SHA-256", { exact: true })
    .fill("b".repeat(64));
  await page.getByRole("button", { name: "Add position", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Position 1 listing", exact: true })
    .selectOption(ledgerAnchor.listings[0].listing_id);
  await page
    .getByLabel("Position 1 quantity", { exact: true })
    .fill("2.5000000000");
  for (const [index, currency, balance] of [
    [1, "USD", "100.0000000000"],
    [2, "EUR", "0"],
  ] as const) {
    await page
      .getByRole("button", { name: "Add cash balance", exact: true })
      .click();
    await page
      .getByLabel(`Cash ${index} currency`, { exact: true })
      .fill(currency);
    await page
      .getByLabel(`Cash ${index} balance`, { exact: true })
      .fill(balance);
  }
  return calls;
}

test("guided opening balances reconcile, download and replay exact private input", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const calls = await setup(page);
  await expect(
    page.getByRole("option", { name: "XETRA · SYNF · USD · ETF", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", {
      name: "Reconcile opening balances",
      exact: true,
    }),
  ).toBeDisabled();
  const statement = Buffer.from("Synthetic statement bytes only");
  await page
    .getByLabel("Hash a private statement file", { exact: true })
    .setInputFiles({
      name: "synthetic-statement.txt",
      mimeType: "text/plain",
      buffer: statement,
    });
  const digest = createHash("sha256").update(statement).digest("hex");
  await expect(
    page.getByLabel("Source document SHA-256", { exact: true }),
  ).toHaveValue(digest);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls).toHaveLength(1);
  const packet = JSON.parse(calls[0].text);
  expect(packet.anchor_sha256).toBe(ledgerAnchor.anchor_sha256);
  expect(packet.as_of).toBe(ledgerAnchor.snapshot.effective_at);
  expect(packet.activity).toEqual([]);
  expect(packet.ending_statement).toBeNull();
  expect(packet.accounts[0].evidence).toEqual({
    source_sha256: digest,
    source_record_id: "synthetic-opening-1",
  });
  expect(packet.accounts[0].positions).toEqual([
    {
      listing_id: ledgerAnchor.listings[0].listing_id,
      quantity: "2.5000000000",
    },
  ]);
  expect(packet.accounts[0].cash).toEqual([
    { currency: "USD", balance: "100.0000000000" },
    { currency: "EUR", balance: "0" },
  ]);
  expect(calls[0].text).not.toContain(statement.toString());
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const download = await downloadEvent;
  const downloadedPath = await download.path();
  if (!downloadedPath) throw new Error("Synthetic review download missing");
  expect(await readFile(downloadedPath, "utf8")).toBe(calls[0].text);
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(downloadedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[1].text).toBe(calls[0].text);
  await page.getByLabel("Differences only", { exact: true }).uncheck();
  for (const appearance of ["light", "dark"]) {
    await page
      .getByRole("combobox", { name: "Appearance", exact: true })
      .selectOption(appearance);
    await page
      .getByRole("heading", { name: "Review opening balances", exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: info.outputPath(`opening-${appearance}.png`),
      fullPage: true,
      scale: "css",
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.getByLabel("Position 1 quantity", { exact: true }).fill("2.5");
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Candidate reason", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel(acknowledgement, { exact: true }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("button", {
      name: "Reconcile opening balances",
      exact: true,
    }),
  ).toBeDisabled();
  expect(calls.map((call) => call.path)).toEqual([previewPath, previewPath]);
  await page
    .getByRole("button", { name: "Clear opening draft", exact: true })
    .click();
  await expect(
    page.getByRole("group", { name: "Opening account 1", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByLabel("Replace draft from downloaded opening review JSON", {
      exact: true,
    })
    .setInputFiles(downloadedPath);
  await expect(
    page.getByLabel("Position 1 quantity", { exact: true }),
  ).toHaveValue("2.5000000000");
  await expect(page.getByLabel("Cash 2 balance", { exact: true })).toHaveValue(
    "0",
  );
  await expect(
    page.getByLabel(acknowledgement, { exact: true }),
  ).not.toBeChecked();
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[2].text).toBe(calls[0].text);
  expect(errors).toEqual([]);
});

test("opening source errors and changed anchors cannot become a reviewed result", async ({
  page,
}) => {
  const calls = await setup(page, 409);
  await page.getByLabel("Position 1 quantity", { exact: true }).fill("");
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "exact nonnegative decimal text",
  );
  expect(calls).toHaveLength(0);
  await page
    .getByLabel("Position 1 quantity", { exact: true })
    .fill("2.5000000000");
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "current anchor changed",
  );
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Candidate reason", exact: true }),
  ).toHaveCount(0);
  expect(calls.map((call) => call.path)).toEqual([previewPath]);
});

test("late statement hashing cannot replace a manually reviewed source hash", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    const state = window as Window & {
      finishOpeningHash?: () => void;
      openingHashFinished?: boolean;
    };
    const gate = new Promise<void>((resolve) => {
      state.finishOpeningHash = resolve;
    });
    crypto.subtle.digest = async (...args) => {
      await gate;
      const digest = await original(...args);
      state.openingHashFinished = true;
      return digest;
    };
  });
  await page
    .getByLabel("Hash a private statement file", { exact: true })
    .setInputFiles({
      name: "synthetic.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Synthetic only"),
    });
  await expect(
    page.getByText("Hashing private statement…", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Source document SHA-256", { exact: true })
    .fill("e".repeat(64));
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page.evaluate(() =>
    (
      window as Window & { finishOpeningHash?: () => void }
    ).finishOpeningHash?.(),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { openingHashFinished?: boolean })
            .openingHashFinished,
      ),
    )
    .toBe(true);
  await expect(
    page.getByLabel("Source document SHA-256", { exact: true }),
  ).toHaveValue("e".repeat(64));
  await expect(page.getByLabel(acknowledgement, { exact: true })).toBeChecked();
  await expect(
    page.getByText("Hashing private statement…", { exact: true }),
  ).toHaveCount(0);
});

test("a rejected replacement keeps the draft but clears its previous review", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Replace draft from downloaded opening review JSON", {
      exact: true,
    })
    .setInputFiles({
      name: "invalid.json",
      mimeType: "application/json",
      buffer: Buffer.from('{"activity":[1]}'),
    });
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "unchanged opening review JSON",
  );
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Position 1 quantity", { exact: true }),
  ).toHaveValue("2.5000000000");
  expect(calls).toHaveLength(1);
});

test("guided cash activity reviews exact source evidence against a reconciled opening", async ({
  page,
}, info) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await expect(
    page.getByLabel("Ledger review JSON", { exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Reload observed anchor", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Review cutoff timestamp", { exact: true })
    .fill("2026-01-31T23:59:59+01:00");
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Add activity record", exact: true })
    .click();
  await expect(
    page.getByRole("option", { name: "Internal cash transfer", exact: true }),
  ).toHaveAttribute("disabled", "");
  const selected = JSON.parse(calls[0].text).accounts[0].account_id;
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(selected);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("DEPOSIT");
  await page
    .getByLabel("Booking timestamp", { exact: true })
    .fill("2026-01-15T10:30:00+01:00");
  await page.getByLabel("Sequence", { exact: true }).fill("1");
  await page.getByLabel("Currency", { exact: true }).fill("USD");
  await page.getByLabel("Amount", { exact: true }).fill("1.2500000000");
  await page
    .getByLabel("Source document SHA-256", { exact: true })
    .last()
    .fill("c".repeat(64));
  await page
    .getByLabel("Source record reference", { exact: true })
    .fill("synthetic-deposit");
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls).toHaveLength(2);
  const packet = JSON.parse(calls[1].text);
  expect(packet.accounts).toEqual(JSON.parse(calls[0].text).accounts);
  expect(packet.activity).toEqual([
    {
      id: expect.any(String),
      account_id: selected,
      kind: "DEPOSIT",
      sequence: 1,
      effective_at: "2026-01-15T10:30:00+01:00",
      evidence: {
        source_sha256: "c".repeat(64),
        source_record_id: "synthetic-deposit",
      },
      currency: "USD",
      amount: "1.2500000000",
    },
  ]);
  expect(packet.as_of).toBe("2026-01-31T23:59:59+01:00");
  expect(packet.ending_statement).toBeNull();
  expect(calls.map((call) => call.path)).toEqual([previewPath, previewPath]);
  const projection = page.getByRole("region", {
    name: "Candidate balances at cutoff",
  });
  await expect(
    projection.getByText("101.25", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await projection
    .getByRole("combobox", { name: "Projection account" })
    .selectOption(selected);
  await expect(
    projection.getByText("101.25", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await page
    .getByRole("heading", { name: "Settled activity", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("cash-activity.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const download = await downloadEvent;
  const savedPath = await download.path();
  if (!savedPath) throw new Error("Synthetic cash review download missing");
  expect(await readFile(savedPath, "utf8")).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(savedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[2].text).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(
    page.getByLabel("Review cutoff timestamp", { exact: true }),
  ).toHaveValue("2026-01-31T23:59:59+01:00");
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue(
    "1.2500000000",
  );
  await expect(
    page.getByLabel("Source record reference", { exact: true }),
  ).toHaveValue("synthetic-deposit");
  await page
    .getByRole("heading", { name: "Settled activity", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("cash-resumed.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[3].text).toBe(calls[1].text);
  await page.getByLabel("Amount", { exact: true }).fill("2");
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Candidate reason", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  await expect(
    page.getByLabel("Ledger review JSON", { exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Add opening account", exact: true }),
  ).toBeEnabled();
});

test("independent ending observations reconcile and edits invalidate the result", async ({
  page,
}, info) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add ending statement", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Reload observed anchor", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByLabel("Ledger review JSON", { exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Statement SHA-256", { exact: true })
    .fill("d".repeat(64));
  await page
    .getByLabel("Statement record reference", { exact: true })
    .fill("ending-observation");
  await page
    .getByRole("button", { name: "Add ending position", exact: true })
    .click();
  await expect(
    page.getByLabel("Ending position 1 quantity", { exact: true }),
  ).toHaveValue("");
  await page
    .getByRole("combobox", { name: "Ending position 1 listing", exact: true })
    .selectOption(ledgerAnchor.listings[0].listing_id);
  await page
    .getByLabel("Ending position 1 quantity", { exact: true })
    .fill("2.5000000000");
  for (const [index, currency, balance] of [
    [1, "USD", "100.0000000000"],
    [2, "EUR", "0"],
  ] as const) {
    await page
      .getByRole("button", { name: "Add ending cash", exact: true })
      .click();
    await page
      .getByLabel(`Ending cash ${index} currency`, { exact: true })
      .fill(currency);
    await page
      .getByLabel(`Ending cash ${index} balance`, { exact: true })
      .fill(balance);
  }
  const confirmed = page.getByLabel(
    "I confirm these ending observations are effective at the review cutoff.",
    { exact: true },
  );
  await confirmed.check();
  await page
    .getByRole("button", { name: "Reconcile ending statement", exact: true })
    .click();
  await expect(
    page.getByText("Ending statement reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls).toHaveLength(2);
  const packet = JSON.parse(calls[1].text);
  expect(packet.accounts).toEqual(JSON.parse(calls[0].text).accounts);
  expect(packet.activity).toEqual([]);
  expect(packet.ending_statement).toEqual({
    effective_at: packet.as_of,
    accounts: [
      {
        account_id: packet.accounts[0].account_id,
        evidence: {
          source_sha256: "d".repeat(64),
          source_record_id: "ending-observation",
        },
        positions: [
          {
            listing_id: ledgerAnchor.listings[0].listing_id,
            quantity: "2.5000000000",
          },
        ],
        cash: [
          { currency: "USD", balance: "100.0000000000" },
          { currency: "EUR", balance: "0" },
        ],
      },
    ],
  });
  await page
    .getByRole("heading", { name: "Ending statement", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("ending-statement.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Remove ending cash 2", exact: true })
    .click();
  await expect(confirmed).not.toBeChecked();
  await confirmed.check();
  await page
    .getByRole("button", { name: "Reconcile ending statement", exact: true })
    .click();
  await expect(page.getByText("Review blocked", { exact: true })).toBeVisible();
  await expect(
    page
      .getByText("MISSING OBSERVATION", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const savedPath = await (await downloadEvent).path();
  if (!savedPath) throw new Error("Synthetic ending review download missing");
  expect(await readFile(savedPath, "utf8")).toBe(calls[2].text);
  await page
    .getByRole("button", { name: "Discard ending statement", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(savedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(page.getByText("Review blocked", { exact: true })).toBeVisible();
  expect(calls[3].text).toBe(calls[2].text);
  await page
    .getByRole("button", {
      name: "Edit supported ending statement",
      exact: true,
    })
    .click();
  await expect(confirmed).not.toBeChecked();
  await expect(
    page.getByLabel("Ending position 1 quantity", { exact: true }),
  ).toHaveValue("2.5000000000");
  await expect(
    page.getByLabel("Ending cash 1 balance", { exact: true }),
  ).toHaveValue("100.0000000000");
  await expect(
    page.getByLabel("Ending cash 2 balance", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Statement record reference", { exact: true }),
  ).toHaveValue("ending-observation");
  await page
    .getByRole("heading", { name: "Ending statement", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("ending-restored.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Discard ending statement", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(page.getByText("Review blocked", { exact: true })).toBeVisible();
  expect(calls[4].text).toBe(calls[2].text);
  await page
    .getByRole("button", {
      name: "Edit supported ending statement",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Add ending cash", exact: true })
    .click();
  await page.getByLabel("Ending cash 2 currency", { exact: true }).fill("EUR");
  await page.getByLabel("Ending cash 2 balance", { exact: true }).fill("0");
  await confirmed.check();
  await page
    .getByRole("button", { name: "Reconcile ending statement", exact: true })
    .click();
  await expect(
    page.getByText("Ending statement reconciled", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Ending cash 2 balance", { exact: true }).fill("1");
  await expect(confirmed).not.toBeChecked();
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Discard ending statement", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Validate and reconcile", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(page.getByText("Review blocked", { exact: true })).toBeVisible();
  expect(calls[6].text).toBe(calls[2].text);
  expect(calls.map((call) => call.path)).toEqual(Array(7).fill(previewPath));
});

test("a reconciled ending packet can be reloaded and edited without changing its evidence", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const packet = JSON.parse(calls[0].text);
  packet.ending_statement = {
    effective_at: packet.as_of,
    accounts: [
      {
        account_id: packet.accounts[0].account_id,
        evidence: { source_sha256: "d".repeat(64), source_record_id: "ending" },
        positions: [
          {
            listing_id: ledgerAnchor.listings[0].listing_id,
            quantity: "2.5000000000",
          },
        ],
        cash: [
          { currency: "USD", balance: "100.0000000000" },
          { currency: "EUR", balance: "0" },
        ],
      },
    ],
  };
  const text = JSON.stringify(packet);
  await page.getByLabel("Ledger review JSON", { exact: true }).setInputFiles({
    name: "ending.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Ending statement reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Edit supported ending statement",
      exact: true,
    })
    .click();
  await expect(
    page.getByLabel("Ending cash 2 balance", { exact: true }),
  ).toHaveValue("0");
  const confirmed = page.getByLabel(
    "I confirm these ending observations are effective at the review cutoff.",
    { exact: true },
  );
  await expect(confirmed).not.toBeChecked();
  await confirmed.check();
  await page
    .getByRole("button", { name: "Reconcile ending statement", exact: true })
    .click();
  await expect(
    page.getByText("Ending statement reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[2].text).toBe(text);
});

test("a reviewed cash draft can transition to ending observations without losing activity", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await page
    .getByLabel("Review cutoff timestamp", { exact: true })
    .fill("2026-01-31T23:59:59+01:00");
  await page
    .getByRole("button", { name: "Add activity record", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(JSON.parse(calls[0].text).accounts[0].account_id);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("DEPOSIT");
  await page
    .getByLabel("Booking timestamp", { exact: true })
    .fill("2026-01-15T10:30:00+01:00");
  await page.getByLabel("Sequence", { exact: true }).fill("1");
  await page.getByLabel("Currency", { exact: true }).fill("USD");
  await page.getByLabel("Amount", { exact: true }).fill("1.2500000000");
  await page
    .getByLabel("Source document SHA-256", { exact: true })
    .last()
    .fill("c".repeat(64));
  await page
    .getByLabel("Source record reference", { exact: true })
    .fill("deposit");
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add ending statement", exact: true })
    .click();
  await page
    .getByLabel("Statement SHA-256", { exact: true })
    .fill("d".repeat(64));
  await page
    .getByLabel("Statement record reference", { exact: true })
    .fill("ending");
  await page
    .getByRole("button", { name: "Add ending position", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Ending position 1 listing", exact: true })
    .selectOption(ledgerAnchor.listings[0].listing_id);
  await page
    .getByLabel("Ending position 1 quantity", { exact: true })
    .fill("2.5000000000");
  for (const [index, currency, balance] of [
    [1, "USD", "101.2500000000"],
    [2, "EUR", "0"],
  ] as const) {
    await page
      .getByRole("button", { name: "Add ending cash", exact: true })
      .click();
    await page
      .getByLabel(`Ending cash ${index} currency`, { exact: true })
      .fill(currency);
    await page
      .getByLabel(`Ending cash ${index} balance`, { exact: true })
      .fill(balance);
  }
  await page
    .getByLabel(
      "I confirm these ending observations are effective at the review cutoff.",
      { exact: true },
    )
    .check();
  await page
    .getByRole("button", { name: "Reconcile ending statement", exact: true })
    .click();
  await expect(
    page.getByText("Ending statement reconciled", { exact: true }),
  ).toBeVisible();
  expect(JSON.parse(calls[2].text).activity).toEqual(
    JSON.parse(calls[1].text).activity,
  );
  await page
    .getByRole("button", { name: "Discard ending statement", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[3].text).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue(
    "1.2500000000",
  );
});

for (const mismatch of ["cutoff", "ending"] as const) {
  test(`preview rejects mismatched ${mismatch} timestamps below one millisecond`, async ({
    page,
  }) => {
    await setup(page);
    await page.route(`**${previewPath}`, async (route) => {
      const packet = JSON.parse(route.request().postData() ?? "{}");
      const report = ledgerReport();
      report.contract_version = "portfolio-ledger-preview-v2";
      report.projection_version = "settled-booking-v2";
      report.as_of =
        mismatch === "cutoff" ? "2026-01-01T00:00:00.000001Z" : packet.as_of;
      report.accounts[0].account_id = packet.accounts[0].account_id;
      if (mismatch === "ending") {
        report.ending_statement_at = "2026-01-01T00:00:00.000001Z";
        report.ending_reconciliation = report.ending_reconciliation.map(
          (row) => ({
            ...row,
            account_id: row.account_id ? packet.accounts[0].account_id : null,
          }),
        );
      } else {
        report.status = "OPENING_RECONCILED";
        report.ending_status = "NOT_PROVIDED";
        report.ending_statement_at = null;
        report.ending_reconciliation = [];
      }
      expect(isPortfolioLedgerPreview(report)).toBe(true);
      await route.fulfill({ json: report });
    });
    await page.getByLabel(acknowledgement, { exact: true }).check();
    await page
      .getByRole("button", { name: "Reconcile opening balances", exact: true })
      .click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "could not be verified",
    );
    await expect(
      page.getByLabel("Ledger review result", { exact: true }),
    ).toHaveCount(0);
  });
}

for (const mismatch of ["account", "activity", "duplicate account"] as const) {
  test(`ending form rejects a preview with mismatched ${mismatch} metadata`, async ({
    page,
  }) => {
    await setup(page);
    await page.route(`**${previewPath}`, async (route) => {
      const packet = JSON.parse(route.request().postData() ?? "{}");
      const report = ledgerReport();
      report.contract_version = "portfolio-ledger-preview-v2";
      report.projection_version = "settled-booking-v2";
      report.as_of = packet.as_of;
      report.status = "OPENING_RECONCILED";
      report.ending_status = "NOT_PROVIDED";
      report.ending_statement_at = null;
      report.ending_reconciliation = [];
      report.accounts[0].account_id =
        mismatch === "account"
          ? "77777777-7777-4777-8777-777777777777"
          : packet.accounts[0].account_id;
      report.activity_count = mismatch === "activity" ? 1 : 0;
      if (mismatch === "duplicate account")
        report.accounts.push({ ...report.accounts[0] });
      expect(isPortfolioLedgerPreview(report)).toBe(true);
      await route.fulfill({ json: report });
    });
    await page.getByLabel(acknowledgement, { exact: true }).check();
    await page
      .getByRole("button", { name: "Reconcile opening balances", exact: true })
      .click();
    await expect(
      page.getByText("Opening balances reconciled", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Add ending statement", exact: true })
      .click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "review does not match the source activity and accounts",
    );
    await expect(
      page.getByRole("heading", { name: "Ending statement", exact: true }),
    ).toHaveCount(0);
  });
}

test("activity failures cannot be treated as ending-only differences", async ({
  page,
}) => {
  await setup(page);
  await page.route(`**${previewPath}`, async (route) => {
    const packet = JSON.parse(route.request().postData() ?? "{}");
    const report = ledgerReport();
    report.contract_version = "portfolio-ledger-preview-v2";
    report.projection_version = "settled-booking-v2";
    report.as_of = packet.as_of;
    report.status = "BLOCKED";
    report.ending_status = "MISMATCH";
    report.ending_statement_at = packet.as_of;
    report.accounts[0].account_id = packet.accounts[0].account_id;
    report.ending_reconciliation = report.ending_reconciliation.map((row) => ({
      ...row,
      account_id: row.account_id ? packet.accounts[0].account_id : null,
    }));
    report.issues = [
      {
        code: "NEGATIVE_CASH",
        activity_id: null,
        account_id: null,
        asset_key: "USD",
      },
      {
        code: "ENDING_MISMATCH",
        activity_id: null,
        account_id: null,
        asset_key: "EUR",
      },
    ];
    expect(isPortfolioLedgerPreview(report)).toBe(true);
    await route.fulfill({ json: report });
  });
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(page.getByText("Review blocked", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Edit supported ending statement",
      exact: true,
    }),
  ).toHaveCount(0);
});

test("unsupported reviewed activity stays available in its original file", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const packet = JSON.parse(calls[0].text);
  packet.as_of = "2026-01-31T23:59:59+01:00";
  packet.activity = [
    {
      id: "66666666-6666-4666-8666-666666666666",
      account_id: packet.accounts[0].account_id,
      kind: "CASH_TRANSFER",
      sequence: 1,
      effective_at: "2026-01-15T10:30:00+01:00",
      evidence: {
        source_sha256: "c".repeat(64),
        source_record_id: "synthetic-transfer",
      },
      listing_id: ledgerAnchor.listings[0].listing_id,
      currency: "USD",
      gross_cash: "1",
      fees: "0",
      taxes: "0",
    },
  ];
  const text = JSON.stringify(packet);
  await page.getByLabel("Ledger review JSON", { exact: true }).setInputFiles({
    name: "transfer.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "cannot be edited in the settled activity form",
  );
  await expect(
    page.getByRole("heading", { name: "Settled activity", exact: true }),
  ).toHaveCount(0);
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const savedPath = await (await downloadEvent).path();
  if (!savedPath) throw new Error("Synthetic transfer review missing");
  expect(await readFile(savedPath, "utf8")).toBe(text);
  expect(calls.map((call) => call.path)).toEqual([previewPath, previewPath]);
});

test("restoring the same account cannot reuse an earlier pending hash", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const saved = calls[0].text;
  await page.evaluate(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    const state = window as Window & {
      releaseHash?: (() => void)[];
      finishedHashes?: number;
    };
    state.releaseHash = [];
    state.finishedHashes = 0;
    crypto.subtle.digest = async (...args) => {
      await new Promise<void>((resolve) => state.releaseHash!.push(resolve));
      const digest = await original(...args);
      state.finishedHashes! += 1;
      return digest;
    };
  });
  const statement = page.getByLabel("Hash a private statement file", {
    exact: true,
  });
  await statement.setInputFiles({
    name: "old.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("old"),
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { releaseHash?: (() => void)[] }).releaseHash
            ?.length,
      ),
    )
    .toBe(1);
  await page
    .getByLabel("Replace draft from downloaded opening review JSON", {
      exact: true,
    })
    .setInputFiles({
      name: "opening.json",
      mimeType: "application/json",
      buffer: Buffer.from(saved),
    });
  await expect(
    page.getByLabel("Source document SHA-256", { exact: true }),
  ).toHaveValue("b".repeat(64));
  const newBytes = Buffer.from("new statement");
  await statement.setInputFiles({
    name: "new.txt",
    mimeType: "text/plain",
    buffer: newBytes,
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { releaseHash?: (() => void)[] }).releaseHash
            ?.length,
      ),
    )
    .toBe(2);
  await page.evaluate(() =>
    (window as Window & { releaseHash?: (() => void)[] }).releaseHash![0](),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { finishedHashes?: number }).finishedHashes,
      ),
    )
    .toBe(1);
  await expect(
    page.getByLabel("Source document SHA-256", { exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByText("Hashing private statement…", { exact: true }),
  ).toBeVisible();
  await page.evaluate(() =>
    (window as Window & { releaseHash?: (() => void)[] }).releaseHash![1](),
  );
  await expect(
    page.getByLabel("Source document SHA-256", { exact: true }),
  ).toHaveValue(createHash("sha256").update(newBytes).digest("hex"));
});

test("a guided purchase keeps source evidence and exact amounts through download and restoration", async ({
  page,
}, info) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await page
    .getByLabel("Review cutoff timestamp", { exact: true })
    .fill("2026-01-31T23:59:59+01:00");
  await page
    .getByRole("button", { name: "Add activity record", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(JSON.parse(calls[0].text).accounts[0].account_id);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("BUY");
  await expect(
    page.getByRole("combobox", { name: "Type", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Booking timestamp", { exact: true })
    .fill("2026-01-15T10:30:00+01:00");
  await page.getByLabel("Sequence", { exact: true }).fill("1");
  await page.getByLabel("Currency", { exact: true }).fill("USD");
  await page
    .getByRole("combobox", { name: "Listing", exact: true })
    .selectOption(ledgerAnchor.listings[0].listing_id);
  await page.getByLabel("Quantity", { exact: true }).fill("0.5000000000");
  await page
    .getByLabel("Gross settlement cash", { exact: true })
    .fill("10.0000000000");
  await page.getByLabel("Fees", { exact: true }).fill("0.20");
  await page.getByLabel("Taxes", { exact: true }).fill("0.05");
  await page.getByLabel("Trade date", { exact: true }).fill("2026-01-13");
  await page.getByLabel("Settlement date", { exact: true }).fill("2026-01-15");
  await page
    .getByLabel("Source document SHA-256", { exact: true })
    .last()
    .fill("c".repeat(64));
  await page
    .getByLabel("Source record reference", { exact: true })
    .fill("synthetic-purchase");
  await page
    .getByRole("heading", { name: "Settled activity", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("trade-entry.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(JSON.parse(calls[1].text).activity[0]).toMatchObject({
    kind: "BUY",
    quantity: "0.5000000000",
    gross_cash: "10.0000000000",
    fees: "0.20",
    taxes: "0.05",
    trade_date: "2026-01-13",
    settlement_date: "2026-01-15",
  });
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const savedPath = await (await downloadEvent).path();
  if (!savedPath) throw new Error("Synthetic trade review download missing");
  expect(await readFile(savedPath, "utf8")).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(savedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue(
    "0.5000000000",
  );
  await expect(page.getByLabel("Fees", { exact: true })).toHaveValue("0.20");
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[3].text).toBe(calls[1].text);
  await page.getByLabel("Fees", { exact: true }).fill("0");
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
});

test("guided dividend preserves its received currency and evidence through restoration", async ({
  page,
}, info) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await page
    .getByLabel("Review cutoff timestamp", { exact: true })
    .fill("2026-01-31T23:59:59+01:00");
  await page
    .getByRole("button", { name: "Add activity record", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(JSON.parse(calls[0].text).accounts[0].account_id);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("DIVIDEND");
  await expect(
    page.getByText(/Do not enter the same withholding again as a separate tax/),
  ).toBeVisible();
  await page
    .getByLabel("Booking timestamp", { exact: true })
    .fill("2026-01-15T10:30:00+01:00");
  await page.getByLabel("Sequence", { exact: true }).fill("1");
  await page.getByLabel("Received cash currency", { exact: true }).fill("EUR");
  await page
    .getByRole("combobox", { name: "Listing", exact: true })
    .selectOption(ledgerAnchor.listings[0].listing_id);
  await page
    .getByLabel("Gross dividend cash", { exact: true })
    .fill("1.2500000000");
  await page.getByLabel("Fees", { exact: true }).fill("0");
  await page.getByLabel("Taxes withheld", { exact: true }).fill("0.1500000000");
  await page
    .getByLabel("Source document SHA-256", { exact: true })
    .last()
    .fill("c".repeat(64));
  await page
    .getByLabel("Source record reference", { exact: true })
    .fill("synthetic-dividend");
  await page
    .getByRole("heading", { name: "Settled activity", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("dividend-entry.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(JSON.parse(calls[1].text).activity[0]).toMatchObject({
    kind: "DIVIDEND",
    currency: "EUR",
    gross_cash: "1.2500000000",
    fees: "0",
    taxes: "0.1500000000",
  });
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const savedPath = await (await download).path();
  if (!savedPath) throw new Error("Synthetic dividend review download missing");
  expect(await readFile(savedPath, "utf8")).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(savedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(
    page.getByLabel("Received cash currency", { exact: true }),
  ).toHaveValue("EUR");
  await expect(page.getByLabel("Taxes withheld", { exact: true })).toHaveValue(
    "0.1500000000",
  );
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[3].text).toBe(calls[1].text);
  await page.getByLabel("Fees", { exact: true }).fill("0.01");
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
});

test("guided internal cash transfer retains independent debit and receipt evidence", async ({
  page,
}, info) => {
  const calls = await setup(page);
  await page
    .getByRole("button", { name: "Add opening account", exact: true })
    .click();
  const receiver = page.getByRole("group", {
    name: "Opening account 2",
    exact: true,
  });
  await receiver
    .getByLabel("Account name", { exact: true })
    .fill("Synthetic receiving account");
  await receiver
    .getByLabel("Broker name", { exact: true })
    .fill("Synthetic receiving broker");
  await receiver
    .getByLabel("Statement reference", { exact: true })
    .fill("receiving-opening");
  await receiver
    .getByLabel("Source document SHA-256", { exact: true })
    .fill("d".repeat(64));
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const accounts = JSON.parse(calls[0].text).accounts;
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await page
    .getByLabel("Review cutoff timestamp", { exact: true })
    .fill("2026-01-31T23:59:59+01:00");
  await page
    .getByRole("button", { name: "Add activity record", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(accounts[0].account_id);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("CASH_TRANSFER");
  await page
    .getByLabel("Booking timestamp", { exact: true })
    .fill("2026-01-15T10:30:00+01:00");
  await page.getByLabel("Sequence", { exact: true }).fill("1");
  await page.getByLabel("Currency", { exact: true }).fill("USD");
  await page.getByLabel("Amount", { exact: true }).fill("10.0000000000");
  const record = page.getByRole("group", {
    name: "Activity record 1",
    exact: true,
  });
  await record
    .getByLabel("Source document SHA-256", { exact: true })
    .fill("e".repeat(64));
  await record
    .getByLabel("Source record reference", { exact: true })
    .fill("synthetic-debit");
  await record
    .getByRole("combobox", { name: "Destination account", exact: true })
    .selectOption(accounts[1].account_id);
  await record.getByLabel("Destination currency", { exact: true }).fill("USD");
  await record
    .getByLabel("Destination amount", { exact: true })
    .fill("10.0000000000");
  await record
    .getByLabel("Destination booking timestamp", { exact: true })
    .fill("2026-01-15T09:30:00Z");
  await record
    .getByLabel("Destination source document SHA-256", { exact: true })
    .fill("f".repeat(64));
  await record
    .getByLabel("Destination source record reference", { exact: true })
    .fill("synthetic-credit");
  await page
    .getByRole("heading", { name: "Settled activity", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("cash-transfer.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const transfer = JSON.parse(calls[1].text).activity[0];
  expect(transfer).toMatchObject({
    kind: "CASH_TRANSFER",
    amount: "10.0000000000",
    destination: {
      account_id: accounts[1].account_id,
      amount: "10.0000000000",
      effective_at: "2026-01-15T09:30:00Z",
      evidence: {
        source_sha256: "f".repeat(64),
        source_record_id: "synthetic-credit",
      },
    },
  });
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const savedPath = await (await download).path();
  if (!savedPath) throw new Error("Synthetic transfer review download missing");
  expect(await readFile(savedPath, "utf8")).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(savedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(
    page.getByLabel("Destination amount", { exact: true }),
  ).toHaveValue("10.0000000000");
  await expect(
    page.getByLabel("Destination source record reference", { exact: true }),
  ).toHaveValue("synthetic-credit");
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[3].text).toBe(calls[1].text);
  await page.getByLabel("Destination amount", { exact: true }).fill("11");
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
});

test("guided security transfer preserves independent listing evidence and unavailable basis", async ({
  page,
}, info) => {
  const calls = await setup(page);
  await page
    .getByRole("button", { name: "Add opening account", exact: true })
    .click();
  const receiver = page.getByRole("group", {
    name: "Opening account 2",
    exact: true,
  });
  await receiver
    .getByLabel("Account name", { exact: true })
    .fill("Synthetic receiving account");
  await receiver
    .getByLabel("Broker name", { exact: true })
    .fill("Synthetic receiving broker");
  await receiver
    .getByLabel("Statement reference", { exact: true })
    .fill("receiving-opening");
  await receiver
    .getByLabel("Source document SHA-256", { exact: true })
    .fill("d".repeat(64));
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const accounts = JSON.parse(calls[0].text).accounts;
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await page
    .getByLabel("Review cutoff timestamp", { exact: true })
    .fill("2026-01-31T23:59:59+01:00");
  await page
    .getByRole("button", { name: "Add activity record", exact: true })
    .click();
  await expect(page.getByLabel("Currency", { exact: true })).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(accounts[0].account_id);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("SECURITY_TRANSFER");
  await page
    .getByLabel("Booking timestamp", { exact: true })
    .fill("2026-01-15T10:30:00+01:00");
  await page.getByLabel("Sequence", { exact: true }).fill("1");
  await page
    .getByRole("combobox", { name: "Listing", exact: true })
    .selectOption(ledgerAnchor.listings[0].listing_id);
  await page.getByLabel("Quantity", { exact: true }).fill("0.5000000000");
  const record = page.getByRole("group", {
    name: "Activity record 1",
    exact: true,
  });
  await record
    .getByLabel("Source document SHA-256", { exact: true })
    .fill("e".repeat(64));
  await record
    .getByLabel("Source record reference", { exact: true })
    .fill("synthetic-security-debit");
  await record
    .getByRole("combobox", { name: "Destination account", exact: true })
    .selectOption(accounts[1].account_id);
  await record
    .getByRole("combobox", { name: "Destination listing", exact: true })
    .selectOption(ledgerAnchor.listings[0].listing_id);
  await record
    .getByLabel("Destination quantity", { exact: true })
    .fill("0.5000000000");
  await record
    .getByLabel("Destination booking timestamp", { exact: true })
    .fill("2026-01-15T09:30:00Z");
  await record
    .getByLabel("Destination source document SHA-256", { exact: true })
    .fill("f".repeat(64));
  await record
    .getByLabel("Destination source record reference", { exact: true })
    .fill("synthetic-security-credit");
  const basis = page.getByLabel(
    "I understand acquisition basis and gains are unavailable in this transfer review.",
    { exact: true },
  );
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "unavailable-basis acknowledgement",
  );
  expect(calls).toHaveLength(1);
  await basis.check();
  await page
    .getByRole("heading", { name: "Settled activity", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("security-transfer.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const item = JSON.parse(calls[1].text).activity[0];
  expect(item).toMatchObject({
    kind: "SECURITY_TRANSFER",
    basis_status: "UNAVAILABLE",
    quantity: "0.5000000000",
    destination: {
      listing_id: ledgerAnchor.listings[0].listing_id,
      quantity: "0.5000000000",
      evidence: { source_record_id: "synthetic-security-credit" },
    },
  });
  expect(item).not.toHaveProperty("currency");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const savedPath = await (await download).path();
  if (!savedPath)
    throw new Error("Synthetic security transfer download missing");
  expect(await readFile(savedPath, "utf8")).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(savedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(
    page.getByLabel("Destination quantity", { exact: true }),
  ).toHaveValue("0.5000000000");
  await expect(
    page.getByLabel("Destination source record reference", { exact: true }),
  ).toHaveValue("synthetic-security-credit");
  await expect(basis).toBeChecked();
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[3].text).toBe(calls[1].text);
  await page.getByLabel("Destination quantity", { exact: true }).fill("1");
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
});

async function enterSyntheticNonAnchorPurchase(
  page: Page,
  calls: { path: string; text: string }[],
) {
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await page.getByLabel("Exact listing ticker", { exact: true }).fill("SYNNEW");
  await page.getByLabel("Exact listing ticker", { exact: true }).press("Enter");
  await expect(
    page.getByText(
      "Some matching listings lack a supported currency and are unavailable for ledger review.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/SYNNEW · NYSE · USD · ETF · Demo data/),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Use this listing", exact: true })
    .click();
  await expect(page.getByLabel("Additional selected listings")).toContainText(
    "Demo data at lookup",
  );
  await page
    .getByLabel("Review cutoff timestamp", { exact: true })
    .fill("2026-01-31T23:59:59+01:00");
  await page
    .getByRole("button", { name: "Add activity record", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(JSON.parse(calls[0].text).accounts[0].account_id);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("BUY");
  await page
    .getByLabel("Booking timestamp", { exact: true })
    .fill("2026-01-15T10:30:00+01:00");
  await page.getByLabel("Sequence", { exact: true }).fill("1");
  await page.getByLabel("Currency", { exact: true }).fill("USD");
  await page
    .getByRole("combobox", { name: "Listing", exact: true })
    .selectOption(extraListing.listing_id);
  await page.getByLabel("Quantity", { exact: true }).fill("0.5000000000");
  await page.getByLabel("Gross settlement cash", { exact: true }).fill("10.00");
  await page.getByLabel("Fees", { exact: true }).fill("0.20");
  await page.getByLabel("Taxes", { exact: true }).fill("0.05");
  await page.getByLabel("Trade date", { exact: true }).fill("2026-01-13");
  await page.getByLabel("Settlement date", { exact: true }).fill("2026-01-15");
  await page
    .getByLabel("Source document SHA-256", { exact: true })
    .last()
    .fill("c".repeat(64));
  await page
    .getByLabel("Source record reference", { exact: true })
    .fill("new-purchase");
}

test("a reviewed non-anchor listing survives activity and ending reconciliation", async ({
  page,
}, info) => {
  const calls = await setup(page);
  await enterSyntheticNonAnchorPurchase(page, calls);
  await page
    .getByRole("heading", { name: "Settled activity", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("non-anchor-listing.png"),
    fullPage: true,
    scale: "css",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(JSON.parse(calls[1].text).activity[0].listing_id).toBe(
    extraListing.listing_id,
  );
  await page
    .getByRole("button", { name: "Inspect source evidence", exact: true })
    .click();
  const drawer = page.getByRole("dialog");
  await drawer
    .getByText("Preview listing identities (2)", { exact: true })
    .click();
  await expect(
    drawer.getByText(`Listing ${extraListing.listing_id}`, { exact: true }),
  ).toBeVisible();
  await expect(
    drawer.getByText(`Identity source ${extraListing.identity_source_ref}`, {
      exact: true,
    }),
  ).toBeVisible();
  await drawer
    .getByRole("button", { name: "Close details", exact: true })
    .click();
  const activityDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const activityPath = await (await activityDownload).path();
  if (!activityPath) throw new Error("Synthetic activity download missing");
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(activityPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[2].text).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Edit supported activity", exact: true })
    .click();
  await expect(page.getByLabel("Additional selected listings")).toContainText(
    "Demo status unavailable in preview; search to recheck",
  );
  await expect(
    page.getByRole("combobox", { name: "Listing", exact: true }),
  ).toHaveValue(extraListing.listing_id);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(calls[3].text).toBe(calls[1].text);
  await page
    .getByRole("button", { name: "Add ending statement", exact: true })
    .click();
  await page
    .getByLabel("Statement SHA-256", { exact: true })
    .fill("d".repeat(64));
  await page
    .getByLabel("Statement record reference", { exact: true })
    .fill("ending");
  for (const [index, listing, quantity] of [
    [1, ledgerAnchor.listings[0].listing_id, "2.5000000000"],
    [2, extraListing.listing_id, "0.5000000000"],
  ] as const) {
    await page
      .getByRole("button", { name: "Add ending position", exact: true })
      .click();
    await page
      .getByRole("combobox", {
        name: `Ending position ${index} listing`,
        exact: true,
      })
      .selectOption(listing);
    await page
      .getByLabel(`Ending position ${index} quantity`, { exact: true })
      .fill(quantity);
  }
  for (const [index, currency, balance] of [
    [1, "USD", "89.7500000000"],
    [2, "EUR", "0"],
  ] as const) {
    await page
      .getByRole("button", { name: "Add ending cash", exact: true })
      .click();
    await page
      .getByLabel(`Ending cash ${index} currency`, { exact: true })
      .fill(currency);
    await page
      .getByLabel(`Ending cash ${index} balance`, { exact: true })
      .fill(balance);
  }
  await page
    .getByLabel(
      "I confirm these ending observations are effective at the review cutoff.",
      { exact: true },
    )
    .check();
  await page
    .getByRole("button", { name: "Reconcile ending statement", exact: true })
    .click();
  await expect(
    page.getByText("Ending statement reconciled", { exact: true }),
  ).toBeVisible();
  expect(
    JSON.parse(calls[4].text).ending_statement.accounts[0].positions[1]
      .listing_id,
  ).toBe(extraListing.listing_id);
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download private review JSON", exact: true })
    .click();
  const savedPath = await (await download).path();
  if (!savedPath) throw new Error("Synthetic ending download missing");
  await page
    .getByRole("button", { name: "Discard ending statement", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Ledger review JSON", { exact: true })
    .setInputFiles(savedPath);
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(
    page.getByText("Ending statement reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Edit supported ending statement",
      exact: true,
    })
    .click();
  await expect(
    page.getByLabel("Additional selected ending listings"),
  ).toContainText("Demo status unavailable in preview; search to recheck");
  await expect(
    page.getByRole("combobox", {
      name: "Ending position 2 listing",
      exact: true,
    }),
  ).toHaveValue(extraListing.listing_id);
});

test("a changed listing identity blocks the selected non-anchor review", async ({
  page,
}) => {
  const calls = await setup(page, 200, true);
  await enterSyntheticNonAnchorPurchase(page, calls);
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "listing identity is missing or changed",
  );
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Candidate reason", exact: true }),
  ).toHaveCount(0);
});

test("a pending listing lookup cannot update a discarded activity editor", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested = false;
  await page.route("**/ledger/listings?**", async (route) => {
    requested = true;
    await gate;
    try {
      await route.fulfill({
        json: {
          results: [
            {
              ...extraListing,
              security_name: "Synthetic fund",
              company_name: null,
              share_class: null,
              is_demo: true,
            },
          ],
          truncated: false,
          unsupported_results: false,
        },
      });
    } catch {
      /* abandoned request */
    }
  });
  await page.getByLabel("Exact listing ticker", { exact: true }).fill("SYNNEW");
  await page
    .getByRole("button", { name: "Search listings", exact: true })
    .click();
  await expect.poll(() => requested).toBe(true);
  await page
    .getByRole("button", { name: "Discard activity", exact: true })
    .click();
  release?.();
  await expect(page.getByText("Synthetic fund", { exact: true })).toHaveCount(
    0,
  );
  expect(calls).toHaveLength(1);
});

test("uploaded activity-only listing cannot disappear from preview identity evidence", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  const packet = JSON.parse(calls[0].text);
  packet.as_of = "2026-01-31T23:59:59+01:00";
  packet.activity = [
    {
      id: "99999999-9999-4999-8999-999999999999",
      account_id: packet.accounts[0].account_id,
      kind: "DIVIDEND",
      sequence: 1,
      effective_at: "2026-01-15T10:30:00+01:00",
      evidence: {
        source_sha256: "c".repeat(64),
        source_record_id: "activity-only",
      },
      listing_id: "88888888-8888-4888-8888-888888888888",
      currency: "USD",
      gross_cash: "1",
      fees: "0",
      taxes: "0",
    },
  ];
  await page.route(`**${previewPath}`, async (route) => {
    const report = ledgerReport();
    report.contract_version = "portfolio-ledger-preview-v2";
    report.projection_version = "settled-booking-v2";
    report.status = "OPENING_RECONCILED";
    report.ending_status = "NOT_PROVIDED";
    report.ending_statement_at = null;
    report.ending_reconciliation = [];
    report.as_of = packet.as_of;
    report.activity_count = 1;
    report.accounts[0].account_id = packet.accounts[0].account_id;
    expect(isPortfolioLedgerPreview(report)).toBe(true);
    await route.fulfill({ json: report });
  });
  await page.getByLabel("Ledger review JSON", { exact: true }).setInputFiles({
    name: "activity-only.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(packet)),
  });
  await page
    .getByRole("button", { name: "Validate and reconcile", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "listing identity is missing or changed",
  );
  await expect(
    page.getByLabel("Ledger review result", { exact: true }),
  ).toHaveCount(0);
});

test("approved screenshot enters a reconciled ledger review without retyping the dividend", async ({
  page,
}) => {
  const calls = await setup(page);
  const receipt = {
    id: "88888888-8888-4888-8888-888888888888",
    portfolio_id: ledgerPortfolioId,
    approved_at: "2026-01-30T09:00:00Z",
    draft: {
      source_sha256: "d".repeat(64),
      account_label: "Synthetic custody",
      broker_reference: "SYN-123",
      kind: "DIVIDEND",
      booking_date: "2026-01-15",
      currency: "EUR",
      listing_id: ledgerAnchor.listings[0].listing_id,
      gross_cash: "2.10",
      fees: "0",
      taxes: "1",
    },
    listing: ledgerAnchor.listings[0],
    cash_effect: "1.1",
    quantity_effect: null,
    review_sha256: "e".repeat(64),
  };
  await page.route("**/activity-captures", (route) =>
    route.fulfill({ json: { items: [receipt], has_more: false } }),
  );
  await page.getByLabel(acknowledgement, { exact: true }).check();
  await page
    .getByRole("button", { name: "Reconcile opening balances", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add settled activity", exact: true })
    .click();
  await page
    .getByText("Add from approved screenshots", { exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Approved transaction", exact: true })
    .selectOption(receipt.id);
  await page
    .getByRole("button", { name: "Add to review", exact: true })
    .click();
  const entry = page.getByRole("group", {
    name: "Activity record 1",
    exact: true,
  });
  await expect(
    entry.getByText("Dividend · SYNF", { exact: true }),
  ).toBeVisible();
  await expect(entry).toContainText("Gross 2.10 EUR · Fees 0 · Tax 1");
  await expect(
    entry.getByRole("combobox", { name: "Account", exact: true }),
  ).toHaveValue("");
  await expect(entry.getByLabel("Booking timestamp")).toHaveValue(
    "2026-01-15T",
  );
  await expect(
    page.getByRole("option", { name: /SYN-123 · In this review/ }),
  ).toHaveAttribute("disabled", "");
  await expect(
    page.getByRole("button", { name: "Add to review", exact: true }),
  ).toBeDisabled();
  expect(calls).toHaveLength(1);
  const accountId = JSON.parse(calls[0].text).accounts[0].account_id;
  await entry
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption(accountId);
  await entry.getByLabel("Booking timestamp").fill("2026-01-15T15:40:00+01:00");
  await page
    .getByLabel("Review cutoff timestamp")
    .fill("2026-01-31T23:59:59+01:00");
  await page
    .getByRole("button", { name: "Review activity", exact: true })
    .click();
  await expect(
    page.getByText("Opening balances reconciled", { exact: true }),
  ).toBeVisible();
  expect(JSON.parse(calls[1].text).activity).toEqual([
    {
      id: receipt.id,
      account_id: accountId,
      kind: "DIVIDEND",
      sequence: 1,
      effective_at: "2026-01-15T15:40:00+01:00",
      currency: "EUR",
      listing_id: receipt.listing.listing_id,
      gross_cash: "2.10",
      fees: "0",
      taxes: "1",
      evidence: {
        source_sha256: receipt.draft.source_sha256,
        source_record_id: "booking",
      },
    },
  ]);
});
