import { expect, test } from "@playwright/test";

test("follow a film at the freezer peak to its trip and machine plan, then restore the exact stock selection", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await button("Three-week campaign").click();
  const stock = page.getByRole("region", { name: "Physical freezer stock" });
  await expect(stock).toContainText("11 reserved, physically empty");
  await expect(stock).toContainText("67 of 120 slots free");
  const peak = stock.getByRole("button", { name: /^Peak 120 · W2 Sat 12:16/ });
  await expect(peak).toBeInViewport({ ratio: 1 });
  await peak.click();
  await button("Show lots at peak").click();
  const lot = page.locator(".pp-lot").filter({ hasText: "W1-A01-1" });
  await lot.locator("summary").click();
  const load = page.getByLabel("Selected load");
  await expect(load).toHaveValue("W1-A01-1-O1");
  await expect(lot).toContainText("165 h 8 min early");
  await expect(lot).toContainText("16 h 46 min late");
  await button("Open order A01").click();
  await expect(
    page.getByRole("button", { name: /^A01 ·/, expanded: true }),
  ).toBeVisible();
  await button("← Back to freezer").click();
  await expect(load).toHaveValue("W1-A01-1-O1");
  await expect(peak).toHaveAttribute("aria-pressed", "true");
  await button("Show on map").click();
  const map = page.getByRole("region", { name: "Plant map over time" });
  await expect(map.locator("header b")).toHaveText("W3 Mon 07:30");
  await expect(page.getByLabel("Dispatch lot")).toHaveValue("W1-A01-1");
  await expect(page.locator(".wd-event")).toContainText("W1-A01-1-O1");
  await button("Machine plan").click();
  await expect(page.locator(".pp-trace-label")).toContainText("W3 Mon 07:30");
  const back = page.getByRole("button", { name: /Back to freezer/ });
  await back.click();
  await expect(page.getByLabel("Visible week")).toHaveValue("2");
  await expect(peak).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Lot allocations")).toHaveValue("inside");
  await expect(load).toHaveValue("W1-A01-1-O1");
  await load.selectOption("W1-A01-1-U1");
  await button("Inspect storage at W2 Sat 12:16").click();
  await expect(page.locator(".wd-event")).toContainText("W1-A01-1-U1");
  await expect(button("Map at W2 Sat 12:16")).toBeVisible();
  await back.click();
  await expect(load).toHaveValue("W1-A01-1-U1");
});
