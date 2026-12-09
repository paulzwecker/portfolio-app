import { expect, test, type Page } from "@playwright/test";
import type {
  ExpectationCapture,
  ExpectationComparison,
  ExpectationDecision,
  ExpectationRelease,
  DecisionRequest,
  CaptureRequest,
  FrozenObservation,
} from "../src/lib/earnings-expectations";
import { modelExplorerFixture } from "./fixtures/model-explorer";

const day = "2026-11-30";
const capturedAt = day + "T12:00:00Z";
const period = "2026-12-31";
const releaseDate = "2027-02-08";
const id = (n: number) =>
  `b8d3b15b-44af-41eb-810c-${String(n).padStart(12, "0")}`;
const modelReference = "https://example.org/northline/accepted-valuation";
const issuer = "https://example.org/northline/fy26-results";
const forecast = "https://example.org/consensus/fy26";
async function expectationFixture(
  page: Page,
  priorOnly = false,
  sourceLinked = false,
) {
  await page.clock.setFixedTime(new Date(capturedAt));
  const data = await modelExplorerFixture(page);
  const scope = {
    company_id: data.company.id,
    model_id: data.model.id,
    listing_id: data.listing.id,
    revision_id: data.model.current_revision_id,
  };
  const snapshotId = id(12);
  const saved: ExpectationCapture[] = [];
  const decisions: ExpectationDecision[] = [];
  const writes: { path: string; body: CaptureRequest | DecisionRequest }[] = [];
  const evidence: FrozenObservation = {
    id: id(1),
    revision_id: scope.revision_id,
    metric: "revenue_growth",
    kind: "ANALYST_CONSENSUS",
    fiscal_period: "FY 2026",
    period_end: period,
    as_of: day,
    retrieved_at: capturedAt,
    value: "0.10",
    unit: "ratio",
    basis: "consolidated reported nominal revenue growth year over year",
    publisher: "Northline consensus",
    source_url: forecast,
    locator: "Revenue growth, FY 2026",
  };
  const baseCapture: ExpectationCapture = {
    ...scope,
    id: snapshotId,
    model_type: data.model.model_type,
    reporting_period_end: period,
    expected_release_date: releaseDate,
    captured_at: capturedAt,
    assumptions: [{ field: "revenue_growth", value: "0.10", unit: "ratio" }],
    observations: [evidence],
    gaps: [],
    release_source_url: null,
    year_one_anchor: {
      period_end: period,
      source_url: modelReference,
      locator: "Base year 1, DCF",
    },
  };
  const actual: FrozenObservation = {
    ...evidence,
    id: id(2),
    kind: "REPORTED_ACTUAL",
    value: "0.14",
    as_of: releaseDate,
    retrieved_at: releaseDate + "T12:00:00Z",
    source_url: issuer,
    publisher: "Northline investor relations",
    locator: "Reported FY 2026 growth",
  };
  const comparison: ExpectationComparison = {
    actual,
    expectation: evidence,
    field: "revenue_growth",
    status: "MATCHED",
    delta: "0.04",
    relative_delta: "0.4",
    reason:
      "The issuer and consensus use the same period and accounting basis.",
    published_at: releaseDate,
    event_source_url: issuer,
    event_key: "NLI-FY-2026",
    comparison_digest: "3".repeat(64),
    decision_key: "5".repeat(64),
  };
  const release: ExpectationRelease = {
    event_key: comparison.event_key,
    source_url: issuer,
    published_at: releaseDate,
    title: "Full year results",
    period_end: period,
  };
  if (priorOnly) {
    saved.push({
      ...baseCapture,
      revision_id: id(99),
      observations: [{ ...evidence, revision_id: id(99) }],
      year_one_anchor: null,
    });
  }
  if (sourceLinked) saved.push(baseCapture);
  let disclosed = priorOnly || sourceLinked;
  const companyPath = `companies/${scope.company_id}/earnings-expectations`;
  const modelPath = `financial-models/${scope.model_id}/expectations/${snapshotId}`;
  await page.route("**/api/research/**", async (route) => {
    const path = new URL(route.request().url()).pathname.split(
      "/api/research/",
    )[1];
    const post = route.request().method() === "POST";
    if (path === `companies/${scope.company_id}/model-input-evidence`)
      return route.fulfill({
        json: sourceLinked ? [evidence, actual] : [evidence],
      });
    if (path === companyPath) {
      if (!post) return route.fulfill({ json: saved });
      const body = route.request().postDataJSON() as CaptureRequest;
      writes.push({ path, body });
      const capture = {
        ...baseCapture,
        reporting_period_end: body.reporting_period_end,
        expected_release_date: body.expected_release_date,
        gaps: body.gaps,
        year_one_anchor: body.year_one_anchor ?? null,
        release_source_url: body.release_source_url ?? null,
      };
      saved.unshift(capture);
      return route.fulfill({ json: capture, status: 201 });
    }
    if (path === modelPath + "/releases")
      return route.fulfill({ json: disclosed ? [release] : [] });
    if (path === modelPath + "/comparisons")
      return route.fulfill({
        json: disclosed
          ? [
              priorOnly
                ? {
                    ...comparison,
                    expectation: saved[0].observations[0],
                    status: "CONTEXT_ONLY",
                    field: null,
                    reason:
                      "No fiscal end for forecast year one was documented.",
                  }
                : comparison,
            ]
          : [],
      });
    if (path === modelPath + "/cross-checks")
      return route.fulfill({ json: [] });
    if (path === companyPath + "/" + snapshotId + "/decisions") {
      if (!post) return route.fulfill({ json: decisions });
      const body = route.request().postDataJSON() as DecisionRequest;
      writes.push({ path, body });
      const result: ExpectationDecision = {
        ...scope,
        ...body,
        id: id(20 + decisions.length),
        capture_id: snapshotId,
        decision_key: comparison.decision_key,
        event_key: comparison.event_key,
        actual_id: actual.id,
        expectation_id: evidence.id,
        metric: actual.metric,
        fiscal_period: actual.fiscal_period,
        period_end: period,
        accepted_value: "0.10",
        unit: "ratio",
        field: comparison.field,
        recorded_at: releaseDate + "T13:00:00Z",
        source_url: issuer,
        proposal_id: body.outcome === "REVISE" ? id(25) : null,
      };
      decisions.unshift(result);
      return route.fulfill({ json: result, status: 201 });
    }
    return route.fallback();
  });
  const url = `/company/${scope.company_id}?view=valuation&listing=${scope.listing_id}&model=${scope.model_id}&desk=reviews`;
  await page.goto(
    sourceLinked
      ? `${url}&from=portfolio&reviewActual=${actual.id}&reviewRevision=${actual.revision_id}&metric=revenue_growth`
      : url,
  );
  return {
    scope,
    writes,
    data,
    decisions,
    saved,
    row: evidence,
    publish: () => {
      disclosed = true;
    },
  };
}

test("an investor freezes an expectation before results, records a wait, and proposes a revision after a recheck", async ({
  page,
}, info) => {
  const f = await expectationFixture(page);
  const panel = page.getByRole("region", { name: "Earnings expectations" });
  await panel.getByRole("button", { name: "New capture" }).click();
  const form = panel.getByRole("form", { name: "Capture expectations" });
  await form.getByLabel("Reporting period end").fill(period);
  await form.getByLabel("Expected release date").fill(releaseDate);
  await form
    .getByLabel("Issuer release calendar link")
    .fill("https://example.org/northline/calendar");
  await form.getByRole("checkbox", { name: /revenue growth/ }).check();
  await form.getByRole("checkbox", { name: /Link forecast year/ }).check();
  await form.getByLabel("Forecast year 1 ends").fill(period);
  await form.getByLabel("Model source URL").fill(modelReference);
  await form.getByLabel("Page, section or workbook cell").fill("DCF, FY 2026");
  await form.getByRole("button", { name: "Add checked gap" }).click();
  await form.getByLabel("Metric", { exact: true }).fill("EBIT margin");
  await form.getByLabel("Fiscal period", { exact: true }).fill("FY 2026");
  await form
    .getByLabel("Source checked")
    .fill("https://example.org/northline/outlook");
  await form
    .getByLabel("What was missing?")
    .fill("No explicit margin outlook.");
  await form.getByRole("button", { name: "Save dated expectations" }).click();
  await expect(
    panel.getByText("Awaiting disclosure", { exact: true }),
  ).toBeVisible();
  const request = f.writes[0].body as CaptureRequest;
  expect(request).toMatchObject({
    model_id: f.scope.model_id,
    listing_id: f.scope.listing_id,
    revision_id: f.scope.revision_id,
    release_source_url: "https://example.org/northline/calendar",
    evidence_ids: [f.row.id],
    year_one_anchor: { period_end: period },
  });
  expect(request.gaps[0].reason).toBe("No explicit margin outlook.");
  await panel.getByText("Captured assumptions & sources").click();
  await expect(
    panel.getByRole("link", { name: "Source checked" }),
  ).toHaveAttribute("href", "https://example.org/northline/outlook");

  f.publish();
  await page.clock.setFixedTime(new Date(releaseDate + "T13:00:00Z"));
  await page.reload();
  await expect(
    panel.getByText("4 percentage points", { exact: false }),
  ).toBeVisible();
  const comparison = panel.getByRole("article", {
    name: "Expected and reported",
  });
  await comparison.getByText("Source & basis", { exact: true }).last().click();
  await expect(
    comparison.getByRole("link", { name: "Northline investor relations" }),
  ).toHaveAttribute("href", issuer);
  await panel.getByRole("button", { name: "Review this result" }).click();
  await panel.getByRole("button", { name: "Wait", exact: true }).click();
  await panel
    .getByLabel("Decision rationale")
    .fill("Waiting for a renewal breakdown.");
  await panel.getByLabel("Evidence needed").fill("Issuer renewal table.");
  await panel
    .getByLabel("Reopen when")
    .fill("The annual supplement is released.");
  await panel.getByRole("button", { name: "Record decision" }).click();
  await expect(
    panel.getByText("Wait for evidence", { exact: true }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Reopen decision" }).click();
  await panel.getByRole("button", { name: "Revise", exact: true }).click();
  await panel.getByLabel(/Proposed revenue growth/).fill("12.5");
  await panel
    .getByLabel("Decision rationale")
    .fill("The supplemental source supports 12.5% growth.");
  await panel
    .getByLabel("Reopen when")
    .fill("New annual guidance is released.");
  await panel.getByRole("button", { name: "Create model proposal" }).click();
  await expect(
    panel.getByRole("link", { name: "Preview model proposal" }),
  ).toHaveAttribute("href", new RegExp(`proposal=${id(25)}`));
  expect(f.decisions[0]).toMatchObject({
    outcome: "REVISE",
    replacement: "0.125",
    previous_decision_id: f.decisions[1].id,
  });
  expect(f.data.writes).toEqual([]);
  expect(f.writes).toHaveLength(3);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (info.project.name === "mobile")
    await panel.screenshot({
      path: info.outputPath("expectation-decision-mobile.png"),
      animations: "disabled",
      scale: "css",
    });
});
test("a prior revision keeps its sources and context without reopening a superseded model", async ({
  page,
}) => {
  const f = await expectationFixture(page, true);
  const panel = page.getByRole("region", { name: "Earnings expectations" });
  await expect(panel.getByText(/Historical capture/)).toBeVisible();
  await expect(
    panel.getByText("Operating context", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Review this result" }),
  ).toHaveCount(0);
  expect(f.writes).toEqual([]);
});

test("a reported observation opens its exact model input and previews a revision before saving", async ({
  page,
}) => {
  const f = await expectationFixture(page, false, true);
  await expect(
    page.getByRole("link", { name: /Reported FY 2026 growth/ }),
  ).toHaveAttribute("href", issuer);
  await expect(
    page.getByRole("link", { name: "Back to Financials" }),
  ).toHaveAttribute("href", /metric=revenue_growth/);
  const panel = page.getByRole("region", { name: "Earnings expectations" });
  await panel.getByRole("button", { name: "Review this result" }).click();
  await panel.getByRole("button", { name: "Revise", exact: true }).click();
  await panel.getByLabel(/Proposed revenue growth/).fill("14.5");
  await panel
    .getByLabel("Decision rationale")
    .fill("Retain the source with the proposed input.");
  await panel
    .getByLabel("Reopen when")
    .fill("Updated comparable figures are released.");
  const save = panel.getByRole("button", { name: "Create model proposal" });
  await expect(save).toBeDisabled();
  await panel.getByRole("button", { name: "Preview impact" }).click();
  const result = panel.getByRole("table", {
    name: "Accepted and draft model comparison",
  });
  await expect(
    result.getByRole("rowheader", { name: "Weighted fair value / share" }),
  ).toBeVisible();
  await expect(
    result.getByRole("rowheader", { name: /Entry price at .* model hurdle/ }),
  ).toBeVisible();
  await expect(save).toBeEnabled();
  expect(f.writes).toHaveLength(0);
  await save.click();
  await expect(
    panel.getByRole("link", { name: "Preview model proposal" }),
  ).toBeVisible();
  expect(f.decisions[0]).toMatchObject({
    actual_id: id(2),
    revision_id: f.scope.revision_id,
    outcome: "REVISE",
    replacement: "0.145",
  });
  expect(f.data.writes).toEqual([]);
});
