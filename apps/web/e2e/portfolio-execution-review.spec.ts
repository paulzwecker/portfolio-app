import { expect, test } from "@playwright/test";
import path from "node:path";
import type {
  ExecutionReview,
  ExecutionReviewRow,
} from "../src/lib/execution-review";
import { portfolioFixture, portfolioId, iso } from "./fixtures/portfolio";
import { portfolioPerformanceFixture } from "./fixtures/performance";

test("Execution priorities and review share the current recommendations", async ({
  page,
}, testInfo) => {
  const overview = portfolioFixture();
  await page.emulateMedia({ colorScheme: "dark" });
  const names = [
    "Meridian Payments",
    "Northstar Software",
    "Silverline Systems",
    "Cedar Health",
    "Juniper Industries",
    "Orchard Media",
    "Wren Commerce",
    "Aster Networks",
  ];
  const rows: ExecutionReviewRow[] = overview.companies
    .slice(0, names.length)
    .map((company, index) => {
      const pace = (
        [
          "TRIM_FASTER",
          "ACCELERATE",
          "NORMAL_EXIT",
          "BUILD",
          "NORMAL_TRIM",
          "PATIENT_TRIM",
          "WAIT_LIMIT",
          null,
        ] as const
      )[index];
      return {
        company_id: company.company.id,
        company_name: names[index],
        ticker: company.positions[0].ticker,
        listing_id: company.positions[0].listing_id,
        current_weight: [
          "0.094",
          "0.046",
          "0.029",
          "0.035",
          "0.077",
          "0.04",
          "0.03",
          "0.031",
        ][index],
        target_weight: [
          "0.06",
          "0.075",
          "0",
          "0.055",
          "0.06",
          "0.035",
          "0.04",
          null,
        ][index],
        gap: [
          "-0.034",
          "0.029",
          "-0.029",
          "0.020",
          "-0.017",
          "-0.005",
          "0.01",
          null,
        ][index],
        baseline_pace: pace,
        baseline_reason: pace
          ? "The accepted target and the closing valuation support this pace."
          : "Set an accepted target weight.",
        allowed_paces: pace ? [pace] : [],
        recommendation: pace
          ? {
              company_id: company.company.id,
              pace,
              rationale:
                index === 0
                  ? "Reduce the overweight position while valuation is still elevated."
                  : "The closing valuation supports keeping the calculator pace.",
              next_check: "the valuation gap changes materially.",
              evidence_keys: ["model"],
            }
          : null,
        urgency:
          index < 3
            ? "HIGH"
            : index < 6
              ? "STANDARD"
              : index === 6
                ? "WATCH"
                : null,
        evidence: [
          {
            key: "model",
            label: "Accepted valuation",
            detail: "Expected return, hurdle and modeled upside",
            record_id: null,
            recorded_at: iso,
          },
        ],
        inputs: null,
      };
    });
  const run = {
    id: "30000000-0000-4000-8000-000000000001",
    status: "COMPLETE",
    trigger: "INPUT_CHANGE",
    completed_at: iso,
    requested_at: iso,
    failure_code: null,
  } as const;
  const review: ExecutionReview = {
    portfolio_id: portfolioId,
    enabled: true,
    state: "CURRENT",
    expected_session: "2026-10-15",
    current: run,
    history: [run],
    result: {
      market_session: "2026-10-15",
      blocker: null,
      calculator_version: "legacy-execution-pace-v1",
      policy_version: "execution-review-v1",
      holdings_snapshot_id: overview.snapshot?.id ?? null,
      target_revision_id: overview.target_revision?.id ?? null,
      source_fingerprint: "f".repeat(64),
      rows,
      priority_company_ids: rows.slice(0, 5).map((row) => row.company_id),
      provider_model: "illustrative",
    },
  };
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/overview`,
    (route) => route.fulfill({ json: overview }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/gain-history`,
    (route) => route.fulfill({ json: portfolioPerformanceFixture() }),
  );
  for (const endpoint of [
    "universe/ranking-summary",
    "universe/execution-pace-summary",
    "universe/score-summary",
    "universe/estimate-momentum-summary",
    "universe/model-output-summary",
  ]) {
    await page.route(`**/api/research/${endpoint}`, (route) =>
      route.fulfill({ json: [] }),
    );
  }
  let state: ExecutionReview["state"] = "CURRENT";
  let requests = 0;
  const savedReviewsRead: string[] = [];
  await page.route(
    new RegExp(
      `/api/research/portfolios/${portfolioId}/agents/execution-review(?:\\?.*)?$`,
    ),
    (route) => {
      if (route.request().method() === "POST") {
        requests++;
        state = "QUEUED";
        expect(route.request().postDataJSON()).toEqual({});
      }
      const savedRun = new URL(route.request().url()).searchParams.get(
        "run_id",
      );
      if (savedRun) {
        savedReviewsRead.push(savedRun);
        return route.fulfill({ json: { ...review, state: "HISTORICAL" } });
      }
      return route.fulfill({ json: { ...review, state } });
    },
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/execution-challenges?**`,
    (route) =>
      route.fulfill({
        json: { items: [], enabled: true, acceptance_enabled: true },
      }),
  );

  await page.goto("/portfolio/overview");
  const priorities = page.getByRole("region", { name: "Execution priorities" });
  await expect(priorities.getByRole("listitem")).toHaveCount(5);
  await expect(priorities.getByRole("listitem").first()).toContainText("T01");
  await expect(priorities.getByRole("listitem").last()).toContainText("T05");
  await expect(priorities.getByText("T06")).toHaveCount(0);
  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    await priorities.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `execution-priorities-${testInfo.project.name}.png`,
      ),
    });
  }
  await priorities.getByRole("link", { name: /T01/ }).click();
  const execution = page.getByRole("region", {
    name: "Execution Pace",
    exact: true,
  });
  const reasoning = page.getByRole("dialog", { name: "Why this pace?" });
  await expect(reasoning).toBeVisible();
  await expect(
    reasoning.getByText("Reduce the overweight position", { exact: false }),
  ).toBeVisible();
  await reasoning
    .getByText("Inputs and cited evidence", { exact: true })
    .click();
  await expect(
    reasoning.getByText("Accepted valuation", { exact: true }),
  ).toBeVisible();
  expect(savedReviewsRead).toContain(run.id);
  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    await reasoning.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `execution-reasoning-${testInfo.project.name}.png`,
      ),
    });
  }
  await reasoning.getByRole("button", { name: "Close details" }).click();
  await expect(reasoning).toBeHidden();
  const why = execution.getByRole("button", { name: "Why Meridian Payments?" });
  await expect(why).toBeFocused();
  await execution.getByRole("button", { name: "Latest review" }).click();
  await expect(
    execution.getByText("Close Oct 15, 2026", { exact: true }),
  ).toBeVisible();
  const table = execution.getByRole("table", {
    name: "Execution recommendations",
  });
  await expect(table.getByRole("row").nth(1)).toContainText(
    "Meridian Payments",
  );
  await expect(
    table.getByRole("columnheader", { name: /Urgency/ }),
  ).toHaveAttribute("aria-sort", "descending");
  const underweight = table.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: /Northstar Software/ }),
  });
  const currentWeight = underweight.getByText("4.6% now", { exact: true });
  const targetWeight = underweight.getByText("→ 7.5% target", { exact: true });
  if (testInfo.project.name === "mobile") {
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ ...viewport, width: 320 });
    await underweight.getByRole("rowheader").scrollIntoViewIfNeeded();
    await expect(
      underweight.getByText("ACCELERATE", { exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await expect(currentWeight).toBeInViewport({ ratio: 1 });
    await expect(targetWeight).toBeInViewport({ ratio: 1 });
    await expect(
      table
        .getByRole("row")
        .filter({
          has: page.getByRole("rowheader", { name: /Aster Networks/ }),
        })
        .getByText("No target", { exact: true }),
    ).toBeVisible();
    await page.setViewportSize(viewport);
  } else {
    await expect(currentWeight).toBeHidden();
  }
  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    await execution.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `allocation-execution-${testInfo.project.name}.png`,
      ),
    });
  }
  await why.click();
  await expect(reasoning).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reasoning).toBeHidden();
  await expect(why).toBeFocused();

  await table.getByRole("button", { name: "Sort by Company" }).click();
  await expect(table.getByRole("row").nth(1)).toContainText("Aster Networks");
  await execution.getByRole("button", { name: "Choose columns" }).click();
  const columns = page.getByRole("dialog", { name: "Visible columns" });
  await columns.getByRole("checkbox", { name: "Gap to target" }).check();
  await columns.getByRole("button", { name: "Done" }).click();
  await expect(
    table.getByRole("columnheader", { name: /Gap to target/ }),
  ).toBeVisible();
  await table.getByRole("button", { name: "Filter Recommendation" }).click();
  const recommendationFilter = page.getByRole("dialog", {
    name: "Filter Recommendation",
  });
  await recommendationFilter
    .getByRole("checkbox", { name: "Needs target" })
    .check();
  await recommendationFilter.getByRole("button", { name: "Done" }).click();
  await expect(
    execution.getByText("Needs target", { exact: true }),
  ).toBeVisible();
  await expect(
    execution.getByText("Meridian Payments", { exact: true }),
  ).toHaveCount(0);
  await execution.getByRole("button", { name: "Review now" }).click();
  await expect(
    execution.getByRole("button", { name: "Review in progress" }),
  ).toBeDisabled();
  expect(requests).toBe(1);

  state = "OUTDATED";
  await page.goto("/portfolio/overview");
  await expect(priorities.getByText(/Inputs changed/)).toBeVisible();
  await expect(priorities.getByRole("listitem")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual((page.viewportSize()?.width ?? 0) + 1);
});
