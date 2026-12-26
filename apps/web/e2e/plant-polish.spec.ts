import { expect, test, type Page } from "@playwright/test";

const plant = "/lean-lab/factory-twin/plant";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("inspect the late order and replay the week without a second dashboard", async ({
  page,
}) => {
  await page.goto(plant + "#week");
  const results = page.getByRole("region", { name: "Weekly results" });
  await expect(results).toContainText("84% on time and in full");
  await expect(
    page.getByRole("button", { name: /^Inspect order / }),
  ).toHaveCount(4);
  const late = button(page, "Inspect order A22 · 18 h 48 min late · Lot A22-1");
  await late.click();
  await expect(page.getByLabel("Select lot", { exact: true })).toHaveValue(
    "A22-1",
  );
  await button(page, "← Back to results").press("Enter");
  await expect(late).toBeFocused();
  await expect(late).toBeInViewport();
  await expect(button(page, "Freezer")).toContainText("Peak 7 / 120");
  await button(page, "Replay").click();
  await button(page, "Live plant").click();
  await expect(results).toBeHidden();
  await expect(button(page, "Play week")).toBeInViewport();
  await page.setViewportSize(
    page.viewportSize()!.width > 720
      ? { width: 1024, height: 760 }
      : { width: 320, height: 690 },
  );
  await expect(button(page, "Play week")).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("Time in week")).toBeInViewport({ ratio: 1 });
  await button(page, "Play week").click();
  await expect(button(page, "Pause")).toBeVisible();
});

test("inspect a campaign order in dispatch and return to week two", async ({
  page,
}) => {
  await page.goto(plant + "#week");
  await button(page, "Load example schedule").click();
  await expect(page.getByLabel("Visible week")).toHaveValue("2");
  await button(page, "Results").click();
  await expect(button(page, "Freezer")).toContainText("Peak 120 / 120");
  const first = button(page, "Inspect order W1-A24 · 24 h late · Lot W1-A24-1");
  await first.click();
  const dispatch = page.getByLabel("Dispatch lot");
  await expect(dispatch).toHaveValue("W1-A24-1");
  await dispatch.selectOption({
    index:
      (await dispatch.locator("option").first().getAttribute("value")) ===
      "W1-A24-1"
        ? 1
        : 0,
  });
  await expect(dispatch).not.toHaveValue("W1-A24-1");
  await button(page, "← Back to results · Week 2").click();
  await expect(first).toBeFocused();
  await expect(
    page
      .getByRole("button", { name: "Freezer", exact: true })
      .getByText(/Freezer · Week 2/),
  ).toBeVisible();
  await button(page, "Freezer").click();
  await expect(
    page.getByRole("region", { name: "Physical freezer stock" }),
  ).toBeVisible();
  await expect(page.getByLabel("Visible week")).toHaveValue("2");
});

test("the model menu follows keyboard focus and releases the workspace on a deep link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(plant);
  const model = button(page, "Model");
  await model.click();
  await expect(button(page, "Plant map")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(model).toBeFocused();
  await expect(model).toHaveAttribute("aria-expanded", "false");
  await model.click();
  await page.goto(plant + "#week");
  await button(page, "Replay").click();
  await expect(button(page, "Play week")).toBeInViewport();
});

test("an order blocked before its first event opens its own lot and preserves the expanded list", async ({
  page,
}) => {
  await page.goto(plant + "#week");
  await button(page, "Load example schedule").click();
  await page.getByText("Storage settings", { exact: true }).click();
  await page.getByLabel("Opening slots").fill("120");
  await button(page, "Apply storage").click();
  await button(page, "Results").click();
  await page.getByRole("button", { name: /^Show \d+ more$/ }).click();
  const order = button(page, "Inspect order W1-A02 · Held · Lot W1-A02-1");
  await order.click();
  await expect(page.getByLabel("Dispatch lot")).toHaveValue("W1-A02-1");
  await expect(page.getByLabel("Visible week")).toHaveValue("3");
  await button(page, "← Back to results · Week 2").click();
  await expect(order).toBeFocused();
  await expect(order).toBeInViewport();
  await order.click();
  await page.getByLabel("Visible week").selectOption("1");
  await button(page, "Results").click();
  await expect(
    page
      .getByRole("button", { name: "Freezer", exact: true })
      .getByText(/Freezer · Week 1/),
  ).toBeVisible();
});
