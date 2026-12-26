import { expect, test } from "@playwright/test";

test("follow actual breaks from campaign output to a named operator and back to the station view", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await button("Load example schedule").click();
  await page.getByText("Flow settings", { exact: true }).click();
  await page
    .getByLabel("Break strategy", { exact: true })
    .selectOption("fixed");
  await button("Results").click();
  const summary = page.getByRole("region", { name: "Shift coverage" });
  await expect(summary).toContainText("3,024 / 3,024 breaks taken");
  await button("Review crew").click();
  const log = page.getByRole("region", { name: "Crew activity" });
  await log.getByLabel("Operator").selectOption("P001");
  await expect(log.locator("article")).toHaveCount(2);
  await expect(log).toContainText("09:00 – 09:30");
  await expect(log).toContainText("11:15 – 11:30");
  await log.getByLabel("Activity").selectOption("flexible");
  await expect(log.locator("article")).toHaveCount(1);
  await expect(log).toContainText("Flexible break · P001");
  expect(
    await log.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Show station assignments").click();
  await expect(page.getByLabel("Work area", { exact: true })).toBeVisible();
  await button("Results").click();
  await expect(summary).toBeVisible();
});
