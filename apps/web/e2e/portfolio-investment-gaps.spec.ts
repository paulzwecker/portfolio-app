import { test, expect } from "@playwright/test";
import { portfolioFixture } from "./fixtures/portfolio";

test("accepted targets, selected valuations and the held company review stay aligned", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const first = overview.companies[0];
  const second = overview.companies[1];
  const third = overview.companies[2];
  first.target_weight = "0";
  first.allocation_gap = `-${first.current_weight}`;
  second.target_weight = "0.01";
  second.allocation_gap = String(0.01 - Number(second.current_weight));
  third.target_weight = "0.06";
  third.allocation_gap = String(0.06 - Number(third.current_weight));
  overview.target_revision!.allocations = [first, second, third].map((row) => ({
    company_id: row.company.id,
    weight: row.target_weight!,
  }));
  const model = {
    id: first.company.id,
    revision_id: second.company.id,
    name: "Owner earnings",
    listing: `${first.positions[0].venue}:${first.positions[0].ticker}`,
    currency: "USD",
    price: "50",
    price_date: "2026-10-15T16:00:00Z",
    price_status: "FRESH",
    fair_value: "56",
    return_label: "Equity IRR",
    modeled_return: "0.16",
    hurdle_met: true,
    review_date: null,
  };
  const decisions = [first, second, third].map((row, index) => ({
    company_id: row.company.id,
    name: row.company.name,
    actual_weight: row.current_weight,
    target_weight: row.target_weight,
    gap: row.allocation_gap,
    reasons: [],
    positions: row.positions,
    models:
      index === 0
        ? [
            model,
            {
              ...model,
              id: third.company.id,
              name: "Enterprise cash flow",
              return_label: "Enterprise IRR",
              price_status: "STALE",
              modeled_return: "0.08",
              hurdle_met: null,
            },
          ]
        : index === 1
          ? [model]
          : [],
  }));
  const id = overview.portfolio.id;
  let valuationRequests = 0;
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/research/") && request.method() !== "GET")
      writes.push(request.url());
  });
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(`**/api/research/portfolios/${id}/overview`, (route) =>
    route.fulfill({ json: overview }),
  );
  await page.route(`**/api/research/portfolios/${id}/decisions`, (route) => {
    valuationRequests++;
    return route.fulfill({ json: decisions });
  });
  await page.route("**/api/research/universe/*-summary", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/portfolio/overview#portfolio-allocation");
  const gaps = page.getByRole("table", { name: "Company weights and scores" });
  const issuer = gaps.getByRole("button", {
    name: `Inspect ${first.company.name} decision context`,
  });
  await expect(gaps.getByText("Review exiting", { exact: true })).toBeVisible();
  await expect(
    gaps.getByText("Review trimming", { exact: true }),
  ).toBeVisible();
  await expect(gaps.getByText("Review adding", { exact: true })).toBeVisible();
  expect(valuationRequests).toBe(0);
  await page.getByRole("button", { name: "Choose columns" }).click();
  const chooser = page.getByRole("dialog", { name: "Visible columns" });
  await chooser.getByRole("checkbox", { name: "Signal", exact: true }).check();
  await chooser.getByRole("button", { name: "Done" }).click();
  await gaps.getByRole("button", { name: "Filter Signal" }).click();
  const filter = page.getByRole("dialog", { name: "Filter Signal" });
  await filter.getByRole("checkbox", { name: "Review exiting" }).check();
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(gaps.getByRole("rowheader")).toHaveCount(1);
  await issuer.click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Valuation and evidence" })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`decisions\\?company=${first.company.id}$`),
  );
  const holding = page.getByRole("article", { name: first.company.name });
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(
    holding.getByText("Price below modeled fair value"),
  ).toBeVisible();
  await holding
    .getByLabel(/Valuation model for/)
    .selectOption(third.company.id);
  await expect(
    holding.getByText("Enterprise IRR", { exact: false }),
  ).toBeVisible();
  await expect(holding.getByText(/15% equity hurdle/)).toHaveCount(0);
  await expect(holding.getByText(/Price below modeled fair value/)).toHaveCount(
    0,
  );
  await page.getByRole("link", { name: "Show all holdings" }).click();
  await page.getByLabel("Allocation signal").selectOption("add");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(
    page.getByRole("article", { name: third.company.name }),
  ).toBeVisible();
  expect(writes).toEqual([]);
});
