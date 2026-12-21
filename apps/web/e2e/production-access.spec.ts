import { readdirSync, readFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  modelId,
  malformedModelId,
  revisionId,
} from "./fixtures/dcf-sensitivity.mjs";

test.skip(
  process.env.E2E_MANAGED_PRODUCTION_SERVER !== "1",
  "Use --managed-production with its isolated HTTPS source.",
);

test("visitors can browse all eight portfolio tabs without access to the private workspace", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(75000);
  const url = new URL("/portfolio/visitor", baseURL);
  const response = await fetch(url);
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain("Sunrise Manufacturing");
  expect(html).not.toContain(process.env.API_ACCESS_TOKEN!);
  expect(html).not.toContain("base_market_value");
  expect(html).not.toContain("portfolio_id");
  expect((await fetch(url, { method: "POST" })).status).toBe(401);
  expect(
    (await fetch(new URL("/api/research/portfolios", baseURL))).status,
  ).toBe(401);
  await page.goto("/portfolio");
  await page.getByRole("link", { name: "Visitor view", exact: true }).click();
  await expect(page).toHaveURL(url.href);
  const tabs = page.getByRole("navigation", { name: "Portfolio sections" });
  const names = [
    "Overview",
    "Holdings",
    "Allocation",
    "Strategy",
    "Calendar",
    "Risk",
    "Review",
    "Transaction history",
  ];
  await expect(tabs.getByRole("link")).toHaveText(names);
  await expect
    .poll(() => tabs.evaluate((nav) => nav.scrollWidth <= nav.clientWidth))
    .toBe(true);
  const checkPublic = async () => {
    await expect(
      page.getByRole("link", {
        name: /Add transaction|Review ledger|Confirm holdings/,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: /save|edit|delete|approve|accept|publish|refresh|run agent/i,
      }),
    ).toHaveCount(0);
    await expect(
      page.locator('form,textarea,[contenteditable="true"],input[type=file]'),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expect(await page.locator("main").innerText()).not.toMatch(
      /€|\$|\bEUR\b|\bUSD\b|base_market_value|quantity|private note/i,
    );
  };
  const open = async (name: string) => {
    const link = tabs.getByRole("link", { name, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
  };
  await expect(
    page.getByRole("heading", { name: "Portfolio performance" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Drawdown", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Drawdown", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "technology", exact: true }).click();
  await expect(page.getByText("Industrial automation")).toBeVisible();
  await checkPublic();
  await open("Holdings");
  await expect(page.getByText("18.76%")).toBeVisible();
  await expect(page.getByText("Example Global Equity Index ETF")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search holdings" }).fill("ora");
  await expect(page.getByText("Orange Grove Retail")).toBeVisible();
  await expect(page.getByText("18.76%")).toHaveCount(0);
  await checkPublic();
  await open("Allocation");
  await page.getByRole("button", { name: "With targets only" }).click();
  await expect(page.getByText("No target")).toHaveCount(0);
  await expect(page.locator("main")).toContainText("-2.76 pp");
  await checkPublic();
  await open("Strategy");
  await expect(page.getByText("15.00%")).toBeVisible();
  await checkPublic();
  await open("Calendar");
  await expect(page.getByText("Expected results")).toBeVisible();
  await page.getByRole("link", { name: "Previous month" }).click();
  await expect(page).toHaveURL(/month=/);
  await expect(page.getByText("10-Q")).toBeVisible();
  await checkPublic();
  await open("Risk");
  await expect(page.getByText("Portfolio volatility")).toBeVisible();
  await page.getByRole("link", { name: "6M" }).click();
  await expect(page.getByRole("link", { name: "6M" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await checkPublic();
  await open("Review");
  await page
    .getByRole("combobox", { name: "Review status" })
    .selectOption("Keep");
  await expect(page.getByText("Example Biotech")).toBeVisible();
  await expect(page.getByText("Sunrise Manufacturing")).toHaveCount(0);
  await checkPublic();
  await open("Transaction history");
  await expect(page.getByText("75.00%")).toBeVisible();
  await checkPublic();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Transaction history" }),
  ).toBeVisible();
  await open("Overview");
  await expect(
    page.getByRole("heading", { name: "Largest holdings" }),
  ).toBeVisible();
});

test("the public landing page and its assets open without credentials", async ({
  baseURL,
}) => {
  const page = await fetch(new URL("/", baseURL));
  expect(page.status).toBe(200);
  expect(page.headers.get("content-type")).toContain("text/html");
  const hub = await page.text();
  for (const route of [
    "/portfolio",
    "/lf-detail",
    "/lean-or-leave",
    "/stud-finder",
  ]) {
    expect(hub).toContain('href="' + route + '"');
  }
  const portfolio = await fetch(new URL("/portfolio", baseURL));
  expect(portfolio.status).toBe(200);
  expect(await portfolio.text()).toContain('href="/portfolio/overview"');
  const detailing = await fetch(new URL("/lf-detail", baseURL));
  expect(detailing.status).toBe(200);
  const factory = await fetch(new URL("/lean-or-leave", baseURL));
  expect(factory.status).toBe(200);
  expect(await factory.text()).toContain('href="/lean-or-leave/spiel"');
  const stud = await fetch(new URL("/stud-finder", baseURL));
  expect(stud.status).toBe(200);
  expect(await stud.text()).toContain("StudFinder");
  const files = readdirSync(new URL("../public/landing/", import.meta.url));
  for (const asset of files) {
    const response = await fetch(new URL(`/landing/${asset}`, baseURL), {
      method: "HEAD",
    });
    expect(response.status, asset).toBe(200);
    if (asset.endsWith(".webp")) {
      expect(response.headers.get("content-type"), asset).toContain(
        "image/webp",
      );
    }
  }
});

test("production access rejects absent and incorrect credentials on pages and proxy routes", async ({
  baseURL,
}) => {
  for (const pathname of [
    "/portfolio/overview",
    "/portfolio/research",
    "/portfolio?portfolio=selected",
    "/stud-finder/feature",
    "/lean-or-leave/spiel",
    "/?portfolio=selected",
    "/landing/unlisted.json",
    "/api/health",
    "/plants",
    "/api/plants/analyze",
    `/api/research/financial-models/${modelId}/sensitivity?base_revision_id=${revisionId}`,
  ]) {
    const response = await fetch(new URL(pathname, baseURL));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Basic");
    expect(response.headers.get("cache-control")).toBe("no-store");
  }
  expect(
    (
      await fetch(new URL("/portfolio/overview", baseURL), {
        headers: { authorization: "Basic aW52YWxpZDppbnZhbGlk" },
      })
    ).status,
  ).toBe(401);
});

test("production access forwards authenticated read-only sensitivity through verified HTTPS", async ({
  request,
}) => {
  expect((await request.get("/portfolio/overview")).status()).toBe(200);
  const endpoint = `/api/research/financial-models/${modelId}/sensitivity`;
  const response = await request.get(
    `${endpoint}?base_revision_id=${revisionId}&password=discarded`,
  );
  expect(response.status()).toBe(200);
  const payload = await response.json();
  expect(payload.model_id).toBe(modelId);
  expect(payload.revision_id).toBe(revisionId);
  expect(payload.cells).toHaveLength(9);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect((await request.get(endpoint)).status()).toBe(400);
  expect(
    (await request.get(`${endpoint}?base_revision_id=${modelId}`)).status(),
  ).toBe(409);
  expect((await request.post(endpoint, { data: {} })).status()).toBe(404);
  expect(
    (
      await request.get(
        `/api/research/financial-models/${malformedModelId}/sensitivity?base_revision_id=${revisionId}`,
      )
    ).status(),
  ).toBe(503);
  const direct = await request.get(
    `${process.env.API_BASE_URL}/v1/financial-models/${modelId}/sensitivity?base_revision_id=${revisionId}`,
  );
  expect(direct.status()).toBe(401);
});

test("production access retains certificate trust and hostname validation", async () => {
  const url = `${process.env.API_BASE_URL}/health/live`;
  const ca = readFileSync(path.join(process.env.E2E_TLS_DIRECTORY!, "ca.pem"));
  const failure = (options: { ca: Buffer | Buffer[]; servername?: string }) =>
    new Promise<string>((resolve) => {
      const request = httpsRequest(url, options, (response) => {
        response.resume();
        resolve("unexpected-success");
      });
      request.on("error", (error: NodeJS.ErrnoException) =>
        resolve(error.code ?? "unknown"),
      );
      request.end();
    });
  expect(await failure({ ca, servername: "wrong-host.invalid" })).toBe(
    "ERR_TLS_CERT_ALTNAME_INVALID",
  );
  expect([
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
    "SELF_SIGNED_CERT_IN_CHAIN",
  ]).toContain(await failure({ ca: [] }));
});
test("public company research stays read only across listings, views and direct links", async ({
  page,
}) => {
  test.setTimeout(100000);
  const privateRequests: string[] = [];
  page.on("request", (r) => {
    if (
      new URL(r.url()).pathname.startsWith("/api/research") ||
      r.method() !== "GET"
    )
      privateRequests.push(r.method());
  });
  const nav = page.getByRole("navigation", { name: "Visitor workspace" });
  const active = async () => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.locator("form,textarea,[contenteditable=true],input[type=file]"),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: /save|edit|delete|approve|accept proposal|publish|refresh|run agent|discuss/i,
      }),
    ).toHaveCount(0);
    expect(await page.locator("main").innerText()).not.toMatch(
      /cost basis|portfolio value|quantity|private note|ledger|agent proposal/i,
    );
  };
  await page.goto("/portfolio/visitor?tab=holdings");
  await expect(nav.getByRole("link")).toHaveText([
    "Portfolio",
    "Universe",
    "Company",
    "Modeling",
    "Research",
  ]);
  await expect(page.getByRole("link", { name: /Index ETF/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Sunrise Manufacturing" }).click();
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveText([
    "Overview",
    "Financials",
    "Valuation",
    "Business mix",
    "Prices & history",
    "Thesis & risks",
    "Filings & evidence",
  ]);
  await expect(page.getByText(/18.76% of portfolio/)).toBeVisible();
  await expect(page.getByText("US$92.00", { exact: true })).toBeVisible();
  await active();
  const panel = page.getByRole("tabpanel");
  const open = async (name: string) => {
    const tab = page.getByRole("tab", { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await active();
  };
  await open("Financials");
  await expect(
    panel.getByRole("region", { name: "Financial and operating data" }),
  ).toContainText("Operating profit");
  await panel.getByLabel("Reporting period").selectOption("quarterly");
  await expect(
    panel.getByRole("region", { name: "Financial and operating data" }),
  ).toContainText("Quarterly sales");
  await panel.getByLabel("Reporting period").selectOption("segment");
  await expect(
    panel.getByRole("region", { name: "Financial and operating data" }),
  ).toContainText("Industrial robotics");
  await open("Business mix");
  await expect(
    panel.getByRole("region", { name: "Financial and operating data" }),
  ).toContainText("Industrial robotics");
  await open("Prices & history");
  await expect(panel.getByLabel("Price history")).toBeVisible();
  await open("Valuation");
  await expect(panel.getByText(/Recurring service contracts/)).toBeVisible();
  await panel.getByRole("button", { name: /Bull/ }).click();
  await expect(panel.getByText(/New production lines/)).toBeVisible();
  await expect(
    panel.getByRole("region", { name: "Forecast assumptions" }),
  ).toContainText("15%");
  await open("Thesis & risks");
  await expect(page).toHaveURL(/view=thesis/);
  await page.reload();
  await expect(panel.getByText(/Technicians service/)).toBeVisible();
  await expect(
    panel.getByLabel("Annual revenue", { exact: true }).first(),
  ).toBeVisible();
  await active();
  await open("Filings & evidence");
  await expect(
    panel.getByRole("link", { name: "Open source" }),
  ).toHaveAttribute("rel", "noopener noreferrer");
  await page.goBack();
  await expect(panel.getByText(/Technicians service/)).toBeVisible();
  await page.getByRole("link", { name: "SRM · XETRA" }).click();
  await expect(panel.getByText(/No investment paper/)).toBeVisible();
  await expect(page.getByText(/Technicians service/)).toHaveCount(0);
  await nav.getByRole("link", { name: "Universe" }).click();
  await page.getByLabel("Search companies").fill("winter");
  await page.getByRole("link", { name: "Winter Research" }).click();
  await expect(panel.getByText(/No price history/)).toBeVisible();
  await nav.getByRole("link", { name: "Modeling" }).click();
  await page.getByRole("link", { name: /Sunrise Manufacturing/ }).click();
  await expect(panel.getByText(/Recurring service contracts/)).toBeVisible();
  await nav.getByRole("link", { name: "Research" }).click();
  await page.getByLabel("Publication type").selectOption("Investment paper");
  await page.getByRole("link", { name: /Sunrise Manufacturing/ }).click();
  await expect(panel.getByText(/Technicians service/)).toBeVisible();
  const response = await page.goto(page.url());
  const html = await response!.text();
  expect(html).not.toContain(process.env.API_ACCESS_TOKEN!);
  expect(html).not.toMatch(
    /portfolio_id|base_market_value|company_id|revision_id|source_reference|user_[a-z0-9]{20,}/i,
  );
  await page.goto(
    "/portfolio/visitor?section=company&issuer=private&listing=none&view=valuation",
  );
  await expect(page.getByText(/couldn’t be loaded/)).toBeVisible();
  expect(privateRequests).toEqual([]);
});
