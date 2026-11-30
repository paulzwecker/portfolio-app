import { expect, test } from "@playwright/test";
import { modelExplorerFixture } from "./fixtures/model-explorer";
import { contractRevision, scenarioNames } from "./fixtures/accepted-model";

const modelId = "92777537-f2bc-41ed-af16-a9eac7c45e78";
const revisionId = "675db6d2-b8ea-4133-b436-ad214ba1ee74";
const nextRevisionId = "675db6d2-b8ea-4133-b436-ad214ba1ee75";

for (const method of ["owner-cash-flow", "residual-income"] as const) {
  test(`${method} reviews the exact accepted inputs and protects the revision boundary`, async ({
    page,
  }) => {
    const data = await modelExplorerFixture(page);
    const owner = method === "owner-cash-flow";
    const scenarios = scenarioNames.map((scenario) => ({
      scenario,
      probability: scenario === "BASE" ? "0.6" : "0.2",
      terminal_growth: "0.02",
      rationale: "Reviewed synthetic assumptions",
      ...(owner
        ? {
            required_return: "0.09",
            years: Array.from({ length: 10 }, (_, i) => ({
              forecast_year: i + 1,
              revenue_growth: scenario === "BASE" ? "0.11" : "0.08",
              owner_cash_flow_margin: "0.16",
              diluted_shares: i === 9 ? "9.8" : null,
            })),
          }
        : { starting_roe: "0.11", mature_roe: "0.10", cost_of_equity: "0.09" }),
    }));
    const projections = scenarioNames.flatMap((scenario) =>
      Array.from({ length: 10 }, (_, i) => ({
        scenario,
        forecast_year: i + 1,
        terminal_value_per_share: null,
        ...(owner
          ? {
              revenue: "110",
              owner_cash_flow: "15",
              owner_cash_flow_per_share: "1.5",
              present_value_per_share: "1.2",
            }
          : {
              beginning_book_value_per_share: "13",
              return_on_equity: "0.11",
              net_income_per_share: "1.43",
              dividend_per_share: "0.5",
              ending_book_value_per_share: "13.93",
              residual_income_per_share: "0.26",
              present_value_residual_income: "0.24",
            }),
      })),
    );
    const outputs = {
      ...contractRevision.outputs,
      revision_id: revisionId,
      return_methodology: {
        ...contractRevision.outputs.return_methodology,
        code: owner
          ? "OWNER_CASH_FLOW_EQUITY_IRR"
          : "RESIDUAL_INCOME_EQUITY_IRR",
        perspective: "EQUITY",
        title: owner ? "Owner cash flow return" : "Residual income return",
        cash_flow_basis: "Model-specific equity cash flow",
        entry_value_basis: "Listing price",
        comparability_group: "EQUITY",
      },
    };
    const revision = {
      ...contractRevision,
      id: revisionId,
      model_id: modelId,
      methodology_version: owner
        ? "owner-cash-flow-10y-v1"
        : "residual-income-10y-fade-v1",
      base: owner
        ? { base_revenue: "100", net_cash: "2", diluted_shares: "10" }
        : { current_book_value_per_share: "13", payout_ratio: "0.35" },
      scenarios,
      projections,
      outputs,
    };
    const model = {
      ...data.model,
      id: modelId,
      model_name: owner ? "Owner cash flow" : "Book value",
      model_type: owner ? "OWNER_CASH_FLOW_10Y" : "RESIDUAL_INCOME_10Y_FADE",
      current_revision: revision,
      current_revision_id: revisionId,
      history: [revision],
    };
    let served: object = model;
    let previewCount = 0;
    let acceptanceCount = 0;
    await page.route(
      `**/api/research/companies/${data.company.id}/canonical-financial-models`,
      (route) => route.fulfill({ json: [served] }),
    );
    await page.route(
      `**/api/research/canonical-financial-models/${modelId}/${method}/revisions**`,
      async (route) => {
        const request = route.request();
        expect(request.method()).toBe("POST");
        const body = request.postDataJSON();
        expect(body.base_revision_id).toBe(revisionId);
        expect(body.base).toEqual(revision.base);
        expect(body.scenarios).toEqual(
          scenarios.map((row) =>
            row.scenario !== "BASE"
              ? row
              : "years" in row
                ? {
                    ...row,
                    years: row.years.map((v) =>
                      v.forecast_year === 1
                        ? { ...v, revenue_growth: "0.145" }
                        : v,
                    ),
                  }
                : { ...row, starting_roe: "0.145" },
          ),
        );
        if (request.url().endsWith("/preview")) {
          previewCount++;
          return route.fulfill({
            json: {
              model_id: modelId,
              base_revision_id: revisionId,
              current_revision_id: revisionId,
              current_revision_number: 1,
              model_currency: "USD",
              projections,
              outputs: { ...outputs, weighted_fv: "22.5" },
            },
          });
        }
        acceptanceCount++;
        expect(body.rationale).toBe("Verified against the quarterly report");
        if (!owner)
          return route.fulfill({
            status: 409,
            json: { detail: "Base revision has advanced" },
          });
        const accepted = {
          ...revision,
          id: nextRevisionId,
          base_revision_id: revisionId,
          revision_number: 2,
          rationale: body.rationale,
          scenarios: body.scenarios,
          outputs: {
            ...outputs,
            revision_id: nextRevisionId,
            weighted_fv: "22.5",
          },
        };
        served = {
          ...model,
          current_revision_id: nextRevisionId,
          current_revision: accepted,
          history: [accepted, revision],
        };
        return route.fulfill({ json: accepted });
      },
    );
    await page.goto(
      `/company/${data.company.id}?view=valuation&model=${modelId}&listing=${data.listing.id}`,
    );
    const sections = page.getByRole("navigation", {
      name: "Model workspace sections",
    });
    await sections
      .getByRole("button", { name: "Assumptions", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Edit accepted assumptions" })
      .click();
    const editor = page.locator("#canonical-model-archetypes");
    await expect(
      editor.getByRole("button", { name: "Base", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    if (owner)
      await expect(editor.getByLabel("Forecast year")).toHaveValue("1");
    else await expect(editor.getByLabel("Forecast year")).toHaveCount(0);
    const input = editor.getByLabel(
      owner ? "Revenue growth (%)" : "Starting return on equity (%)",
      { exact: true },
    );
    await expect(input).toHaveValue("11");
    await input.fill("14.5");
    await editor.getByRole("button", { name: "Preview changes" }).click();
    await editor.getByRole("button", { name: "Review revision" }).click();
    const accept = editor.getByRole("button", {
      name: "Accept model revision",
    });
    await expect(accept).toBeDisabled();
    expect(previewCount).toBe(1);
    expect(acceptanceCount).toBe(0);
    await editor
      .getByLabel("Revision rationale")
      .fill("Verified against the quarterly report");
    await accept.click();
    if (owner) await expect(editor).toHaveCount(0);
    else {
      await expect(
        editor.getByText("The model advanced while you edited.", {
          exact: false,
        }),
      ).toBeVisible();
      await expect(
        editor.getByRole("button", { name: "Preview changes" }),
      ).toBeDisabled();
    }
    expect(acceptanceCount).toBe(1);
    expect(data.writes).toEqual([]);
  });
}
