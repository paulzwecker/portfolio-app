import { openModel } from "./plant-navigation";
import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
});

test("Library follows the current group, including shared drafts", async ({
  page,
}) => {
  const toggle = button(page, "Component library");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(page.getByLabel("Search components")).toHaveCount(0);
  await toggle.click();
  await button(page, "Open group · Resin production").click();
  await button(page, "Open group · Preparation").click();
  await button(page, "Open plant workflow · Preheating").click();
  await expect(page.getByLabel("Oven slots")).toBeVisible();
  await button(page, "Back to process").click();
  await expect(button(page, "Preparation")).toBeVisible();
  const activity = page.getByRole("button", { name: /^Add Activity ·/ });
  await activity.click();
  await expect(page.getByLabel("Block name")).toHaveValue("Activity");
  await button(page, "Close selection").click();
  await expect(button(page, "Activity")).toBeVisible();
  await expect(activity).toBeVisible();
  await page.getByRole("button", { name: /^Add Receiving · Linked/ }).click();
  await button(page, "Close selection").click();
  await activity.click();
  const shared = page.getByRole("dialog", { name: "Edit shared process" });
  await expect(shared.getByLabel("Block name")).toHaveValue("Activity");
  await button(page, "Cancel").click();
  await expect(button(page, "Activity")).toHaveCount(0);
});

test("a Material gate is an editable event that identifies a missing material input", async ({
  page,
}) => {
  await page.getByLabel("Search components").fill("Material gate");
  await page.getByRole("button", { name: /^Add Material gate ·/ }).click();
  const required = page.getByRole("checkbox", {
    name: "Require material and all incoming signals",
  });
  const inputs = page.getByRole("region", { name: "Required inputs" });
  await expect(required).toBeChecked();
  await expect(inputs).toContainText("Connect exactly one material input.");
  await required.uncheck();
  await expect(inputs).toHaveCount(0);
  await required.check();
  await expect(inputs).toContainText("If any input is skipped");
  await button(page, "Close selection").click();
  await expect(button(page, "Material gate")).toContainText(
    "Connect a material input",
  );
});

test("Expand all preserves group frames and Resources locates individual uses", async ({
  page,
  isMobile,
}) => {
  await button(page, "Expand all steps").click();
  await expect(button(page, "Collapse group · Resin production")).toBeVisible();
  if (isMobile) {
    await page
      .getByLabel("Jump to block")
      .selectOption({ label: "Collapse · Resin production › Preparation" });
  } else await button(page, "Collapse group · Preparation").click();
  await expect(button(page, "Expand group · Preparation")).toBeVisible();
  await expect(button(page, "Collapse group · Film production")).toBeVisible();
  await button(page, "Expand all steps").click();
  await button(page, "Collapse groups").click();
  await button(page, "Manage resources").click();
  const search = page.getByLabel("Search resources");
  await search.fill("Freezer");
  await page.locator(".rn-row").first().click();
  await expect(page.locator(".rn-row").first()).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.locator(".ve-tile[data-match=true]").first()).toBeVisible();
  const use = page.locator(".rn-panel .ve-jump").first();
  const title = await use.evaluate(
    (el) => el.querySelector("span")?.lastChild?.textContent,
  );
  await use.click();
  await expect(page.getByLabel("Block name")).toHaveValue(title!);
  await expect(button(page, "Undo")).toBeDisabled();
});

test("drop a component inside an open group", async ({ page, isMobile }) => {
  await button(page, "Expand group · Resin production").click();
  if (isMobile) {
    await button(page, "Open group · Resin production").click();
    await page.getByRole("button", { name: /^Add Activity ·/ }).click();
  } else {
    const frame = page.locator(".ve-frame").first();
    const bounds = await frame.boundingBox();
    if (!bounds) throw Error("Frame missing");
    const target = page.getByRole("region", { name: "Flow diagram" });
    const canvas = await target.boundingBox();
    if (!canvas) throw Error("Canvas missing");
    await page.getByRole("button", { name: /^Add Activity ·/ }).dragTo(target, {
      targetPosition: {
        x: bounds.x - canvas.x + 8,
        y: bounds.y - canvas.y + 8,
      },
    });
  }
  await expect(page.getByLabel("Block name")).toHaveValue("Activity");
  await expect(
    page.getByLabel("Parent group").locator("option:checked"),
  ).toContainText("Resin production");
});
