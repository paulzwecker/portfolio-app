import { expect, test, type Page } from "@playwright/test";
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        Array.from(document.querySelectorAll(".ww,.ww-tabs,.wr")).every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
    ),
  ).toBe(true);
}
test("trace the additional output and on-time order to different lots", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await click(page, "New product");
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Test receipt");
  await click(page, "Create product");
  await page.getByLabel("Search components").fill("Sample release and retest");
  await page
    .getByRole("button", { name: /^Add Sample release and retest ·/ })
    .first()
    .click();
  await click(page, "Open group · Sample release and retest");
  await click(page, "Laboratory test");
  for (const [i, n] of ["100", "0", "0"].entries()) {
    const x = page.getByLabel("Chance " + (i + 1) + " (%)", { exact: true });
    await x.fill(n);
    await x.press("Tab");
  }
  await click(page, "Close selection");
  await click(page, "Simulate");
  await click(page, "Orders");
  if (await page.getByRole("button", { name: "Unlock week" }).isVisible())
    await click(page, "Unlock week");
  await click(page, "Order A01 · Edit");
  await click(page, "Use process");
  await page
    .getByRole("combobox", { name: "Process model", exact: true })
    .selectOption({ label: "Test receipt" });
  await page
    .getByRole("combobox", { name: "Release step", exact: true })
    .selectOption({ label: "Release stock" });
  await click(page, "Apply process");
  await click(page, "Simulate");
  await click(page, "Week review");
  const review = page.getByRole("region", { name: "Week review" });
  await expect(review).toContainText("+2,000 m²");
  await expect(review).toContainText("Late → On time");
  await review.getByLabel("Comparison week").selectOption("matched");
  await expect(review).toContainText("64,000 m²");
  await expect(review.getByRole("button", { name: /A17-1/ })).toContainText(
    "+2,000 m²",
  );
  await expect(review.getByRole("button", { name: /A22-1/ })).toBeVisible();
  const order = review.locator(".wr-order").filter({ hasText: "A17-1" });
  await order.getByText("Compare times").click();
  await expect(order.locator(".wr-milestones").first()).toContainText(
    "Film start",
  );
  await expect(order.locator(".wr-milestones").first()).toContainText(
    "W2 Mon 05:35",
  );
  await fits(page);
  await review.getByRole("button", { name: /A17-1/ }).click();
  await expect(
    page.getByRole("combobox", { name: "Select lot", exact: true }),
  ).toHaveValue("A17-1");
  await page.getByLabel("Trace output").selectOption("A17-1-T2.2-S");
  const timeline = page.locator(".wr-timing");
  await expect(timeline).toContainText("A17-1-U2");
  await timeline
    .locator(".wr-step summary")
    .filter({ hasText: "Tape line" })
    .click();
  await expect(
    timeline.getByText("Impregnate", { exact: true }).first(),
  ).toBeVisible();
  await fits(page);
  await timeline
    .locator(".wr-event")
    .filter({ hasText: "Impregnate" })
    .last()
    .getByRole("button", { name: "Shift", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Work area", exact: true }),
  ).toHaveValue("tape");
  await expect(page.getByLabel("Review shift")).toHaveValue("20");
});
test("follow six shift perspectives and jump to a lot or station", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#week");
  await click(page, "Week review");
  await click(page, "Shift log");
  await page.getByLabel("Review shift").selectOption("6");
  for (const role of ["mixer", "film", "tape", "slitter", "warehouse", "lab"]) {
    await page
      .getByRole("combobox", { name: "Work area", exact: true })
      .selectOption(role);
    await expect(page.locator(".wr-log article").first()).toBeVisible();
    await fits(page);
  }
  await page
    .getByRole("combobox", { name: "Work area", exact: true })
    .selectOption("mixer");
  await page.getByLabel("Shift operator").selectOption({ index: 1 });
  await page
    .locator(".wr-log article")
    .first()
    .getByRole("button", { name: /^A\d/ })
    .first()
    .click();
  await expect(page.locator(".wr-timing")).toHaveAttribute("open", "");
  await click(page, "Week review");
  await page
    .locator(".wr-log")
    .getByRole("button", { name: /^Show / })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Live plant", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});
