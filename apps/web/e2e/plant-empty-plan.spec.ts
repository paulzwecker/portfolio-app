import { expect, test, type Page } from "@playwright/test";
import { emptySite } from "../src/app/lean-or-leave/site-builder/example";
import type { Site } from "../src/app/lean-or-leave/site-builder/model";
import { weekExample } from "../src/app/lean-or-leave/site-builder/week-routes";

async function openDraft(page: Page, site: Site) {
  await page.addInitScript(
    (json) => localStorage.setItem("lean-or-leave.builder.v1", json),
    JSON.stringify(site),
  );
  await page.goto("/lean-or-leave/site-builder#planning");
}

test("a blank draft points to process setup before the first order", async ({
  page,
}) => {
  await openDraft(page, emptySite());
  await expect(
    page.getByRole("heading", { name: "No complete production route" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open processes", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add order", exact: true }),
  ).toHaveCount(0);
});

test("approved routes permit manual orders without generating any example demand", async ({
  page,
}) => {
  await openDraft(page, { ...weekExample(), name: "Imported plant" });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const orders = page.locator(".wplan > ol > li");
  await button("Orders").click();
  await expect(button("Add order")).toBeEnabled();
  await expect(orders).toHaveCount(0);
  await button("Add order").click();
  await expect(orders).toHaveCount(1);
  await expect(page.locator(".wc-pool summary")).toContainText("0 unscheduled");
  await button("Undo order change").click();
  await expect(button("Add order")).toBeEnabled();
  await expect(orders).toHaveCount(0);
  await button("Add order").click();
  await button("Remove order").click();
  await expect(orders).toHaveCount(0);
  await button("Add example orders for week 1").click();
  await expect(orders).toHaveCount(10);
  await expect(page.locator(".wc-pool summary")).toHaveText(
    "Long-term commitments · 0 unscheduled",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
