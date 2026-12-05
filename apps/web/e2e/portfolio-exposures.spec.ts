import { expect, test } from "@playwright/test";
import { portfolioFixture, portfolioId } from "./fixtures/portfolio";

test("Portfolio Overview explains country and primary business exposure and their sources", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const holdings = [
    ...overview.companies.map(
      ({ company, positions, current_market_value }) => ({
        name: company.name,
        ticker: positions[0].ticker,
        value: Number(current_market_value),
      }),
    ),
    ...overview.standalone_positions.map((position) => ({
      name: position.security_name,
      ticker: position.ticker,
      value: Number(position.base_market_value),
    })),
  ];
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const known = holdings.slice(0, 12);
  const unknown = holdings.slice(12);
  const sourceUrl = "https://example.org/issuer/annual-report";

  function slice(
    label: string,
    members: typeof holdings,
    basis: string | null,
    revenueShare?: number,
  ) {
    const share = revenueShare ?? 1;
    const value = members.reduce(
      (sum, holding) => sum + holding.value * share,
      0,
    );
    const classified = basis !== null;
    return {
      label,
      value,
      weight: value / total,
      unknown: !classified,
      contributors: members.map((holding) => ({
        name: holding.name,
        ticker: holding.ticker,
        weight: (holding.value * share) / total,
        basis: basis ?? "No issuer classification is available.",
        holding_share: revenueShare ?? null,
        period: revenueShare ? "FY2025" : null,
        source_url: classified ? sourceUrl : null,
        source_label: classified ? "Illustrative annual report" : null,
      })),
    };
  }
  const countryShares = [
    ["United States", 0.6],
    ["Germany", 0.15],
    ["Canada", 0.1],
    ["France", 0.1],
    ["Japan", 0.05],
  ] as const;
  const countrySlices = countryShares.map(([label, share]) =>
    slice(label, known, "Revenue by customer location.", share),
  );
  const countryResidual = slice("Country unallocated", unknown, null);
  const base = {
    total_value: total,
    coverage: 1 - countryResidual.weight,
    unvalued_count: 0,
  };
  const exposures = {
    country: {
      ...base,
      slices: [...countrySlices, countryResidual].sort(
        (a, b) => b.value - a.value,
      ),
    },
    technology: {
      ...base,
      slices: [
        slice("Unclassified", unknown, null),
        slice(
          "Semiconductors",
          known.slice(0, 6),
          "Primary business by revenue.",
        ),
        slice("Cloud software", known.slice(6), "Primary business by revenue."),
      ],
    },
  };
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/overview`,
    (route) => route.fulfill({ json: { ...overview, exposures } }),
  );
  await page.goto("/portfolio");
  const section = page.getByRole("region", { name: "Portfolio exposure" });
  await expect(
    section.getByRole("heading", { name: "Revenue by product" }),
  ).toBeVisible();
  await expect(section.getByText("Soon to monitor")).toBeVisible();
  await expect(
    section.getByRole("list", { name: "Revenue by product breakdown" }),
  ).toHaveCount(0);
  const countries = section.getByRole("list", {
    name: "Revenue by country breakdown",
  });
  const technologies = section.getByRole("list", {
    name: "Primary business exposure breakdown",
  });
  const country = countries.getByRole("button", {
    name: /United States, 32\.6%/,
  });
  await expect(country).toBeVisible();
  await expect(
    countries.getByRole("button", { name: /Country unallocated/ }),
  ).toBeVisible();
  await expect(countries.getByRole("button", { name: /Japan/ })).toHaveCount(0);
  await section.getByRole("button", { name: /Show all 6 categories/ }).click();
  await expect(countries.getByRole("button", { name: /Japan/ })).toBeVisible();
  await country.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "United States" }),
  ).toBeVisible();
  await expect(dialog.getByText("€691.20", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("Revenue by customer location.").first(),
  ).toBeVisible();
  await expect(
    dialog
      .getByRole("link", { name: /Illustrative annual report.*FY2025/ })
      .first(),
  ).toHaveAttribute("href", sourceUrl);
  await expect(
    dialog
      .getByText("60% of the reported revenue measure", { exact: true })
      .first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await technologies
    .getByRole("button", { name: /Semiconductors, 27\.2%/ })
    .click();
  await expect(
    dialog.getByRole("heading", { name: "Semiconductors" }),
  ).toBeVisible();
  await expect(dialog.getByText("€576.00", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close details" }).click();
  await technologies.getByRole("button", { name: /Unclassified/ }).click();
  await expect(
    dialog.getByText("No issuer classification is available.").first(),
  ).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});
