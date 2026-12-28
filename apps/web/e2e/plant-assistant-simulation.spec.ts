import { expect, test, type Page } from "@playwright/test";
const preview = "/lean-lab/factory-twin/plant?view=assistant-preview";
const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const panel = (page: Page) =>
  page.getByRole("region", { name: "Simulation experiments" });
const example = async (p: Page, name: RegExp) => {
  await p.getByRole("button", { name }).click();
  await click(p, "Send message");
};

test("the preview starts a paired Lab comparison directly from the suggested form", async ({
  page,
}) => {
  test.setTimeout(120000);
  const api: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/")) api.push(r.url());
  });
  await page.goto(preview);
  await example(page, /Compare Lab shifts/);
  const w = panel(page);
  await expect(w).toBeVisible();
  const start = w.getByRole("button", { name: "Run Monte Carlo" });
  await expect(start).toBeEnabled();
  await expect(w).toContainText("Example only");
  await expect(w.getByLabel("Run mode")).toHaveValue("automatic");
  await expect(w.getByLabel("Trials per setting")).toHaveCount(0);
  const tolerance = w.getByLabel("Input tolerance in percentage points");
  await expect(tolerance).toHaveValue("5");
  await tolerance.fill("26");
  await expect(start).toBeDisabled();
  await w.getByLabel("Run mode").selectOption("fixed");
  await expect(start).toBeEnabled();
  await w.getByLabel("Trials per setting").fill("");
  await expect(start).toBeDisabled();
  await w.getByLabel("Run mode").selectOption("automatic");
  await expect(tolerance).toHaveValue("5");
  await expect(start).toBeEnabled();
  await w.getByLabel("€ per extra staffed shift post per week").fill("1500");
  await expect(w.getByLabel("Experiment overview")).toHaveCount(0);
  await start.click();
  await expect(
    w.getByRole("group", { name: "Convergence criteria" }),
  ).toContainText("Matched settings");
  const pause = w.getByRole("button", { name: "Pause & keep results" });
  await expect(pause).toBeEnabled({ timeout: 80000 });
  await pause.click();
  const report = w.getByRole("region", { name: "Experiment overview" });
  await expect(report).toBeVisible({ timeout: 80000 });
  await expect(report).toContainText("Lab example");
  await expect(report).toContainText("€1,500.00");
  await expect(report).toContainText("€3,000.00");
  await expect(report).toContainText("Paused by request · Not converged");
  await expect(report).toContainText("matched trials");
  await expect(report.getByRole("row")).toHaveCount(4);
  await expect(report).not.toContainText("Unavailable");
  await click(page, "Go to resume controls");
  await expect(
    w.getByRole("button", { name: "Resume until convergence" }),
  ).toBeFocused();
  await click(page, "Results");
  await click(page, "Experiments");
  await expect(report).toBeVisible();
  expect(api).toEqual([]);
});

test("switching to the current plan blocks an unlinked Lab and the remedy preserves manual edits", async ({
  page,
}) => {
  await page.goto(preview);
  await example(page, /Compare Lab shifts/);
  const w = panel(page);
  await click(page, "Review experiment");
  await click(page, "Return to current plant");
  const start = w.getByRole("button", { name: "Run Monte Carlo" });
  await expect(start).toBeDisabled();
  await expect(w).toContainText("No linked task");
  await w.getByLabel("€ per extra staffed shift post per week").fill("1500");
  await w.getByLabel("Run mode").selectOption("fixed");
  await w.getByLabel("Trials per setting").fill("2");
  await click(page, "Use sample inspections");
  await expect(start).toBeEnabled();
  await expect(w.getByLabel("Trials per setting")).toHaveValue("2");
  await click(page, "Discuss experiment");
  await page.getByLabel("Message assistant").fill("5 trials");
  await click(page, "Send message");
  await click(page, "Use suggestion");
  await expect(w.getByLabel("Trials per setting")).toHaveValue("5");
  await expect(
    w.getByLabel("€ per extra staffed shift post per week"),
  ).toHaveValue("1500");
  await expect(start).toBeEnabled();
  await expect(w.getByLabel("Experiment overview")).toHaveCount(0);
});

test("M2 receiving is blocked before attaching the group to an actual order", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto(preview);
  await example(page, /Goods receipt to M2/);
  await click(page, "Accept");
  await click(page, "Examples");
  await example(page, /Check simulation readiness/);
  const w = panel(page);
  await expect(w).toContainText("No receiving path");
  await click(page, "Prepare experiment");
  const start = w.getByRole("button", { name: "Run Monte Carlo" });
  await expect(start).toBeDisabled();
  await click(page, "Review blocked checks");
  await expect(w.locator(".sr-readiness summary")).toBeFocused();
  await w
    .getByRole("combobox", { name: "Production order", exact: true })
    .selectOption({ index: 1 });
  await click(page, "Apply to order");
  await expect(start).toBeEnabled();
  await w
    .locator("summary")
    .filter({ hasText: "Simulation readiness" })
    .click();
  await expect(w).toContainText("does not reserve stock");
  await click(page, "Undo receiving check on A03");
  await expect(start).toBeDisabled();
});

test("readiness and backlog work without sending a chat message", async ({
  page,
}) => {
  await page.goto(preview);
  await click(page, "Collapse assistant");
  await click(page, "Simulate");
  await click(page, "Experiments");
  const w = panel(page);
  await w
    .getByRole("combobox", { name: "Question", exact: true })
    .selectOption("lab");
  await expect(w).toContainText("No linked task");
  await w.getByRole("button", { name: /Add findings to backlog/ }).click();
  await click(page, "Open backlog");
  await expect(
    page.getByRole("rowheader").filter({ hasText: "Weekly Lab staffing" }),
  ).toHaveCount(1);
});

test("owner can discuss a reviewed simulation without sharing private study data", async ({
  page,
}) => {
  const requests: Record<string, unknown>[] = [];
  const proposal = {
    mode: "experiment",
    scope: "production",
    question: "Compare vehicles",
    rationale: "Capacity",
    lever: "vehicles",
    values: [1, 2],
    weeks: 2,
    trials: 5,
    metric: "area",
    includeCost: false,
    targetId: "",
  };
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const req = route.request().postDataJSON();
    requests.push(req);
    await route.fulfill({
      json: {
        reply: "Review the trial budget.",
        questions: [],
        changes: [],
        simulation: { ...proposal, trials: req.simulation ? 8 : 5 },
      },
    });
  });
  await page.goto("/lean-or-leave/site-builder#processes");
  await click(page, "Open assistant");
  await page.getByLabel("Message assistant").fill("Compare vehicles");
  await click(page, "Send message");
  const w = panel(page);
  await expect(w.getByLabel("Run mode")).toHaveValue("automatic");
  await w.getByLabel("Run mode").selectOption("fixed");
  await expect(w.getByLabel("Trials per setting")).toHaveValue("5");
  await w.getByLabel("Trials per setting").fill("6");
  await w
    .getByLabel("Description", { exact: true })
    .fill("Do not share this note");
  await click(page, "Discuss experiment");
  await page.getByLabel("Message assistant").fill("Increase to 8 trials");
  await expect(
    page.getByRole("button", { name: "Send message", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Include plant context").check();
  await click(page, "Send message");
  await click(page, "Use suggestion");
  await expect(w.getByLabel("Trials per setting")).toHaveValue("8");
  await expect(w.getByLabel("Description", { exact: true })).toHaveValue(
    "Do not share this note",
  );
  expect(requests[0].simulation).toBeUndefined();
  expect(requests[1].simulation).toMatchObject({
    trials: 6,
    lever: "vehicles",
  });
  expect(JSON.stringify(requests[1])).not.toContain("Do not share this note");
  expect(requests).toHaveLength(2);
});

test("Lab evidence explains a queue shift, verifies a delayed order and tests a new campaign locally", async ({
  page,
}) => {
  test.setTimeout(180000);
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/")) calls.push(r.url());
  });
  await page.goto(preview);
  await example(page, /Compare Lab shifts/);
  const w = panel(page);
  await w.getByLabel("Run mode").selectOption("fixed");
  await w.getByLabel("Trials per setting").fill("3");
  await expect(w.getByLabel("Convergence method")).toHaveValue("distribution");
  await click(page, "Run Monte Carlo");
  const area = w.getByRole("region", { name: "Experiment analysis" });
  await expect(area).toBeVisible({ timeout: 80000 });
  await area.getByLabel("Analysis setting").selectOption("2");
  await expect(area).toContainText("A23-1 moved ahead of A22-1");
  await expect(area).toContainText("The larger Lab queue shifted");
  await click(page, "Analyze with assistant");
  const chat = page.getByRole("log", { name: "Assistant conversation" });
  await expect(chat).toContainText("Assistant · Local analysis");
  await expect(chat).toContainText("A22-1");
  await page
    .getByLabel("Message assistant")
    .fill("Wohin hat sich der Engpass verschoben?");
  await click(page, "Send message");
  await expect(chat.getByText("Assistant · Local analysis")).toHaveCount(2);
  await click(page, "Inspect evidence · Run 2");
  await expect(area).toContainText("Verified replay · Run 2 · Seed 43", {
    timeout: 30000,
  });
  await area.getByText(/Order changes · 25/).click();
  const lots = area.getByRole("table", { name: "Batch changes" });
  await area.getByLabel("Filter orders and batches").fill("A22-1");
  await expect(lots).toContainText("5,339 → 7,503");
  await click(page, "Close replay");
  await area.getByText("Test the campaign rule on M3", { exact: true }).click();
  await click(page, "Run campaign check");
  await expect(
    area.getByRole("table", { name: "Campaign comparison" }),
  ).toContainText("M3 · 2 batches", { timeout: 60000 });
  await expect(area).toContainText("3 pairs per rule");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await area.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
  await click(page, "Edit settings");
  await expect(area).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("extended Lab experiment applies a receiving rule to new demand and keeps explicit measurement protocols", async ({
  page,
}) => {
  test.setTimeout(150000);
  await page.goto(preview);
  await example(page, /Compare Lab shifts/);
  const w = panel(page);
  await w.getByLabel("Weeks", { exact: true }).fill("4");
  await w
    .getByRole("combobox", { name: "Demand", exact: true })
    .selectOption("pool");
  await w.getByLabel("Warm-up weeks").selectOption("1");
  const check = w.getByLabel("Receiving check on new pool orders");
  await expect(check).toHaveValue("A01");
  await check.selectOption("");
  await expect(w).toContainText("New pool orders skip this check");
  await check.selectOption("A01");
  await w.getByText(/Lab work in this experiment/).click();
  await w.getByLabel("Split incoming inspections").check();
  await w.getByLabel("Include Lab staff on production samples").check();
  await expect(w.getByLabel("Lab measurement staffing").first()).toHaveValue(
    "automatic",
  );
  await expect(w.getByLabel("Run mode")).toHaveValue("automatic");
  await w.getByLabel("Run mode").selectOption("fixed");
  await w.getByLabel("Trials per setting").fill("2");
  await expect(
    w.getByRole("button", { name: "Run Monte Carlo" }),
  ).toBeEnabled();
  await click(page, "Run Monte Carlo");
  const report = w.getByRole("region", { name: "Experiment overview" });
  await expect(report).toContainText("4 wk including 1 warm-up", {
    timeout: 100000,
  });
  await expect(report).toContainText("Waiting for Lab stations");
  await expect(report).toContainText("164 → 5");
  await expect(report).toContainText("16,855 → 16,689.5");
  await expect(report).toContainText("No applicable shift rate supplied");
  await expect(report.getByText("Unavailable", { exact: true })).toHaveCount(3);
  await expect(w).toContainText("More samples needed");
  await click(page, "Edit settings");
  await expect(check).toHaveValue("A01");
  await expect(
    w.getByLabel("Include Lab staff on production samples"),
  ).toBeChecked();
});
