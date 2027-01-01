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
  const requests: string[] = [];
  page.on("request", (r) => {
    if (
      new URL(r.url()).pathname.startsWith("/api/research/") ||
      r.method() !== "GET"
    )
      requests.push(r.method());
  });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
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
  await expect(
    page.getByRole("heading", { name: "Portfolio at a glance" }),
  ).toBeVisible();
  const masked = page.getByRole("img", { name: "Private portfolio value" });
  await expect(masked).toBeVisible();
  await expect(masked.locator("[aria-hidden]")).toHaveCSS("filter", /blur/);
  await expect(masked).not.toContainText(/\d/);
  await expect(
    page.getByRole("button", { name: "Value", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Dividends", exact: true }),
  ).toBeDisabled();
  const checkPublic = async () => {
    await expect(
      page.getByRole("link", {
        name: /Add transaction|Review ledger|Confirm holdings/,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: /save|edit|delete|approve|accept\b|publish|refresh|run agent/i,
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
      /base_market_value|portfolio_id|cost_basis|private note|ledger|agent proposals/i,
    );
    for (const node of await page.locator("main [data-masked]").all()) {
      expect(await node.evaluate((el) => el.textContent)).not.toMatch(
        /[0-9€$]/,
      );
    }
    await expect(
      page.locator(
        'main a[href^="/portfolio/"]:not([href^="/portfolio/visitor"])',
      ),
    ).toHaveCount(0);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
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
    page.getByRole("button", { name: "Drawdown", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Primary business exposure" }).click();
  await expect(
    page.getByRole("button", { name: /Industrial automation,.*contributors/ }),
  ).toBeVisible();
  await checkPublic();
  await open("Holdings");
  const holding = page.getByRole("row", {
    name: /Position details for SUN NYSE/,
  });
  await expect(holding).toContainText("18.76%");
  await expect(holding.locator("[data-masked]:visible").first()).toBeVisible();
  const inspect = page.getByRole("button", {
    name: "Position details for SUN NYSE",
  });
  await inspect.click();
  await expect(
    page
      .getByText(/80\.25/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Private share count" }).first(),
  ).toBeVisible();
  await inspect.click();
  await expect(
    page
      .getByRole("button", { name: "Position details for MKT" })
      .getByText("Example Global Equity Index ETF"),
  ).toBeVisible();
  await page.getByRole("searchbox", { name: "Find a position" }).fill("ora");
  await expect(
    page
      .getByRole("button", { name: "Position details for ORA" })
      .getByText("Orange Grove Retail"),
  ).toBeVisible();
  await expect(page.getByText("18.76%")).toHaveCount(0);
  await checkPublic();
  await open("Allocation");
  await page.getByRole("button", { name: "With targets only" }).click();
  await expect(page.getByText("No target")).toHaveCount(0);
  await expect(page.locator("main")).toContainText("-2.76 pp");
  await checkPublic();
  await open("Strategy");
  await expect(page.getByText("15.00% p.a.")).toBeVisible();
  await checkPublic();
  await open("Calendar");
  await expect(page.getByText("Expected results")).toBeVisible();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page).toHaveURL(/month=/);
  await expect(
    page.getByRole("button", { name: /SUN.*10-Q|Sunrise Manufacturing 10-Q/i }),
  ).toBeVisible();
  await checkPublic();
  await open("Risk");
  await expect(page.getByText("21.62%").first()).toBeVisible();
  await page.getByRole("button", { name: "6M" }).click();
  await expect(page.getByRole("button", { name: "6M" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await checkPublic();
  await open("Review");
  const review = page.getByRole("list", { name: "Review items" });
  await expect(review).toContainText("Sunrise Manufacturing");
  await page.getByRole("button", { name: "Recent changes" }).click();
  await expect(review).toContainText("Example Biotech");
  await expect(review).toContainText("Keep");
  await expect(review).not.toContainText("Sunrise Manufacturing");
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
    page.getByRole("heading", { name: "Largest exposures" }),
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
    "/portfolio/visitor",
    "/lf-detail",
    "/lean-lab",
    "/plants",
    "/malatelier",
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
  expect(new URL(factory.url).pathname).toBe("/lean-lab");
  const lab = await factory.text();
  expect(lab).toContain("Factory Twin");
  expect(lab).toContain("Lean or Leave");
  expect(hub).not.toContain("stud-finder");
  for (const path of ["/stud-finder", "/stud-finder/feature"]) {
    const retired = await fetch(new URL(path, baseURL), { redirect: "manual" });
    expect(retired.status).toBe(307);
    expect(new URL(retired.headers.get("location")!, baseURL).pathname).toBe(
      "/",
    );
  }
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
    "/lean-or-leave/spiel",
    "/lean-lab/lean-or-leave",
    "/api/lean-or-leave/factory-twin",
    "/?portfolio=selected",
    "/landing/unlisted.json",
    "/api/health",
    "/plants",
    "/malatelier",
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
  const nav = page.getByRole("navigation", {
    name: /^(Main|Quick) navigation$/,
  });
  const main = page.getByRole("main");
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
    await expect(
      main.locator('a[href^="/portfolio/"]:not([href^="/portfolio/visitor"])'),
    ).toHaveCount(0);
    expect(await page.locator("main").innerText()).not.toMatch(
      /cost basis|portfolio value|quantity|private note|ledger|agent proposal/i,
    );
  };
  await page.goto("/portfolio/visitor?tab=holdings");
  for (const name of ["Portfolio", "Universe", "Research"]) {
    await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await expect(main.getByRole("link", { name: /Index ETF/ })).toHaveCount(0);
  await main.getByRole("link", { name: "Sunrise Manufacturing" }).click();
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
  await expect(page.getByText("18.76%", { exact: true })).toBeVisible();
  await expect(page.getByText(/\$92.00 per share/)).toBeVisible();
  await active();
  const panel = page.getByRole("tabpanel");
  const open = async (name: string) => {
    const tab = page.getByRole("tab", { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await active();
  };
  const priceWindow = panel.getByRole("group", {
    name: "Closing price window",
  });
  await priceWindow.getByRole("button", { name: "1M" }).click();
  await expect(priceWindow.getByRole("button", { name: "1M" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await open("Financials");
  await expect(
    panel.getByRole("button", { name: "Driver review" }),
  ).toBeDisabled();
  const metric = panel.getByRole("combobox", { name: "Metric", exact: true });
  await expect(metric).toContainText("Operating profit");
  await expect(
    panel.getByRole("region", { name: "Fiscal-period comparisons" }),
  ).toContainText("Revenue");
  await metric.selectOption({ label: "Quarterly sales · USD" });
  await expect(panel.getByRole("combobox", { name: "Periods" })).toHaveValue(
    "quarterly",
  );
  await panel.getByRole("button", { name: "Operating KPIs" }).click();
  await expect(metric).toContainText("Industrial robotics");
  await open("Business mix");
  await expect(
    panel.getByRole("region", { name: "Fiscal-period comparisons" }),
  ).toContainText("Industrial robotics");
  await open("Prices & history");
  const ranges = panel.getByRole("group", { name: "Historical date range" });
  await expect(ranges.getByRole("button", { name: "1 year" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await ranges.getByRole("button", { name: "90 days" }).click();
  await expect(ranges.getByRole("button", { name: "90 days" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    panel.getByRole("region", { name: "Market price and model fair value" }),
  ).toBeVisible();
  await open("Valuation");
  const modelSections = panel.getByRole("navigation", {
    name: "Model workspace sections",
  });
  await expect(
    modelSections.getByRole("button", { name: "What-if" }),
  ).toBeDisabled();
  await modelSections.getByRole("button", { name: "Narrative" }).click();
  await expect(panel.getByText(/Recurring service contracts/)).toBeVisible();
  await modelSections.getByRole("button", { name: "Overview" }).click();
  await panel.getByRole("button", { name: /Bull/i }).click();
  await expect(panel.getByText(/New production lines/)).toBeVisible();
  await modelSections.getByRole("button", { name: "Assumptions" }).click();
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
    panel
      .getByRole("group", { name: "Evidence views" })
      .getByRole("button", { name: "Documents" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    panel.getByRole("link", { name: "Open source" }),
  ).toHaveAttribute("rel", "noopener noreferrer");
  await page.goBack();
  await expect(panel.getByText(/Technicians service/)).toBeVisible();
  await page
    .getByLabel("Select exact listing")
    .selectOption({ label: "SRM · XETRA · EUR" });
  await expect(panel.getByText(/No investment paper/)).toBeVisible();
  await expect(page.getByText(/Technicians service/)).toHaveCount(0);
  await nav.getByRole("link", { name: "Universe" }).click();
  await main.getByText("Filters and sorting").click();
  await main.getByLabel("Score filter / sort").selectOption("ASSESSED");
  await expect(
    main.getByRole("link", { name: "Sunrise Manufacturing" }),
  ).toBeVisible();
  await expect(main.getByRole("link", { name: "Winter Research" })).toHaveCount(
    0,
  );
  await main.getByLabel("Score filter / sort").selectOption("");
  await main.getByRole("textbox", { name: "Company name" }).fill("winter");
  await main.getByRole("link", { name: "Winter Research" }).click();
  await expect(main.getByText("No listed security available.")).toBeVisible();
  await open("Prices & history");
  await expect(panel.getByText(/No price history/)).toBeVisible();
  await page.goto("/portfolio/visitor?section=modeling");
  await main.getByRole("link", { name: /Sunrise Manufacturing/ }).click();
  const modelNav = panel.getByRole("navigation", {
    name: "Model workspace sections",
  });
  await expect(
    modelNav.getByRole("button", { name: "What-if" }),
  ).toBeDisabled();
  await modelNav.getByRole("button", { name: "Narrative" }).click();
  await expect(panel.getByText(/Recurring service contracts/)).toBeVisible();
  await modelNav.getByRole("button", { name: "Overview" }).click();
  await nav.getByRole("link", { name: "Research" }).click();
  await page.getByLabel("Publication type").selectOption("Investment paper");
  await main.getByRole("link", { name: /Sunrise Manufacturing/ }).click();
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

test("public link previews work without JavaScript, cookies or workspace credentials", async ({
  baseURL,
  page,
}) => {
  const origin = "https://portfolio-research-omega.vercel.app";
  const routes = [
    ["/", "hub", "Personal Universe"],
    ["/?app=blattwerk", "plants", "Blattwerk"],
    ["/portfolio", "portfolio", "Portfolio Research"],
    ["/portfolio/visitor", "portfolio", "Portfolio Research"],
    ["/lf-detail", "lf-detail", "LF Detail"],
    ["/lean-lab", "lean-or-leave", "Lean Lab"],
    ["/lean-lab/factory-twin", "lean-or-leave", "Factory Twin"],
    ["/lean-lab/factory-twin/plant", "lean-or-leave", "Factory Twin"],
    ["/lean-or-leave/demo", "lean-or-leave", "Factory Twin"],
  ];
  const checked = new Set<string>();
  for (const [path, id, title] of routes) {
    const url = new URL(path, baseURL);
    url.searchParams.set("from", "not-for-sharing");
    const response = await fetch(url, {
      headers: { "User-Agent": "WhatsApp/2.26" },
      redirect: "manual",
    });
    expect(response.status, path).toBe(200);
    const head = (await response.text()).split("</head>")[0];
    const tags = await page.evaluate((html) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const entries = Array.from(doc.head.querySelectorAll("meta")).map(
        (meta) => [meta.getAttribute("property") ?? meta.name, meta.content],
      );
      return {
        meta: Object.fromEntries(entries),
        icons: Array.from(
          doc.head.querySelectorAll(
            'link[rel="icon"], link[rel="apple-touch-icon"]',
          ),
          (icon) => icon.getAttribute("href"),
        ),
        canonical: doc.head
          .querySelector('link[rel="canonical"]')
          ?.getAttribute("href"),
      };
    }, head);
    const root = "/brand/" + id + "/";
    expect(tags.canonical).toBe(origin + path);
    expect(tags.meta["og:url"]).toBe(tags.canonical);
    expect(tags.meta["og:title"]).toContain(title);
    expect(tags.meta["og:description"].length).toBeGreaterThan(30);
    expect(tags.meta["og:image"]).toBe(origin + root + "share.jpg");
    expect(tags.meta["og:image:alt"]).toContain(title);
    expect(tags.meta["twitter:card"]).toBe("summary_large_image");
    for (const field of ["title", "description", "image", "image:alt"]) {
      expect(tags.meta["twitter:" + field]).toBe(tags.meta["og:" + field]);
    }
    expect(tags.icons).toEqual([
      root + "icon.png",
      root + "icon.svg",
      root + "apple-touch-icon.png",
    ]);
    if (checked.has(id)) continue;
    checked.add(id);
    for (const [file, type] of [
      ["icon.svg", "image/svg+xml"],
      ["icon.png", "image/png"],
      ["apple-touch-icon.png", "image/png"],
      ["share.jpg", "image/jpeg"],
    ]) {
      const res = await fetch(new URL(root + file, baseURL), {
        redirect: "manual",
      });
      expect(res.status, root + file).toBe(200);
      expect(res.headers.get("content-type")).toContain(type);
      if (file === "share.jpg") {
        const size = await page.evaluate(
          async (data) => {
            const image = new Image();
            image.src = "data:image/jpeg;base64," + data;
            await image.decode();
            return [image.naturalWidth, image.naturalHeight];
          },
          Buffer.from(await res.arrayBuffer()).toString("base64"),
        );
        expect(size).toEqual([1200, 630]);
      }
    }
  }
  expect(
    (await fetch(new URL("/favicon.ico", baseURL), { method: "HEAD" })).status,
  ).toBe(200);
});
