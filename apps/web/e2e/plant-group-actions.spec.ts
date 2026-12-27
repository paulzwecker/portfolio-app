import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
});

test("reviews nested removal, cancels and restores all group contents with a single undo", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await click("Open group · Resin production");
  await click("Level properties");
  await click("Delete group");
  const review = page.getByRole("dialog", { name: "Review group removal" });
  await expect(review).toContainText("Preparation");
  await expect(review).toContainText("External connections removed");
  await expect(review).toContainText("Order released");
  await review.getByRole("button", { name: "Cancel" }).click();
  await expect(button(page, "Open group · Preparation")).toBeVisible();
  await click("Delete group");
  await click("Delete group and contents");
  await expect(button(page, "Open group · Resin production")).toHaveCount(0);
  await expect(button(page, "Open group · Cold chain")).toBeVisible();
  await click("Undo");
  await click("Open group · Resin production");
  await click("Open group · Preparation");
  await expect(button(page, "Start preparation")).toBeVisible();
});

test("removing one linked copy keeps the original steps and library", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.getByRole("button", { name: /^Add Receiving · Linked/ }).click();
  await click("Linked copy");
  await click("Remove this use");
  const review = page.getByRole("dialog", { name: "Review group removal" });
  await expect(review).toContainText(
    "Library definitions and all other uses stay intact",
  );
  await click("Remove linked instance");
  await expect(button(page, "Open group · Receiving")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: /^Add Receiving · Linked/ }),
  ).toBeVisible();
  await click("Undo");
  await expect(button(page, "Open group · Receiving")).toHaveCount(2);
});

test("chooses a named trigger for an otherwise isolated material flow", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.getByLabel("Search components").fill("Material flow");
  await page
    .getByRole("button", { name: /^Add Material flow/ })
    .first()
    .click();
  await click("Close selection");
  await click("Level properties");
  await page.getByText("Group interfaces · 0").click();
  await page
    .getByLabel("Source step")
    .selectOption({ label: "Order scheduled" });
  await page
    .getByLabel("Destination step")
    .selectOption({ label: "Material flow › Order planned" });
  await click("Add connection");
  await expect(page.getByText("Group interfaces · 1")).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Group interfaces" }),
  ).toContainText("Order scheduled → Material flow › Order planned");
});
