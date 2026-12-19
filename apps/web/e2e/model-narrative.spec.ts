import { expect, test, type Page } from "@playwright/test";
import { modelExplorerFixture } from "./fixtures/model-explorer";

const priorRevision = "a7193625-d185-46b8-ba72-0d2f3c3b66ce";
const thesisRevision = "2aaa5dc6-c90d-4c7a-89c9-938ab2779311";
const claim = "Recurring service renewals support sustained revenue growth.";
const observation = "Service agreements renewed at 92% during the quarter.";
const recorded = "2026-10-15T16:00:00Z";
const key = "retention";
const documentId = "3932859a-f60c-43bf-94fb-5ece76cadbad";
const filingUrl = "https://example.org/northline/q3-filing";

async function openNarrative(page: Page, view = "valuation") {
  const data = await modelExplorerFixture(page);
  Object.assign(data.model.current_revision, {
    supporting_evidence: [
      {
        evidence_type: "RESEARCH_REVISION",
        reference_id: documentId,
        relationship: "SUPPORTS",
        note: "Customer renewals",
        summary: "Model input review",
        evidence_status: "PUBLISHED",
        author_id: "synthetic-analyst",
        source_reference: filingUrl,
        observed_at: recorded,
        recorded_at: recorded,
        resolution_status: "VERIFIED",
        resolution_issue: null,
      },
    ],
  });
  const scope = {
    company_id: data.company.id,
    security_id: data.listing.security_id,
    listing_id: data.listing.id,
    model_id: data.model.id,
    revision_id: data.model.current_revision.id,
  };
  const stream = `model-narrative:${scope.model_id}:${key}`;
  const assumption = {
    scenario: "BASE",
    forecast_year: 1,
    field: "revenue_growth",
    label: "Revenue growth",
    unit: "ratio",
    value: "0.10",
  };
  const citation = {
    id: "c2d26dc0-cbb6-4828-aa8c-82db9b797f70",
    relationship: "SUPPORTS",
    source_document_id: null,
    reported_fundamental_observation_id: null,
    source_document_title: null,
    source_document_type: null,
    source_document_url: null,
    reported_fundamental: null,
    source_name: "Northline quarterly report",
    source_url: data.sourceUrl,
    external_identifier: null,
    published_at: "2026-10-14",
    excerpt: observation,
    note: "Customer retention table",
  };
  const revision = {
    id: thesisRevision,
    company_id: scope.company_id,
    security_id: scope.security_id,
    stream_key: stream,
    revision_number: 1,
    contract_version: "1.0.0",
    external_revision_id: "synthetic-retention-1",
    supersedes_revision_id: null,
    author_id: "synthetic-analyst",
    source_id: "synthetic-review",
    source_reference: data.sourceUrl,
    observed_at: recorded,
    recorded_at: recorded,
    status: "PUBLISHED",
    thesis_statement: claim,
    confidence: "MEDIUM",
    rationale: "Retention would sustain recurring service sales.",
    uncertainty: "Only one quarter has been observed.",
    content_fingerprint: "a".repeat(64),
    claims: [
      {
        id: "97976794-c93b-49fa-9eed-fddc7f13d645",
        claim_key: key,
        claim_type: "GROWTH_DRIVER",
        status: "ACTIVE",
        statement: claim,
        confidence: "MEDIUM",
        uncertainty: "Only one quarter has been observed.",
        evidence: [
          citation,
          {
            ...citation,
            id: "0d064ef3-8818-40e4-8b9b-8c9798aa88c0",
            source_name: "Accepted model assumption",
            relationship: "CONTEXT",
            external_identifier: `model-assumption:${priorRevision}:BASE:1:revenue_growth`,
            source_url: null,
            excerpt: null,
            note: null,
          },
          {
            ...citation,
            id: "c791a1ac-c5e8-4844-8d34-081099249e37",
            source_document_id: documentId,
            source_document_title: "Northline quarterly filing",
            source_document_type: "10-Q",
            source_document_url: filingUrl,
            source_name: "Northline quarterly filing",
            source_url: null,
            note: "Note 3, contract revenue",
          },
        ],
      },
    ],
  };
  const brief = {
    ...revision,
    stream_key: `model-brief:${scope.model_id}:${scope.revision_id}`,
    id: documentId,
    thesis_statement: "Long contracts support pricing power.",
    rationale: "Customers face switching costs at renewal.",
    uncertainty: "Look again if contract terms shorten.",
    claims: [],
  };
  const condition = {
    stream_key: stream,
    thesis_revision_id: thesisRevision,
    claim_key: key,
    model_revision_id: priorRevision,
    scenario: assumption.scenario,
    forecast_year: assumption.forecast_year,
    field: assumption.field,
    label: assumption.label,
    bound_value: "0.08",
    current_value: assumption.value,
    unit: assumption.unit,
    numeric_status: "CHANGED",
  };
  await page.route(
    `**/financial-models/${scope.model_id}/narrative`,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        json: { ...scope, assumptions: [assumption], conditions: [condition] },
      });
    },
  );
  await page.route(`**/companies/${scope.company_id}/thesis`, (route) =>
    route.fulfill({
      json: {
        company_id: scope.company_id,
        as_of: null,
        known_at: null,
        streams: [
          {
            stream_key: brief.stream_key,
            current_revision: brief,
            history: [brief],
          },
          {
            stream_key: stream,
            current_revision: revision,
            history: [revision],
          },
        ],
      },
    }),
  );
  await page.route("**/api/research/research-queue", (route) =>
    route.fulfill({
      json: {
        as_of: recorded,
        tasks: [],
        counts: {
          open: 0,
          complete: 0,
          portfolio: 0,
          watchlist: 0,
          candidate: 0,
        },
      },
    }),
  );
  await page.goto(
    `/company/${scope.company_id}?view=${view}&listing=${scope.listing_id}&model=${scope.model_id}`,
  );
  if (view === "valuation")
    await page
      .getByRole("navigation", { name: "Model workspace sections" })
      .getByRole("button", { name: "Narrative", exact: true })
      .click();
  return { data, scope, revision, assumption, condition };
}

test("Narrative and Thesis share one paper, draft history and chapter rail", async ({
  page,
}, info) => {
  const { scope, data } = await openNarrative(page);
  const target = page.getByRole("region", {
    name: "Investment case",
    exact: true,
  });
  await target.getByRole("button", { name: "Edit & discuss" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Investment paper workspace",
  });
  const outline = dialog.getByRole("navigation", { name: "Paper outline" });
  await expect(dialog.locator(".paper-prose")).toContainText(
    "Long contracts support pricing power.",
  );
  await expect(
    dialog.getByRole("button", { name: "Component", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Markdown", exact: true }).click();
  const source = dialog.getByLabel("Investment paper Markdown");
  const original = await source.inputValue();
  const edited =
    original +
    "\n\n## Distribution\n\n" +
    "Higher renewal costs reduce operating leverage. ".repeat(110) +
    "\n\n### Renewal rates\n\nCheck next quarter.";
  await source.fill(edited);
  await dialog.getByRole("button", { name: "Write", exact: true }).click();
  const toggle = outline.getByRole("button", { name: "Toggle contents" });
  await toggle.click();
  const last = outline.getByRole("button", { name: "Renewal rates" });
  await expect(last).toHaveAttribute("data-visible", "false");
  await last.click();
  await expect(last).toHaveAttribute("data-visible", "true");
  await expect(
    dialog.locator("h3").filter({ hasText: "Renewal rates" }),
  ).toBeInViewport();
  if (info.project.name === "desktop") {
    const first = outline.getByRole("button", {
      name: "Rationale",
      exact: true,
    });
    await expect(first).toHaveAttribute("data-visible", "false");
    expect(
      await last.locator("span").evaluate((el) => el.clientWidth),
    ).toBeGreaterThan(
      await first.locator("span").evaluate((el) => el.clientWidth),
    );
    const agent = dialog.getByRole("button", { name: "Toggle agent" });
    await agent.click();
    await expect(agent).toHaveAttribute("aria-expanded", "false");
    await expect(dialog.getByLabel("Message document agent")).toBeHidden();
    await expect(
      dialog.getByRole("button", { name: "Open research agent" }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath("paper-rails.png"),
      scale: "css",
    });
    await dialog.getByRole("button", { name: "Open research agent" }).click();
    await expect(dialog.getByLabel("Message document agent")).toBeVisible();
    await first.click();
    await expect(first).toHaveAttribute("data-visible", "true");
  }
  await toggle.click();
  await dialog.getByRole("button", { name: "Close draft" }).click();
  await page.goto(
    `/company/${scope.company_id}?view=thesis&listing=${scope.listing_id}&model=${scope.model_id}`,
  );
  await page
    .getByRole("button", { name: "Edit & discuss", exact: true })
    .first()
    .click();
  await expect(
    outline.getByRole("button", { name: "Renewal rates" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Markdown", exact: true }).click();
  await expect(source).toHaveValue(edited);
  expect(data.writes).toEqual([]);
});

test("the selected model shows what changed since a condition was reviewed and the investor can inspect its source", async ({
  page,
}) => {
  const { data } = await openNarrative(page);
  await expect(
    page.getByRole("heading", { name: "What has to hold true" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Investment case" }).click();
  await expect(
    page.getByText("Long contracts support pricing power."),
  ).toBeVisible();
  await expect(page.getByText(claim, { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText("Assumption changed", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText(/\b8(?:\.0+)?\s*%/).first()).toBeVisible();
  await expect(page.getByText(/\b10(?:\.0+)?\s*%/).first()).toBeVisible();
  await page.getByText("Evidence and history", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Northline quarterly report" }).first(),
  ).toHaveAttribute("href", data.sourceUrl);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(data.writes).toEqual([]);
});

test("valuation leads to the accepted explanation and the exact assumption behind a review condition", async ({
  page,
}) => {
  const { data, scope } = await openNarrative(page);
  await page.getByRole("button", { name: "See valuation" }).click();
  await page.getByRole("button", { name: "Read model reasoning" }).click();
  const reasoning = page.getByRole("region", { name: "Model reasoning" });
  await expect(
    reasoning.getByText(
      "Service revenue and renewal demand support the base case.",
    ),
  ).toBeVisible();
  await expect(reasoning.getByText(/Accepted revision 1/)).toBeVisible();
  const forecast = reasoning.getByRole("region", {
    name: "DCF scenario forecast",
  });
  await expect(
    forecast.getByRole("table", { name: "BASE scenario operating forecast" }),
  ).toBeVisible();
  await forecast.getByRole("button", { name: "Bear" }).click();
  await expect(
    forecast.getByRole("table", { name: "BEAR scenario operating forecast" }),
  ).toBeVisible();
  await expect(
    forecast.getByRole("link", { name: /Test revenue growth in Year 5/ }),
  ).toHaveAttribute("href", /assumptionScenario=BEAR&assumptionYear=5/);
  await reasoning.getByText("Sources recorded with this revision").click();
  await expect(
    reasoning.getByRole("link", { name: "Model input review" }),
  ).toHaveAttribute("href", filingUrl);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await reasoning.getByRole("button", { name: "Market expectations" }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("desk") === "market-expectations",
  );
  await expect(page.getByRole("region", { name: /priced in/ })).toBeVisible();
  await page.getByRole("button", { name: "Narrative", exact: true }).click();
  await reasoning.getByRole("link", { name: "Investment case" }).click();
  await expect(
    page.getByRole("region", { name: "Investment case", exact: true }),
  ).toBeInViewport();
  await reasoning.getByRole("link", { name: "Review conditions" }).click();
  await expect(page).toHaveURL(
    (url) => url.hash === "#model-review-conditions",
  );
  const conditions = page.getByRole("region", { name: "Model narrative" });
  await expect(
    conditions.getByText("Retention would sustain recurring service sales."),
  ).toBeVisible();
  await expect(
    conditions.getByText("Reviewed against an earlier model revision"),
  ).toBeVisible();
  await conditions
    .getByRole("link", { name: "Test current assumption" })
    .click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("model") === scope.model_id &&
      url.searchParams.get("listing") === scope.listing_id &&
      url.searchParams.get("assumptionRevision") === scope.revision_id &&
      url.searchParams.get("assumptionScenario") === "BASE" &&
      url.searchParams.get("assumptionYear") === "1" &&
      url.searchParams.get("assumptionField") === "revenue_growth",
  );
  await page.getByRole("link", { name: "Back to model reasoning" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("desk") === "narrative" &&
      url.searchParams.get("model") === scope.model_id &&
      url.searchParams.get("listing") === scope.listing_id &&
      !url.searchParams.has("assumptionRevision"),
  );
  expect(data.writes).toEqual([]);
});

test("an accepted source scenario shows its recorded rationale and supported review actions", async ({
  page,
}) => {
  const { company, listing, reviewedModelId } =
    await modelExplorerFixture(page);
  await page.goto(
    `/company/${company.id}?view=valuation&desk=narrative&listing=${listing.id}&model=${reviewedModelId}`,
  );
  const reasoning = page.getByRole("region", { name: "Model reasoning" });
  await expect(reasoning.getByText(/Accepted revision 1/)).toBeVisible();
  await expect(
    reasoning.getByRole("button", { name: "Financial evidence" }),
  ).toBeVisible();
  await expect(
    reasoning.getByRole("button", { name: "Market expectations" }),
  ).toHaveCount(0);
  await expect(
    reasoning.getByRole("region", { name: "DCF scenario forecast" }),
  ).toHaveCount(0);
});

test("the thesis links the reviewed input and the current value to the exact model condition", async ({
  page,
}) => {
  const { data, scope } = await openNarrative(page, "thesis");
  await page.getByText("Linked model conditions", { exact: true }).click();
  const conditions = page.getByRole("region", {
    name: "Model-linked conditions",
  });
  await expect(conditions.getByText(claim, { exact: true })).toBeVisible();
  await expect(
    conditions.getByText("Revenue growth · BASE · Year 1"),
  ).toBeVisible();
  await expect(conditions.getByText("Assumption changed")).toBeVisible();
  await expect(conditions.getByText("8%", { exact: true })).toBeVisible();
  await expect(conditions.getByText("10%", { exact: true })).toBeVisible();
  await expect(
    conditions.getByRole("link", { name: "Northline quarterly report" }),
  ).toHaveAttribute("href", data.sourceUrl);
  const link = conditions.getByRole("link", { name: "Review model condition" });
  await link.click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("desk") === "narrative" &&
      url.searchParams.get("model") === scope.model_id &&
      url.searchParams.get("listing") === scope.listing_id &&
      url.hash === `#model-condition-${thesisRevision}`,
  );
  await expect(
    page
      .locator(`#model-condition-${thesisRevision}`)
      .getByText(claim, { exact: true }),
  ).toBeVisible();
  expect(data.writes).toEqual([]);
});

test("adding a condition submits its source and current model binding and leaves a rejected edit available", async ({
  page,
}) => {
  const { data, scope } = await openNarrative(page);
  const statement =
    "Field-service demand can sustain the first-year growth assumption.";
  const url = "https://example.org/northline/field-service-report";
  let attempts = 0;
  let submitted: unknown;
  await page.route(
    `**/api/research/financial-models/${scope.model_id}/narrative`,
    (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      attempts++;
      submitted = route.request().postDataJSON();
      return route.fulfill({
        status: 409,
        json: { detail: "Refresh the current review." },
      });
    },
  );
  await page
    .getByRole("button", { name: "Add condition", exact: true })
    .click();
  await page
    .getByLabel("What has to hold true?", { exact: true })
    .fill(statement);
  await page
    .getByLabel("Why it matters", { exact: true })
    .fill("Service sales underpin expected growth.");
  await page
    .getByLabel("What would challenge it?", { exact: true })
    .fill("Two quarters of falling renewal rates.");
  await page
    .getByLabel("Source name", { exact: true })
    .fill("Northline interim report");
  await page.getByLabel("Source URL", { exact: true }).fill(url);
  await page
    .getByLabel("Evidence locator", { exact: true })
    .fill("Page 12, service sales");
  expect(attempts).toBe(0);
  await page
    .getByRole("button", { name: "Save condition", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: /refresh the review/i }),
  ).toBeVisible();
  expect(attempts).toBe(1);
  expect(submitted).toMatchObject({
    company_id: scope.company_id,
    stream_key: expect.stringContaining(`model-narrative:${scope.model_id}:`),
    supersedes_revision_id: null,
    claims: [
      expect.objectContaining({
        statement,
        evidence: expect.arrayContaining([
          expect.objectContaining({ source_url: url }),
          expect.objectContaining({
            external_identifier: `model-assumption:${scope.revision_id}:BASE:1:revenue_growth`,
          }),
        ]),
      }),
    ],
  });
  await expect(
    page.getByLabel("What has to hold true?", { exact: true }),
  ).toHaveValue(statement);
  expect(data.writes).toEqual([]);
});

async function mockAcceptedReview(
  page: Page,
  {
    scope,
    revision,
    assumption,
    condition,
  }: Awaited<ReturnType<typeof openNarrative>>,
) {
  const nextId = "ca1f5a67-234a-41eb-914c-89955adf0420";
  const submissions: unknown[] = [];
  await page.route(
    `**/api/research/financial-models/${scope.model_id}/narrative`,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const body = route.request().postDataJSON();
      submissions.push(body);
      const previousClaim = revision.claims[0];
      const inputClaim = body.claims[0];
      const evidence = inputClaim.evidence.map(
        (entry: {
          external_identifier?: string;
          source_document_id?: string;
          source_url?: string;
        }) => {
          const previous = previousClaim.evidence.find(
            (item) =>
              (entry.external_identifier?.startsWith("model-assumption:") &&
                item.external_identifier?.startsWith("model-assumption:")) ||
              (entry.source_document_id &&
                entry.source_document_id === item.source_document_id) ||
              (entry.source_url && entry.source_url === item.source_url),
          );
          if (!previous)
            throw new Error(
              "Missing synthetic readback for the submitted citation.",
            );
          return { ...previous, ...entry };
        },
      );
      const updated = {
        ...revision,
        ...body,
        id: nextId,
        revision_number: 2,
        recorded_at: body.observed_at,
        claims: [{ ...previousClaim, ...inputClaim, evidence }],
      };
      await page.route(
        `**/financial-models/${scope.model_id}/narrative`,
        (read) => {
          if (read.request().method() !== "GET") return read.fallback();
          return read.fulfill({
            json: {
              ...scope,
              assumptions: [assumption],
              conditions: [
                {
                  ...condition,
                  thesis_revision_id: nextId,
                  model_revision_id: scope.revision_id,
                  bound_value: assumption.value,
                  current_value: assumption.value,
                  numeric_status: "UNCHANGED",
                },
              ],
            },
          });
        },
      );
      await page.route(`**/companies/${scope.company_id}/thesis`, (read) =>
        read.fulfill({
          json: {
            company_id: scope.company_id,
            as_of: null,
            known_at: null,
            streams: [
              {
                stream_key: revision.stream_key,
                current_revision: updated,
                history: [updated, revision],
              },
            ],
          },
        }),
      );
      return route.fulfill({
        status: 201,
        json: { result: "PUBLISHED", revision: updated },
      });
    },
  );
  return submissions;
}

test("reviewing a condition advances its own revision and shows the refreshed assumption", async ({
  page,
}) => {
  const fixture = await openNarrative(page);
  const { data, scope, revision } = fixture;
  const submissions = await mockAcceptedReview(page, fixture);
  const statement =
    "Contract renewals continue to support the updated growth rate.";
  await page
    .getByRole("button", { name: "Review condition", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Northline quarterly filing" }),
  ).toHaveAttribute("href", filingUrl);
  await expect(
    page.getByLabel("What has to hold true?", { exact: true }),
  ).toHaveValue(claim);
  await page
    .getByLabel("What has to hold true?", { exact: true })
    .fill(statement);
  await page
    .getByRole("button", { name: "Save condition", exact: true })
    .click();
  await expect(
    page.getByText(statement, { exact: true }).first(),
  ).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({
    stream_key: revision.stream_key,
    supersedes_revision_id: revision.id,
    claims: [
      expect.objectContaining({
        claim_key: key,
        statement,
        evidence: expect.arrayContaining([
          expect.objectContaining({ source_url: data.sourceUrl }),
          expect.objectContaining({
            source_document_id: documentId,
            source_url: null,
            note: "Note 3, contract revenue",
          }),
          expect.objectContaining({
            external_identifier: `model-assumption:${scope.revision_id}:BASE:1:revenue_growth`,
          }),
        ]),
      }),
    ],
  });
  await expect(
    page.getByText("Assumption changed", { exact: true }),
  ).toHaveCount(0);
  expect(data.writes).toEqual([]);
});

test("an agent proposal must match the accepted model and is only saved after explicit review", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-10-17T17:00:00Z"));
  const fixture = await openNarrative(page);
  const { scope, revision, data } = fixture;
  const submissions = await mockAcceptedReview(page, fixture);
  const statement =
    "Renewals remain strong enough to support first-year service growth.";
  const rationale =
    "Renewal rates remained above the floor assumed in the model.";
  const citation = {
    relationship: "SUPPORTS",
    source_name: "Northline quarterly report",
    source_url: data.sourceUrl,
    published_at: "2026-10-14",
    note: "Customer retention table",
  };
  const binding = {
    relationship: "CONTEXT",
    source_name: "Accepted model assumption",
    external_identifier: `model-assumption:${scope.revision_id}:BASE:1:revenue_growth`,
  };
  const candidate = {
    contract_type: "InvestmentThesisContractV1",
    contract_version: "1.0.0",
    company_id: scope.company_id,
    security_id: scope.security_id,
    stream_key: revision.stream_key,
    supersedes_revision_id: revision.id,
    external_revision_id: "agent-retention-review-2026-10",
    author_id: "thesis-research-agent",
    source_id: "synthetic-agent-review",
    source_reference: data.sourceUrl,
    observed_at: "2026-10-16T17:00:00Z",
    status: "PUBLISHED",
    thesis_statement: statement,
    confidence: "MEDIUM",
    rationale,
    uncertainty: revision.uncertainty,
    claims: [
      {
        claim_key: key,
        claim_type: "GROWTH_DRIVER",
        status: "ACTIVE",
        statement,
        confidence: "MEDIUM",
        uncertainty: revision.uncertainty,
        evidence: [citation, binding],
      },
    ],
  };
  const stale = {
    ...candidate,
    claims: [
      {
        ...candidate.claims[0],
        evidence: [
          citation,
          {
            ...binding,
            external_identifier: `model-assumption:${priorRevision}:BASE:1:revenue_growth`,
          },
        ],
      },
    ],
  };
  await page
    .getByRole("button", { name: "Review agent proposal", exact: true })
    .click();
  const proposal = page.getByLabel("Proposal JSON", { exact: true });
  await proposal.fill(JSON.stringify(stale));
  await page
    .getByRole("button", { name: "Preview proposal", exact: true })
    .click();
  await expect(
    page
      .getByRole("region", { name: "Agent proposal review" })
      .getByRole("alert"),
  ).toHaveText(
    "The accepted assumption or model revision changed. Request an updated proposal.",
  );
  await expect(
    page.getByRole("button", { name: "Accept proposal", exact: true }),
  ).not.toBeVisible();
  expect(submissions).toHaveLength(0);
  const modelCase = {
    ...candidate,
    stream_key: `model-brief:${scope.model_id}:${scope.revision_id}`,
    supersedes_revision_id: documentId,
    claims: [{ ...candidate.claims[0], evidence: [citation] }],
  };
  await proposal.fill(JSON.stringify(modelCase));
  await page
    .getByRole("button", { name: "Preview proposal", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Accept investment case", exact: true }),
  ).toBeVisible();
  expect(submissions).toHaveLength(0);
  await proposal.fill(JSON.stringify(candidate));
  await page
    .getByRole("button", { name: "Preview proposal", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Review proposed condition",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(statement, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(rationale, { exact: true }).first(),
  ).toBeVisible();
  expect(submissions).toHaveLength(0);
  await page
    .getByRole("button", { name: "Accept proposal", exact: true })
    .click();
  await expect(
    page.getByRole("article").getByRole("heading", { name: statement }),
  ).toBeVisible();
  expect(submissions).toEqual([candidate]);
  expect(data.writes).toEqual([]);
});
