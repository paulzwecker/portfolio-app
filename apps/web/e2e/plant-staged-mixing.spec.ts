import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";

async function stagedMixing(page: Page, preview: boolean) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto(
    "/lean-lab/factory-twin/plant" + (preview ? "?view=plant-preview" : ""),
  );
  if (preview) {
    await button("Copy example plant").click();
    await button("Create copy").click();
  }
  await openModel(page, "Processes");
  await button("New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Two additions");
  await button("Create product").click();
  await page
    .getByRole("button", { name: /^Add Staged mixing · Example/ })
    .click();
  return button;
}
test("trace the top-up and switch between automatic and staffed mixing", async ({
  page,
}) => {
  test.setTimeout(80000);
  const button = await stagedMixing(page, false);
  await button("Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const slider = page.getByLabel("Replay minute");
  await slider.press("End");
  await view.locator(".mixer-trial > summary").click();
  const panel = view.getByRole("region", { name: "Mixer trial result" });
  await expect(panel).toContainText("M1 finish+642 min");
  await expect(panel).toContainText("M2 · 592–612");
  await expect(panel).toContainText("Charged485 kg");
  await view.getByLabel("Second charge short by 2 kg").check();
  await expect(panel).toContainText("M1 finish+651 min");
  await expect(panel).toContainText("Charged485 kg");
  for (const step of [
    "Charge · Demo · Filler B · 78 kg",
    "Check · Demo · Filler B · 2 kg short",
    "Top up · Demo · Filler B · 2 kg",
    "Recheck · Demo · Filler B · Passed",
  ])
    await expect(panel).toContainText(step);
  await view.getByLabel("Attend the entire blend").check();
  await expect(panel).not.toContainText("M2 · 592–612");
  expect(
    await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await slider.press("Home");
  await expect(panel).toHaveCount(0);
});
test("compare a staged recipe with a late second delivery in the offline assistant", async ({
  page,
}) => {
  test.setTimeout(80000);
  const calls: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/**", async (route) => {
    calls.push(route.request().url());
    await route.abort();
  });
  const button = await stagedMixing(page, true);
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page
    .getByRole("button", { name: /^Delay the second inspection/ })
    .click();
  await button("Send message").click();
  await button("Test draft").click();
  const dialog = page.getByRole("dialog", { name: "Draft process test" });
  for (const [name, finish, wait] of [
    ["Original", 642, 0],
    ["Draft", 698, 56],
  ] as const) {
    const compare = dialog.getByRole("region", { name, exact: true });
    await compare.locator(".mixer-trial > summary").click();
    const trial = compare.getByRole("region", { name: "Mixer trial result" });
    await expect(trial).toContainText("M1 start+582 min");
    await expect(trial).toContainText("M1 finish+" + finish + " min");
    await expect(trial).toContainText("Material wait" + wait + " min");
  }
  expect(calls).toEqual([]);
});

test("a local inspection edit delays only the second addition without the assistant", async ({
  page,
}) => {
  test.setTimeout(80000);
  const button = await stagedMixing(page, false);
  await button("Open group · Inbound supply").nth(1).click();
  await button("Linked process settings").click();
  const inspection = page
    .locator(".sc-box summary")
    .filter({ hasText: /^Inspect incoming material ·/ });
  if ((await inspection.locator("..").getAttribute("open")) === null)
    await inspection.click();
  const duration = inspection
    .locator("..")
    .getByLabel("Duration (min)", { exact: true });
  await expect(duration).toHaveAttribute("placeholder", "Default · 45");
  await duration.fill("600");
  await duration.press("Tab");
  await button("Close selection").click();
  await button("Test this process").click();
  await page.getByLabel("Replay minute").press("End");
  const view = page.getByRole("region", { name: "Schedule outlook" });
  await view.locator(".mixer-trial > summary").click();
  const result = view.getByRole("region", { name: "Mixer trial result" });
  await expect(result).toContainText("M1 start+582 min");
  await expect(result).toContainText("M1 · 632–688");
  await expect(result).toContainText("Material wait56 min");
  await expect(result).toContainText("M1 finish+698 min");
  await expect(result).toContainText("Charged485 kg");
});

test("a confirmed mixer trial changes the second charge without editing the saved recipe", async ({
  page,
}) => {
  test.setTimeout(80000);
  const button = await stagedMixing(page, true);
  await button("Test this process").click();
  await page.getByLabel("Replay minute").press("End");
  const outlook = page.getByRole("region", { name: "Schedule outlook" });
  await outlook.locator(".mixer-trial > summary").click();
  const trial = outlook.getByRole("region", { name: "Mixer trial result" });
  const short = outlook.getByLabel("Second charge short by 2 kg");
  await expect(trial).toContainText("M1 finish+642 min");
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page
    .getByLabel("Message assistant")
    .fill("Check Second charge short by 2 kg");
  await button("Send message").click();
  await expect(button("Accept")).toBeEnabled();
  await expect(short).not.toBeChecked();
  await button("Accept").click();
  await expect(short).toBeChecked();
  await expect(trial).toContainText("M1 finish+651 min");
  await expect(trial).toContainText("Top up · Demo · Filler B · 2 kg");
  await button("Collapse assistant").click();
  await short.uncheck();
  await expect(trial).toContainText("M1 finish+642 min");
});
