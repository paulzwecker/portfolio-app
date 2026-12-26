import { test, expect } from "@playwright/test";

test("compare all break strategies on the same demand without changing the selected scenario", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/lean-lab/factory-twin/plant#planning");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Load example schedule").click();
  await button("Compare").click();
  const panel = page.getByRole("region", { name: "Break schedules" });
  const table = panel.getByRole("table", { name: "Break schedule results" });
  await expect(panel).toContainText("30 + 15 min per shift · 3 weeks");
  await expect(table).toHaveCount(0);
  const summary = page.getByRole("group", { name: "Change versus baseline" });
  const original = await summary.innerText();
  await button("Compare break schedules").click();
  await expect(table).toBeVisible({ timeout: 60_000 });
  await expect(table.getByRole("columnheader")).toHaveText([
    "Metric",
    /^Fixed/,
    /^Staggered/,
    /^Random/,
    /^Adaptive/,
  ]);
  const values = (label: string) =>
    table.getByRole("row").filter({ hasText: label }).locator("td");
  const required = await values("Breaks required").allTextContents();
  expect(required).toHaveLength(4);
  expect(required[0]).toMatch(/^[1-9]/);
  expect(new Set(required).size).toBe(1);
  await expect(values("Breaks taken")).toHaveText(required);
  await expect(values("Staff wait")).toHaveCount(4);
  await expect(values("CO/C")).toHaveCount(4);
  await expect(values("OTIF")).toHaveCount(4);
  await expect(table).not.toContainText(/NaN|Infinity/);
  expect(
    await panel.evaluate(
      (n) =>
        n.scrollWidth <= n.clientWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(await summary.innerText()).toBe(original);
  await button("Week 1").click();
  await expect(panel).toContainText("per shift · Week 1");
  await expect(table).toHaveCount(0);
  await expect(button("Compare break schedules")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});
