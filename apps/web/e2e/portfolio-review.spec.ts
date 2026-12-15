import path from "node:path";
import { expect, test } from "@playwright/test";
import { portfolioFixture } from "./fixtures/portfolio";

test("Portfolio Review routes scoped cards and runs only the selected holding checks", async ({
  page,
}, info) => {
  const overview = portfolioFixture();
  const id = overview.portfolio.id;
  const [issuer, merchant, industry] = overview.companies;
  issuer.company.name = "Northline Instruments";
  merchant.company.name = "Evergreen Commerce";
  industry.company.name = "Atlas Automation";
  issuer.positions[0].ticker = "NLI";
  merchant.positions[0].ticker = "EVRG";
  industry.positions[0].ticker = "ATLS";
  const listing = issuer.positions[0];
  const other = {
    ...industry.company,
    id: "30000000-0000-4000-8000-000000000001",
    name: "Unheld Example",
  };
  const time = "2026-12-03T19:00:00Z";
  const challenge = {
    id: "30000000-0000-4000-8000-000000000030",
    portfolio_id: id,
    run_id: "30000000-0000-4000-8000-000000000031",
    company_id: issuer.company.id,
    company_name: issuer.company.name,
    ticker: listing.ticker,
    question: "Did the reporting definition for retention change?",
    status: "QUEUED",
    market_session: "2026-12-03",
    original_pace: "BUILD",
    original_rationale: "Retention weakened in the most recent report.",
    attempts: 0,
    retryable: false,
    created_at: time,
    completed_at: null,
    error_message: null,
    result: null,
    decision: null,
  };
  const taskId = "a".repeat(64);
  const triggerId = "30000000-0000-4000-8000-000000000003";
  const draftId = "30000000-0000-4000-8000-000000000004";
  const modelId = "30000000-0000-4000-8000-000000000005";
  const analysisModel = {
    id: "30000000-0000-4000-8000-000000000020",
    revision_id: "30000000-0000-4000-8000-000000000021",
    name: "Northline cash-flow model",
    listing: `${listing.venue}:${listing.ticker}`,
    listing_id: listing.listing_id,
    model_type: "UFCF_DCF_10Y_FADE",
    currency: listing.currency,
    price: "50",
    price_date: time,
    price_status: "FRESH",
    fair_value: "52",
    return_label: "Enterprise IRR",
    modeled_return: "0.15",
    hurdle_met: null,
    review_date: null,
  };
  const otherModel = {
    ...analysisModel,
    id: "30000000-0000-4000-8000-000000000022",
    name: "Northline alternative cash-flow model",
  };
  const analystPath = `/api/research/financial-models/${analysisModel.id}/agents/market-expectations`;
  const analysisResult = {
    agent: "MARKET_EXPECTATIONS",
    subject_id: analysisModel.id,
    disposition: null,
    latest: null,
    previous: null,
    history: [],
  };
  const source = "https://www.sec.gov/Archives/edgar/data/1234567/example.htm";
  const listingName = `${listing.venue}:${listing.ticker}`;
  const issuerRow = {
    listing_id: listing.listing_id,
    company_id: issuer.company.id,
    listing: listingName,
    company: issuer.company.name,
    release_check_available: true,
    revision_number: 3,
    title: "Northline fourth-quarter results",
    url: source,
    period: "FY2026 Q4",
    published_at: "2026-12-03",
    outcome: "Awaiting assessment",
    rationale: null,
    passage: "Service revenue grew 13% in the quarter.",
    comparison: null,
    proposal_id: null,
    decision_note: null,
    reviewed_at: null,
    irr_before: null,
    irr_after: null,
    impact_bps: null,
    crosses_hurdle: false,
    price_status: null,
  };
  const earnings = {
    portfolio_id: id,
    snapshot_id: overview.snapshot!.id,
    effective_at: time,
    listing_count: 2,
    modeled_count: 2,
    rows: [
      issuerRow,
      {
        ...issuerRow,
        company_id: merchant.company.id,
        company: merchant.company.name,
        listing_id: merchant.positions[0].listing_id,
        listing:
          merchant.positions[0].venue + ":" + merchant.positions[0].ticker,
        release_check_available: false,
        title: "Evergreen reported higher payment volume",
        url: "https://example.com/evergreen-results",
        outcome: "RETAIN",
        reviewed_at: time,
        passage: "Core payments volume grew 9%.",
      },
      {
        ...issuerRow,
        company_id: merchant.company.id,
        company: merchant.company.name,
        listing_id: merchant.positions[0].listing_id,
        listing:
          merchant.positions[0].venue + ":" + merchant.positions[0].ticker,
        release_check_available: false,
        title: "Evergreen operating outlook",
        url: "https://example.com/evergreen-outlook",
        published_at: "2026-11-25",
        outcome: "READY",
        model_id: "30000000-0000-4000-8000-000000000033",
        proposal_id: "30000000-0000-4000-8000-000000000034",
        irr_before: "0.1625",
        irr_after: "0.134",
        impact_bps: "-285",
        crosses_hurdle: true,
        price_status: "FRESH",
        return_label: "Enterprise IRR",
      },
    ],
  };
  const estimate = {
    id: triggerId,
    company: merchant.company,
    event_key: "fixture:consensus",
    version: 1,
    fingerprint: "b".repeat(64),
    trigger_type: "CONSENSUS_REVISION",
    title: "FY2027 revenue consensus raised",
    reason: "The updated analyst median follows the revised guidance.",
    source_domain: "consensus_estimate",
    source_record_id: "fixture:median",
    source_reference: "https://example.com/estimate",
    effective_at: time,
    source_observed_at: time,
    source_recorded_at: time,
    detected_at: time,
    source_snapshot: {
      prior_value: "1820",
      current_value: "1950",
      unit: "EUR m",
    },
    queue_task_id: taskId,
    queue_condition_fingerprint: "c".repeat(64),
    processing_state: "OPEN",
  };
  const kpi = {
    ...estimate,
    id: "30000000-0000-4000-8000-000000000006",
    company: industry.company,
    event_key: "fixture:kpi",
    title: "Operating margin correction",
    reason: "An updated issuer filing corrects the quarterly margin.",
    trigger_type: "REPORTED_FACT_CORRECTION",
    source_snapshot: { prior_value: "18.4", current_value: "17.9", unit: "%" },
    queue_task_id: null,
    queue_condition_fingerprint: null,
  };
  const material = {
    ...kpi,
    id: "30000000-0000-4000-8000-000000000035",
    event_key: "fixture:irr",
    source_domain: "financial_model_revision",
    trigger_type: "EXPECTED_IRR_CHANGE",
    title: "Atlas expected IRR changed materially",
    reason: "The accepted revision reflects lower long-term margins.",
    effective_at: "2026-12-01T10:00:00Z",
    source_snapshot: {
      severity: "HIGH",
      prior_value: "22%",
      current_value: "17%",
      unit: "Expected IRR",
    },
  };
  const task = {
    task_id: taskId,
    condition_fingerprint: "c".repeat(64),
    company: merchant.company,
    task_type: "RESEARCH_TRIGGER",
    title: estimate.title,
    reason: estimate.reason,
    lifecycle_priority: 1,
    research_rank_position: null,
    trigger_rule: "A new estimate observation warrants a review.",
    judgment_required: true,
    owner_workflow: "LOCAL_ANALYST",
    source_effective_at: time,
    source_published_at: null,
    source_recorded_at: time,
    due_at: null,
    status: "OPEN",
    completed_by: null,
    completed_at: null,
    completion_note: null,
    sources: [
      {
        source_type: "RESEARCH_TRIGGER",
        source_record_id: triggerId,
        title: estimate.title,
        source_url: "https://example.com/estimate",
        effective_at: time,
        published_at: null,
        recorded_at: time,
      },
    ],
  };
  const sheetModel = {
    id: modelId,
    spreadsheet_id: "synthetic-model-sheet",
    spreadsheet_title: "Model inbox",
    sheet_id: 1,
    sheet_title: "Model revision inbox",
    source_row_number: 2,
    source_url: "https://example.com/model-workbook",
    contract_version: "1.2.0",
    content_fingerprint: "d".repeat(64),
    external_revision_id: "fixture-r4",
    base_revision_id: analysisModel.revision_id,
    model_id: analysisModel.id,
    company_id: issuer.company.id,
    valuation_listing_id: listing.listing_id,
    company_name: issuer.company.name,
    model_name: "Operating cash flow DCF",
    source_model_key: null,
    model_type: "UFCF_DCF_10Y_FADE",
    model_currency: "EUR",
    rationale:
      "Updated service renewal assumptions after the latest disclosure.",
    issue: null,
    status: "READY",
    preview_status: "READY",
    preview_data: {
      status: "READY",
      model_id: analysisModel.id,
      current_revision_id: analysisModel.revision_id,
      current_outputs: {
        status: "COMPLETE",
        model_currency: "EUR",
        weighted_fv: "52",
      },
      calculated_outputs: {
        status: "COMPLETE",
        model_currency: "EUR",
        weighted_fv: "45",
      },
    },
    previewed_at: null,
    accepted_revision_id: null,
    reviewer: null,
    decision_note: null,
    first_observed_at: time,
    last_observed_at: time,
    accepted_at: null,
    rejected_at: null,
  };
  const observation = {
    id: "30000000-0000-4000-8000-000000000008",
    producer_id: "sample-agent",
    content_fingerprint: "e".repeat(64),
    status: "PENDING",
    issue: null,
    preview_fingerprint: null,
    submitted_at: time,
    reviewer_id: null,
    decision_note: null,
    reviewed_at: null,
    accepted_record_ids: [],
    proposal: {
      company_id: industry.company.id,
      contract_type: "KPIObservationBatchV1",
      contract_version: "1.0.0",
      external_batch_id: "fixture-kpi",
      authored_at: time,
      rationale: "The issuer disclosed year-end recurring revenue.",
      items: [
        {
          metric_key: "RECURRING_REVENUE",
          source_reference: "https://example.com/kpi",
        },
      ],
    },
  };
  let drafted = false;
  let riskAvailable = false;
  const writes: string[] = [];
  const base = `/api/research/portfolios/${id}`;
  await page.route("**/api/research/**", (r) => {
    const url = new URL(r.request().url()),
      pathname = url.pathname;
    if (r.request().method() === "POST") {
      writes.push(pathname + url.search);
      if (pathname === base + "/earnings-inbox/check/" + listing.listing_id) {
        drafted = true;
        return r.fulfill({
          json: {
            listing: listingName,
            message: "1 new earnings draft ready for review.",
          },
        });
      }
      if (pathname === "/api/research/research-triggers/refresh")
        return r.fulfill({
          json: {
            as_of: time,
            lookback_days: 30,
            examined: 1,
            created: 0,
            replayed: 1,
            triggers: [estimate],
          },
        });
      if (pathname === analystPath)
        return r.fulfill({
          json: {
            ...analysisResult,
            disposition: "CREATED",
            latest: {
              id: analysisModel.revision_id,
              trigger: "MANUAL",
              completed_at: time,
              input_fingerprint: "1".repeat(64),
              result: {
                model_id: analysisModel.id,
                model_name: analysisModel.name,
                model_type: analysisModel.model_type,
                revision_id: analysisModel.revision_id,
                company_id: issuer.company.id,
                listing_id: listing.listing_id,
                currency: analysisModel.currency,
                methodology: "UFCF_DCF_10Y_FADE",
                return_basis: "ENTERPRISE",
                required_return: "0.15",
                accepted_return: "0.14",
                market_price: null,
                status: "PARTIAL",
                reason: "Synthetic partial result.",
                drivers: [],
                evidence: [],
              },
            },
          },
        });
      return r.fulfill({ status: 405, json: {} });
    }
    const responses: Record<string, unknown> = {
      "/api/research/portfolios": [overview.portfolio],
      [base + "/overview"]: overview,
      [base + "/execution-challenges"]: {
        items: [challenge],
        enabled: true,
        acceptance_enabled: false,
      },
      [base + "/decisions"]: [
        {
          company_id: issuer.company.id,
          name: issuer.company.name,
          actual_weight: "0.10",
          target_weight: null,
          gap: null,
          reasons: [],
          models: [
            analysisModel,
            otherModel,
            {
              ...analysisModel,
              id: "30000000-0000-4000-8000-000000000023",
              listing_id: merchant.positions[0].listing_id,
              name: "Other listing model",
            },
          ],
          positions: [],
        },
      ],
      [analystPath]: analysisResult,
      [base + "/earnings-inbox"]: earnings,
      [base + "/earnings-inbox/drafts"]: drafted
        ? [
            {
              id: draftId,
              listing: listingName,
              revision: 3,
              accession: "0000123456-26-000001",
              source_url: source,
              replacement: null,
              assessment: {
                evidence: [{ published_at: "2026-12-03", source_url: source }],
                assessments: [
                  {
                    narrative: "Service revenue supports the accepted outlook.",
                  },
                ],
              },
            },
          ]
        : [],
      "/api/research/research-triggers": {
        as_of: time,
        triggers: [
          estimate,
          kpi,
          material,
          {
            ...kpi,
            id: "30000000-0000-4000-8000-000000000007",
            company: other,
            title: "Unheld company evidence",
          },
        ],
      },
      "/api/research/research-queue": {
        as_of: time,
        tasks: [task],
        counts: {
          open: 1,
          complete: 0,
          portfolio: 1,
          watchlist: 0,
          candidate: 0,
        },
      },
      "/api/research/research-queue/history": [],
      "/api/research/model-revision-proposals": [],
      "/api/research/company-observation-proposals": [
        observation,
        {
          ...observation,
          id: "30000000-0000-4000-8000-000000000009",
          status: "ACCEPTED",
          reviewed_at: time,
          decision_note: "Earlier KPI review accepted.",
          reviewer_id: "fixture-reviewer",
          accepted_record_ids: ["30000000-0000-4000-8000-000000000010"],
        },
      ],
      "/api/research/google-sheets-sync/candidates": [sheetModel],
      "/api/research/google-sheets-research-sync/candidates": [],
      "/api/research/universe": [
        issuer.company,
        merchant.company,
        industry.company,
      ],
    };
    if (pathname === "/api/research/google-sheets-risk-sync/candidates")
      return r.fulfill({
        status: riskAvailable ? 200 : 503,
        json: riskAvailable ? [] : {},
      });
    return Object.hasOwn(responses, pathname)
      ? r.fulfill({ json: responses[pathname] })
      : r.fulfill({ status: 404, json: {} });
  });

  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addInitScript(() =>
    localStorage.setItem("personal-universe-theme", "dark"),
  );
  await page.goto("/portfolio/overview#portfolio-decision-context");
  const feed = page.getByRole("region", { name: "Portfolio review feed" });
  const actions = page.getByRole("region", { name: "Holding review actions" });
  await expect(
    page
      .getByRole("navigation", { name: "Portfolio sections" })
      .getByRole("link", { name: "Review", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(feed.getByText("Couldn’t load risk inbox.")).toBeVisible();
  riskAvailable = true;
  await feed.getByRole("button", { name: "Retry sources" }).click();
  await expect(feed.getByText("Couldn’t load risk inbox.")).toHaveCount(0);
  const reviewItems = feed.getByRole("list", { name: "Review items" });
  const firstItem = reviewItems.getByRole("listitem").nth(0);
  await expect(firstItem).toContainText("Evergreen operating outlook");
  await expect(firstItem).toContainText("Crosses return hurdle");
  await expect(firstItem).toContainText("Enterprise IRR 16.25% → 13.4%");
  const secondItem = reviewItems.getByRole("listitem").nth(1);
  await expect(secondItem).toContainText(
    "Atlas expected IRR changed materially",
  );
  await expect(secondItem).toContainText("22% → 17% Expected IRR");
  const thirdItem = reviewItems.getByRole("listitem").nth(2);
  await expect(thirdItem).toContainText("Operating cash flow DCF");
  await expect(thirdItem).toContainText("Previewed fair value €52.00 → €45.00");
  await expect(
    feed.getByRole("link", { name: /Northline fourth-quarter results/ }),
  ).toHaveAttribute(
    "href",
    `/portfolio/research?view=earnings&portfolio=${id}&listing=${listing.listing_id}#earnings-inbox`,
  );
  await expect(
    feed.getByRole("link", { name: /FY2027 revenue consensus raised/ }),
  ).toHaveCount(1);
  await expect(feed.getByText("1820 → 1950 EUR m")).toBeVisible();
  await expect(feed.getByText("Unheld company evidence")).toHaveCount(0);
  expect(writes).toEqual([]);

  await feed.getByRole("button", { name: "Challenge", exact: true }).click();
  const challengeCard = feed.getByRole("link", {
    name: /Did the reporting definition for retention change/,
  });
  await expect(challengeCard).toHaveAttribute(
    "href",
    `/portfolio/overview?portfolio=${id}&executionRun=${challenge.run_id}&executionCompany=${challenge.company_id}&executionChallenge=${challenge.id}#decision-execution`,
  );
  await expect(
    challengeCard.getByText("Queued", { exact: true }),
  ).toBeVisible();
  await expect(
    challengeCard.getByText("Northline Instruments · NLI"),
  ).toBeVisible();
  await expect(feed.getByText("FY2027 revenue consensus raised")).toHaveCount(
    0,
  );

  await feed.getByRole("button", { name: "KPI", exact: true }).click();
  await feed
    .getByRole("button", { name: "Recent changes", exact: true })
    .click();
  await expect(feed.getByText("Earlier KPI review accepted.")).toBeVisible();
  await feed.getByRole("button", { name: /Needs review/ }).click();
  await expect(feed.getByText("Earlier KPI review accepted.")).toHaveCount(0);
  await expect(
    feed.getByRole("link", { name: /KPI observation proposal/ }),
  ).toHaveAttribute(
    "href",
    new RegExp(`observation=${observation.id}#observation-proposals$`),
  );
  await expect(
    feed.getByRole("link", { name: /Operating margin correction/ }),
  ).toBeVisible();
  await expect(
    feed.getByRole("link", { name: /FY2027 revenue consensus raised/ }),
  ).toHaveCount(0);
  await feed.getByRole("button", { name: "Model update", exact: true }).click();
  await expect(
    feed.getByRole("link", { name: /Operating cash flow DCF/ }),
  ).toHaveAttribute(
    "href",
    `/portfolio/research?view=reviews&proposal=MODEL%3A${modelId}#proposal-review-heading`,
  );

  await page.getByText("Run a check", { exact: true }).click();
  await page.getByText("Review a holding", { exact: true }).click();
  await expect(
    actions.getByRole("button", { name: "Scan evidence" }),
  ).toBeDisabled();
  await actions
    .getByLabel("Holding")
    .selectOption(merchant.positions[0].listing_id);
  await expect(
    actions.getByRole("button", { name: "Check earnings" }),
  ).toBeDisabled();
  await actions.getByRole("button", { name: "Scan evidence" }).click();
  await expect(
    actions.getByText(
      "Evergreen Commerce · 0 new signals · 1 already recorded.",
    ),
  ).toBeVisible();
  await actions.getByLabel("Holding").selectOption(listing.listing_id);
  await actions.getByRole("button", { name: "Check earnings" }).click();
  await expect(
    actions.getByText("1 new earnings draft ready for review.", {
      exact: false,
    }),
  ).toBeVisible();
  const models = actions.getByLabel("Model for price analysis");
  await expect(models.getByRole("option")).toHaveCount(3);
  await expect(
    actions.getByRole("button", { name: "Analyze current price" }),
  ).toHaveCount(0);
  await models.selectOption(analysisModel.id);
  const analyze = actions.getByRole("button", {
    name: "Analyze current price",
  });
  await expect(analyze).toBeEnabled();
  expect(writes).toHaveLength(2);
  await analyze.click();
  await expect(actions.getByText("Analysis complete.")).toBeVisible();
  await expect(
    actions.getByRole("link", { name: "View price analysis" }),
  ).toHaveAttribute(
    "href",
    `/portfolio/company/${issuer.company.id}?view=valuation&model=${analysisModel.id}&listing=${listing.listing_id}&from=portfolio&desk=market-expectations`,
  );
  expect(writes).toEqual([
    `/api/research/research-triggers/refresh?company_id=${merchant.company.id}&lookback_days=30`,
    base + "/earnings-inbox/check/" + listing.listing_id,
    analystPath,
  ]);

  await feed.getByRole("button", { name: "All", exact: true }).click();
  await expect(
    feed.getByRole("link", { name: /Earnings assessment draft/ }),
  ).toBeVisible();
  await expect(
    feed.getByRole("link", { name: /Northline fourth-quarter results/ }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));

  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    if (info.project.name === "mobile") {
      await page.getByText("Review a holding", { exact: true }).click();
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      window.scrollTo(0, 0);
    });
    await page.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `portfolio-review-${info.project.name}.png`,
      ),
      scale: "css",
      animations: "disabled",
      fullPage: true,
      style:
        "nextjs-portal { display: none !important } .skip-link { visibility: hidden !important } body { position: relative } .mobile-dock { position: absolute !important }",
    });
  }

  const holdingFilter = feed.getByRole("combobox", {
    name: "Filter by holding",
  });
  await holdingFilter.selectOption(issuer.company.id);
  await feed.getByRole("link", { name: /Earnings assessment draft/ }).click();
  await expect(
    page
      .getByRole("region", { name: "Issuer release drafts" })
      .getByText("SEC earnings exhibit"),
  ).toBeVisible();
  await expect(
    page.getByText("Evergreen reported higher payment volume"),
  ).toHaveCount(0);
  await page.goBack();
  await expect(holdingFilter).toHaveValue(issuer.company.id);
  await holdingFilter.selectOption("");
  await page
    .getByRole("link", { name: /FY2027 revenue consensus raised/ })
    .click();
  await expect(
    page.getByRole("heading", { name: estimate.title }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Close review", exact: true }),
  ).toBeVisible();
  expect(writes).toHaveLength(3);
});
