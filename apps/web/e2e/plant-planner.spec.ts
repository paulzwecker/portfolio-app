import { expect, test, type Page } from "@playwright/test";

const plant = "/lean-lab/factory-twin/plant#processes";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const editor = (page: Page) =>
  page.getByRole("dialog", { name: "Production planning" });
const inspect = (page: Page) =>
  page.getByRole("complementary", { name: "Process details" });

async function configure(page: Page) {
  await button(page, "Inspect Production planning").click();
  await button(page, "Configure planning").click();
  await expect(editor(page)).toBeVisible();
}

test("planning is opt-in, plant-wide and reversible, and a draft does not touch the live book", async ({
  page,
}) => {
  test.setTimeout(80000);
  await page.goto(plant);
  await page.getByLabel("Filter by product").selectOption("h1-a-c");
  await configure(page);
  const form = editor(page);
  await expect(form).toContainText("All products");
  await expect(form).toContainText("People · Planning");
  await form.getByLabel("Sign-off time (min)").fill("0");
  await expect(button(page, "Enable planning")).toBeDisabled();
  await form.getByLabel("Sign-off time (min)").fill("45");
  await form.getByLabel("Sequence ready batches by").selectOption("priority");
  await form.getByLabel("Mixer schedule").selectOption("fixed");
  await expect(form.getByLabel("Review time (min)")).toHaveCount(0);
  await form.locator("summary").click();
  await expect(form).toContainText("Original schedule");
  await expect(form).toContainText("Planned sign-off · Mon 06:45");
  expect(
    await form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(inspect(page)).not.toContainText("45 min");
  await configure(page);
  await expect(form.getByLabel("Sign-off time (min)")).toHaveValue("30");
  await form.getByLabel("Sign-off time (min)").fill("45");
  await form.getByLabel("Mixer schedule").selectOption("fixed");
  await button(page, "Enable planning").click();
  await expect(inspect(page)).toContainText("45 min for sign-off");
  await expect(inspect(page)).toContainText("Fixed mixer slots");
  await expect(inspect(page)).toContainText("A01-1");
  await expect(inspect(page)).not.toContainText("Boreal");
  await page.getByLabel("Filter by product").selectOption("");
  await expect(inspect(page)).toContainText("A02-1");
  await button(page, "Undo").click();
  await expect(inspect(page)).not.toContainText("Fixed mixer slots");
  await button(page, "Redo").click();
  await expect(inspect(page)).toContainText("Fixed mixer slots");
  await configure(page);
  await button(page, "Disable planning").click();
  await expect(inspect(page)).not.toContainText("Fixed mixer slots");
  await expect(inspect(page)).not.toContainText("A01-1");
});

test("original mixer slots stay in Plan while the planner log belongs to simulation results", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto(plant);
  await configure(page);
  const draft = editor(page);
  await draft.getByLabel("Sign-off time (min)").fill("25");
  await draft.getByLabel("Review time (min)").fill("7");
  await button(page, "Enable planning").click();
  await expect(inspect(page)).toContainText("7 min per review");
  await button(page, "Simulate & view planning log").click();
  const log = page.getByRole("region", { name: "Planning log" });
  await expect(log).toContainText("Sign-off planned Mon 06:25", {
    timeout: 30000,
  });
  await expect(log).toContainText("Signed Mon 06:25");
  await button(page, "Review planning decisions").click();
  await expect(log).toContainText("Original slots and actual starts");
  await log.getByLabel("Planning log mixer").selectOption("M1");
  await expect(
    log.locator("article").getByText("M1", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    log.locator("article").getByText("M2", { exact: true }),
  ).toHaveCount(0);
  const starts = log.getByRole("group", {
    name: "Original slots and actual starts",
  });
  await expect(starts).toContainText("1–6 of");
  await button(page, "Next Original slots and actual starts").click();
  await expect(starts).toContainText("7–");
  await button(page, "Previous Original slots and actual starts").click();
  await expect(starts).toContainText("1–6 of");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button(page, "Plan").click();
  await expect(
    page.getByRole("region", { name: "Machine schedule" }),
  ).toBeVisible();
  await expect(log).toHaveCount(0);
  await expect(page.getByText(/starts from planning/)).toBeVisible();
  await page.getByLabel("Schedule machine").selectOption("M1");
  const gantt = page.getByRole("region", { name: "Production Gantt" });
  const simulated = gantt.getByRole("button", { name: /^Simulated / });
  await expect(
    gantt.getByRole("button", { name: /^Target M1 / }).first(),
  ).toBeVisible();
  await expect(simulated).toHaveCount(0);
  await button(page, "Compare with simulated results").click();
  await expect(simulated.first()).toBeVisible();
  await button(page, "Hide simulated results").click();
  await expect(simulated).toHaveCount(0);
  await expect(button(page, "Restore direct")).toHaveCount(0);
  await expect(button(page, "Clear manual start")).toHaveCount(0);
  await page.getByLabel("Earliest start").fill("07:15");
  await button(page, "Set start").click();
  await expect(button(page, "Clear manual start")).toBeVisible();
  await button(page, "Clear manual start").click();
  await expect(button(page, "Clear manual start")).toHaveCount(0);
});
