import { expect, test } from "@playwright/test";
import { iso, portfolioFixture, portfolioId } from "./fixtures/portfolio";
import type { Mandate, StrategyEdit } from "../src/lib/strategy";

test("Strategy collaboration tracks selected edits, draft restores and publication", async ({
  page,
}, info) => {
  const mobile = info.project.name === "mobile";
  if (mobile) await page.emulateMedia({ colorScheme: "dark" });
  const overview = portfolioFixture();
  const revisions: Mandate[] = [];
  const history: Record<string, StrategyEdit[]> = {};
  const edits = [
    {
      before: "Review risk regularly.",
      after: "Review risk after each earnings release.",
    },
    {
      before: "Check the moat.",
      after: "Check pricing power and customer retention.",
    },
  ];
  const endpoint = "**/api/research/portfolios/" + portfolioId;
  await page.route("**/api/research/**", (r) =>
    r.fulfill({ status: 404, json: {} }),
  );
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(endpoint + "/overview", (r) =>
    r.fulfill({ json: overview }),
  );
  await page.route(endpoint + "/strategy", (r) => {
    if (r.request().method() === "POST") {
      const input = r.request().postDataJSON();
      expect(Object.keys(input).sort()).toEqual([
        "agent_edits",
        "base_version",
        "reason",
        "rules",
      ]);
      expect(input.agent_edits).toEqual(edits.slice(0, 1));
      expect(input.rules.markdown).toContain(edits[0].after);
      history["1"] = input.agent_edits;
      revisions.unshift({
        portfolio_id: portfolioId,
        version: 1,
        recorded_at: iso,
        reason: input.reason,
        rules: input.rules,
      });
    }
    return r.fulfill({
      json: {
        portfolio_id: portfolioId,
        revisions,
        agent_available: true,
        agent_edits: history,
      },
    });
  });
  let suggestedVersion = 0;
  await page.route(endpoint + "/strategy/discuss", (r) => {
    const cmd = r.request().postDataJSON();
    const ask = cmd.mode === "ask";
    if (!ask) suggestedVersion = cmd.draft_version;
    expect(cmd.markdown).toContain(edits[0].before);
    expect(cmd.conversation).toHaveLength(ask ? 0 : 1);
    return r.fulfill({
      json: {
        portfolio_id: portfolioId,
        base_version: 0,
        draft_version: cmd.draft_version,
        reply: ask
          ? "The timing of your review is unclear."
          : "I suggested a review trigger and two ways to assess the moat.",
        edits: ask ? [] : edits,
      },
    });
  });
  await page.goto("/portfolio/overview#portfolio-strategy");
  const panel = page.getByRole("region", { name: "Investment strategy" });
  const button = (name: string) =>
    panel.getByRole("button", { name, exact: true });
  await button("Start blank").click();
  await panel.getByLabel("Horizon").fill("10");
  await panel.getByLabel("Required return").fill("15");
  await button("Markdown").click();
  await panel
    .getByLabel("Strategy document Markdown")
    .fill(
      "## Business quality\n\nLook for durable returns on incremental capital.\n\n## Risk management\n\nReview risk regularly. Check the moat.",
    );
  await button("Preview").click();
  if (mobile) await button("Discussion").click();
  else {
    const grip = panel.getByRole("separator", { name: "Discussion width" });
    await grip.press("ArrowRight");
    await expect(grip).toHaveAttribute("aria-valuenow", "37");
  }
  const input = panel.getByLabel("Message strategy agent");
  const send = button("Send to strategy agent");
  await input.fill("Where is my strategy too vague?");
  await send.click();
  await expect(
    panel.getByText("The timing of your review is unclear."),
  ).toBeVisible();
  await button("Suggest edits").click();
  await input.fill("Tighten the risk section.");
  await send.click();
  await expect(panel.locator("del").first()).toContainText("regularly");
  await expect(panel.locator("ins").first()).toContainText("after each");
  await panel.getByLabel("Change 2").uncheck();
  if (mobile)
    await panel.evaluate((el) => el.scrollIntoView({ block: "start" }));
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: info.outputPath("collaboration.png"),
    scale: "css",
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(revisions).toHaveLength(0);
  await page.reload();
  await button("Resume draft").click();
  if (mobile) await button("Discussion (2)").click();
  await expect(panel.getByLabel("Change 2")).not.toBeChecked();
  await button("Apply selected (1)").click();
  const editor = panel.getByRole("textbox", {
    name: "Strategy document",
    exact: true,
  });
  await expect(editor).toContainText(edits[0].after);
  await expect(editor).toContainText(edits[1].before);
  await button("Versions").click();
  await expect(panel.getByText(/Agent · Latest/)).toBeVisible();
  await button("Restore D" + suggestedVersion).click();
  await expect(editor).toContainText(edits[0].before);
  await button("Versions").click();
  await button("Restore D" + (suggestedVersion + 1)).click();
  await expect(editor).toContainText(edits[0].after);
  await page.reload();
  await button("Resume draft").click();
  await expect(editor).toContainText(edits[0].after);
  await expect(panel.getByLabel("Required return")).toHaveValue("15");
  await panel
    .getByLabel("Reason for this version")
    .fill("Specify the risk review trigger");
  await button("Publish strategy v1").click();
  await expect(panel.getByRole("status")).toContainText("v1");
  await page.reload();
  await panel.getByText("Accepted agent edits (1)").click();
  await expect(panel.locator("del")).toContainText("regularly");
  await expect(panel.locator("ins")).toContainText("after each");
});
