import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("activate a component in Equipment, validate its opening meter and restore the rule with Undo", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await button("M1").click();
  await page.getByRole("tab", { name: "Equipment details" }).click();
  await expect(page.getByText(/^Approved materials/)).toHaveCount(0);
  const table = page.getByRole("table", { name: "Components", exact: true });
  await expect(table).toBeVisible();
  await button("Sort by Component").click();
  await expect(table.getByRole("columnheader").first()).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  const search = page.getByRole("searchbox", { name: "Search components" });
  await search.fill("Agitator");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  const enable = page.getByRole("checkbox", {
    name: "Schedule maintenance for Agitator",
  });
  const hours = page.getByLabel("Hours since service", { exact: true });
  const minutes = page.getByLabel("Service duration", { exact: true });
  await expect(enable).not.toBeChecked();
  await expect(hours).toHaveCount(0);
  await expect(minutes).toHaveValue("60");
  const date = page.getByLabel("Last service for Agitator");
  const staff = page.getByLabel("Maintenance staff for Agitator");
  await expect(date).toHaveAttribute("type", "date");
  await date.fill("2026-03-19");
  await staff.fill("3");
  await staff.press("Enter");
  await minutes.fill("45");
  await minutes.press("Enter");
  const stop = page.getByLabel("Stop required for Agitator");
  const clean = page.getByLabel("Clean first for Agitator");
  await expect(stop).toBeChecked();
  await expect(clean).not.toBeChecked();
  await stop.uncheck();
  await clean.check();
  await expect(enable).not.toBeChecked();
  await enable.check();
  await button("Choose columns").click();
  await page
    .getByRole("checkbox", { name: "Opening meter", exact: true })
    .check();
  await button("Done").click();
  await expect(hours).toHaveValue("0");
  await hours.fill("501");
  await expect(hours).toHaveAttribute("aria-invalid", "true");
  await hours.fill("500");
  await hours.press("Enter");
  await expect(page.getByText("Service due at plan start.")).toBeVisible();
  await enable.uncheck();
  await expect(minutes).toHaveValue("45");
  await expect(date).toHaveValue("2026-03-19");
  await expect(staff).toHaveValue("3");
  await expect(page.getByText("Service due at plan start.")).toHaveCount(0);
  await button("Undo").click();
  await expect(enable).toBeChecked();
  await expect(stop).not.toBeChecked();
  await expect(clean).toBeChecked();
  await expect(hours).toHaveValue("500");
  await search.clear();
  await expect(
    page.getByRole("checkbox", { name: "Schedule maintenance for Drive" }),
  ).not.toBeChecked();
  await search.fill("Agitator");
  await expect(minutes).toHaveValue("45");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
