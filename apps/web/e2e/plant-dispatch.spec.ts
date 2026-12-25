import { test, expect, type Page } from "@playwright/test";

const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll(".ww,.wd,.wd-stream,.wmap,.pp")].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
    ),
  ).toBe(true);
}

test("review a loaded trip in week three, keep its time and lot on the map and machine plan", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await click(page, "Three-week campaign");
  await page.getByLabel("Visible week").selectOption("3");
  await click(page, "Dispatch");
  const stream = page.getByRole("region", { name: "Lot value stream" });
  await expect(stream).toBeVisible();
  const lot = page.getByLabel("Dispatch lot");
  await lot.selectOption("W1-A01-1");
  await stream.getByRole("button", { name: "Loaded", exact: true }).click();
  const recorded = await stream
    .getByLabel("Stream event")
    .locator("option:checked")
    .innerText();
  await expect(stream.locator(".wd-event")).toContainText("Driver");
  const mapButton = stream.getByRole("button", { name: /^Map at / });
  const time = (await mapButton.innerText()).replace(/^Map at /, "").trim();
  await mapButton.click();
  const map = page.getByRole("region", { name: "Plant map over time" });
  await expect(map.locator("header b")).toHaveText(time);
  await expect(map.locator(".wmap-event")).toContainText("W1-A01-1");
  await expect(
    map.getByRole("img", { name: /Loaded trip.*W1-A01-1/ }).first(),
  ).toBeVisible();
  await fits(page);
  await click(page, "Machine plan");
  await expect(page.locator(".pp-trace-label")).toContainText(time);
  await expect(page.locator(".pp-trace-label")).toContainText("W1-A01-1");
  await expect(page.getByLabel("Visible week")).toHaveValue("3");
  await click(page, "Dispatch");
  await expect(lot).toHaveValue("W1-A01-1");
  await expect(
    stream.getByLabel("Stream event").locator("option:checked"),
  ).toHaveText(recorded);
  await expect(
    stream.getByRole("button", { name: "Loaded", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await fits(page);
});

test("follow a weekly delay from order impact to its station and schedule", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#week");
  await click(page, "Week review");
  await page.locator(".wr-lot").first().click();
  const lot = await page.getByLabel("Select lot", { exact: true }).inputValue();
  const stream = page.getByRole("region", { name: "Lot value stream" });
  await expect(stream).toContainText(lot);
  await stream.getByRole("button", { name: "Wait", exact: true }).click();
  const mapButton = stream.getByRole("button", { name: /^Map at / });
  const time = (await mapButton.innerText()).replace(/^Map at /, "").trim();
  await mapButton.click();
  await expect(page.locator(".wmap-event")).toContainText(lot);
  await expect(page.locator(".wmap header b")).toHaveText(time);
  await click(page, "Lot tracking");
  await click(page, "Machine plan");
  await expect(page.locator(".pp-trace-label")).toContainText(lot);
  await expect(page.locator(".pp-trace-label")).toContainText(time);
  await fits(page);
});

test("inspect one driver's assignments on one truck", async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await click(page, "Three-week campaign");
  await click(page, "Replay");
  await click(page, "Shift log");
  await page.getByLabel("Work area", { exact: true }).selectOption("warehouse");
  await page.getByLabel("Shift operator").selectOption("Driver 1");
  await page.getByLabel("Shift vehicle").selectOption("Vehicle 1");
  const rows = page.locator(".wr-log article");
  await expect(rows.first()).toContainText("Vehicle 1");
  await expect(rows.first()).toContainText("Driver 1");
  await expect(rows.filter({ hasNotText: "Driver 1" })).toHaveCount(0);
  await expect(rows.filter({ hasNotText: "Vehicle 1" })).toHaveCount(0);
  await fits(page);
});

test("restore the manually selected dispatch lot and event after reviewing results", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await click(page, "Dispatch");
  const lot = page.getByLabel("Dispatch lot");
  await lot.selectOption("A22-1");
  const event = page.getByLabel("Stream event", { exact: true });
  await event.selectOption({ index: 3 });
  const selected = await event.locator("option:checked").innerText();
  await click(page, "Results");
  await click(page, "Replay");
  await expect(lot).toHaveValue("A22-1");
  await expect(event.locator("option:checked")).toHaveText(selected);
  await click(page, "Next stream event");
  const next = await event.locator("option:checked").innerText();
  expect(next).not.toEqual(selected);
  await click(page, "Results");
  await click(page, "Replay");
  await expect(lot).toHaveValue("A22-1");
  await expect(event.locator("option:checked")).toHaveText(next);
});
