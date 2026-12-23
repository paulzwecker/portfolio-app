import { test, expect } from "@playwright/test";

test("the session baseline survives a tab switch and the annual worker compares the same orders", async ({
  page,
}) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#campus");
  await button("Simulation").click();
  await button("Week & year").click();
  const week = page.getByRole("region", { name: "Weekly comparison" });
  await expect(week).toContainText("OEE · Slitter");
  await button("Set as baseline").click();
  await button("Equipment editor").click();
  await button("Simulation").click();
  await button("Live plant").click();
  await button("C · Plant 24/7").click();
  await button("Week & year").click();
  await expect(button("Update baseline")).toBeVisible();
  await expect(week).toContainText("OTIF");
  await button("Year · 52 weeks").click();
  const year = page.getByRole("region", { name: "Annual results" });
  await expect(year).toContainText("OTIF", { timeout: 80_000 });
  await expect(year).toContainText("OEE · Slitter");
  await expect(year).not.toContainText(/NaN|Infinity/);
  const slider = year.getByRole("slider", { name: "Releases per week" });
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", /^Week 52/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Week").click();
  await expect(week).toBeVisible();
  expect(errors).toEqual([]);
});
