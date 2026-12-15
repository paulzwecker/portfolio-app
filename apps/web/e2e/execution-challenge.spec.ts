import { expect, test } from "@playwright/test";
import path from "node:path";
import type { ExecutionChallenge } from "../src/lib/execution-challenge";
import type {
  ExecutionReview,
  ExecutionReviewRow,
} from "../src/lib/execution-review";
import { portfolioFixture, portfolioId, iso } from "./fixtures/portfolio";

test("challenges a saved pace, reopens it from Review and accepts a sourced insight", async ({
  page,
}, info) => {
  const overview = portfolioFixture();
  const companyId = overview.companies[0].company.id;
  const runId = "30000000-0000-4000-8000-000000000001";
  const challengeId = "30000000-0000-4000-8000-000000000002";
  const thesisId = "30000000-0000-4000-8000-000000000003";
  const question =
    "Was the retention decline real, or did the company change what it measures?";
  const statement =
    "Compare retention on the same customer definition before treating the decline as weaker demand.";
  const rationale =
    "Reported retention weakened. Keep additions measured until the next report.";
  const marketSession = "2026-10-15";
  const row: ExecutionReviewRow = {
    company_id: companyId,
    company_name: "Meridian Payments",
    ticker: "T01",
    listing_id: overview.companies[0].positions[0].listing_id,
    current_weight: "0.046",
    target_weight: "0.075",
    gap: "0.029",
    baseline_pace: "BUILD",
    baseline_reason:
      "Below its accepted target with a positive valuation margin.",
    allowed_paces: ["BUILD", "SLOW_LIMIT"],
    recommendation: {
      company_id: companyId,
      pace: "SLOW_LIMIT",
      rationale,
      next_check: "The next comparable retention disclosure.",
      evidence_keys: ["earnings"],
    },
    urgency: "STANDARD",
    evidence: [
      {
        key: "earnings",
        label: "Quarterly shareholder letter",
        detail:
          "The reported retention series now excludes smaller merchant cohorts.",
        record_id: null,
        recorded_at: iso,
      },
    ],
    inputs: null,
  };
  const run = {
    id: runId,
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
    expected_session: marketSession,
    current: run,
    history: [run],
    result: {
      market_session: marketSession,
      blocker: null,
      calculator_version: "legacy-execution-pace-v1",
      policy_version: "execution-review-v1",
      holdings_snapshot_id: overview.snapshot?.id ?? null,
      target_revision_id: overview.target_revision?.id ?? null,
      source_fingerprint: "f".repeat(64),
      rows: [row],
      priority_company_ids: [companyId],
      provider_model: "illustrative",
    },
  };
  const queued: ExecutionChallenge = {
    id: challengeId,
    portfolio_id: portfolioId,
    run_id: runId,
    company_id: companyId,
    company_name: row.company_name,
    ticker: row.ticker,
    market_session: marketSession,
    original_pace: "SLOW_LIMIT",
    original_rationale: rationale,
    question,
    status: "QUEUED",
    created_at: iso,
    completed_at: null,
    error_message: null,
    attempts: 0,
    retryable: false,
    result: null,
    decision: null,
  };
  const ready: ExecutionChallenge = {
    ...queued,
    status: "COMPLETE",
    attempts: 1,
    completed_at: iso,
    result: {
      outcome: "PROPOSED_UPDATE",
      provider_model: "illustrative",
      summary:
        "The issuer changed which merchants it counts. A like-for-like retention measure is still missing.",
      evidence: [
        {
          key: "earnings",
          label: "Quarterly shareholder letter",
          detail:
            "The methodology note says the current quarter excludes smaller merchant cohorts.",
          source_url: "https://example.com/investors/quarterly-letter",
          published_at: "2026-10-14",
          recorded_at: iso,
          relationship: "CONTRADICTS",
        },
        {
          key: "definition",
          label: "Retention methodology note",
          detail:
            "The issuer recommends comparing like-for-like merchant cohorts.",
          source_url: "https://example.com/investors/methodology",
          published_at: "2026-10-14",
          recorded_at: iso,
          relationship: "SUPPORTS",
        },
      ],
      proposal: {
        previous_statement:
          "The retention decline points to weaker demand across merchant cohorts.",
        statement,
        rationale: "The reporting definition changed between the two releases.",
        uncertainty:
          "A retention series on the previous definition remains unavailable.",
      },
    },
  };
  let saved: ExecutionChallenge | null = null;
  let decided = false;
  let created = 0;
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addInitScript(() =>
    localStorage.setItem("personal-universe-theme", "dark"),
  );
  await page.route("**/api/research/**", async (route) => {
    const request = route.request();
    const resource = new URL(request.url()).pathname.replace(
      "/api/research/",
      "",
    );
    if (resource === "portfolios")
      return route.fulfill({ json: [overview.portfolio] });
    if (resource === `portfolios/${portfolioId}/overview`)
      return route.fulfill({ json: overview });
    if (resource === `portfolios/${portfolioId}/earnings-inbox`)
      return route.fulfill({
        json: {
          portfolio_id: portfolioId,
          snapshot_id: overview.snapshot?.id ?? null,
          effective_at: iso,
          listing_count: 0,
          modeled_count: 0,
          rows: [],
        },
      });
    if (resource === "research-triggers")
      return route.fulfill({ json: { as_of: iso, triggers: [] } });
    if (resource === "research-queue")
      return route.fulfill({
        json: {
          as_of: iso,
          tasks: [],
          counts: {
            open: 0,
            complete: 0,
            portfolio: 0,
            watchlist: 0,
            candidate: 0,
          },
        },
      });
    if (resource.endsWith("/agents/execution-review"))
      return route.fulfill({
        json: new URL(request.url()).searchParams.has("run_id")
          ? { ...review, state: "HISTORICAL" }
          : review,
      });
    if (resource.endsWith("/execution-challenges")) {
      if (request.method() === "POST") {
        created++;
        expect(request.postDataJSON()).toEqual({
          run_id: runId,
          company_id: companyId,
          question,
        });
        saved = queued;
        return route.fulfill({ json: saved });
      }
      return route.fulfill({
        json: {
          items: saved ? [saved] : [],
          enabled: true,
          acceptance_enabled: true,
        },
      });
    }
    if (resource.endsWith(`/execution-challenges/${challengeId}/decision`)) {
      expect(request.postDataJSON()).toMatchObject({ action: "ACCEPT" });
      decided = true;
      saved = {
        ...ready,
        decision: {
          action: "ACCEPT",
          note: null,
          decided_at: iso,
          reviewer_id: "fixture-reviewer",
          thesis_revision_id: thesisId,
        },
      };
      return route.fulfill({ json: saved });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/portfolio/overview#portfolio-decision-context");
  const feed = page.getByRole("region", { name: "Portfolio review feed" });
  const recent = feed.getByRole("button", { name: "Recent changes" });
  const kpi = feed.getByRole("button", { name: "KPI", exact: true });
  const holdingFilter = feed.getByRole("combobox", {
    name: "Filter by holding",
  });
  const otherCompanyId = overview.companies[1].company.id;
  await recent.click();
  await kpi.click();
  await holdingFilter.selectOption(otherCompanyId);
  await page.goto("/portfolio/overview#decision-execution");
  await page.getByRole("button", { name: /Why.*Meridian Payments/i }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText(rationale, { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Challenge this rationale" }).click();
  await panel.getByLabel("Your question").fill(question);
  await panel.getByRole("button", { name: "Send for review" }).click();
  await expect(panel.getByText(question, { exact: true })).toBeVisible();
  expect(created).toBe(1);
  await panel.getByRole("link", { name: "Follow in Portfolio Review" }).click();
  saved = ready;
  const followed = feed.getByRole("list", { name: "Followed challenge" });
  await expect(followed.getByText(question, { exact: true })).toBeVisible();
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(kpi).toHaveAttribute("aria-pressed", "true");
  await expect(holdingFilter).toHaveValue(otherCompanyId);
  await expect(feed.getByText(/Couldn.t load/)).toHaveCount(0);
  if (process.env.DESIGN_REVIEW_SCREENSHOTS)
    await page.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `challenge-in-review-${info.project.name}.png`,
      ),
      style: "nextjs-portal { display: none !important; }",
    });
  await followed.getByRole("link", { name: /Meridian Payments/ }).click();
  await expect(panel.getByText(ready.result!.summary)).toBeVisible();
  await expect(
    panel.getByRole("link", { name: "Quarterly shareholder letter" }),
  ).toHaveAttribute("href", "https://example.com/investors/quarterly-letter");
  await panel.getByText("Review thesis change", { exact: true }).click();
  await expect(panel.getByText(statement, { exact: true })).toBeVisible();
  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    await panel.getByText(statement, { exact: true }).scrollIntoViewIfNeeded();
    await panel.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `execution-challenge-${info.project.name}.png`,
      ),
    });
  }
  await panel.getByRole("button", { name: "Accept thesis update" }).click();
  expect(decided).toBe(false);
  await panel.getByRole("button", { name: "Confirm acceptance" }).click();
  await expect(
    panel.getByText("Thesis updated", { exact: true }),
  ).toBeVisible();
  expect(decided).toBe(true);
});
