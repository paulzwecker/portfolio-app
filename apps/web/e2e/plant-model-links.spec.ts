import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("the recipe editor returns to the selected product, mixer and diagram zoom", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const focus = page.getByLabel("Product on M2");
  await page.getByLabel("Fit building").selectOption("p2");
  await button("Mixer · M2").click();
  await focus.selectOption("h2-a-c");
  await button("Open process").click();
  const product = page.getByLabel("Product", { exact: true });
  await expect(product).toHaveValue("h2-a-c");
  await button("Back to flowchart").click();
  await button("Open group · Resin production").click();
  await button("Open group · Batching and filling").click();
  await button("Zoom out").click();
  const zoom = button("Reset zoom to 100%");
  const scale = await zoom.innerText();
  await button("Make resin").click();
  await button("Operation, approvals & samples").click();
  await button("Bill of materials").click();
  const machine = page.getByLabel("Equipment recipe");
  await expect(machine).toHaveValue("M2");
  await button("Edit in equipment editor").click();
  await expect(page.getByLabel("Equipment name", { exact: true })).toHaveValue(
    "M2",
  );
  await expect(button("Back to process")).toBeInViewport();
  await button("Back to process").click();
  await expect(product).toHaveValue("h2-a-c");
  await expect(machine).toHaveValue("M2");
  await button("Back to flowchart").click();
  await expect(zoom).toHaveText(scale);
  await expect(button("Make resin")).toBeVisible();
  await openModel(page, "People");
  await expect(page.getByRole("columnheader").nth(1)).toContainText("Skills");
  await expect(page.getByRole("columnheader").nth(2)).toContainText("M2");
  await openModel(page, "Plant map");
  await expect(focus).toHaveValue("h2-a-c");
});

test("each single batch opens the product and route selected on the map", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByLabel("Fit building").selectOption("p2");
  await button("Mixer · M2").click();
  for (const id of ["h2-a-c", "h1-a-g"]) {
    await page.getByLabel("Product on M2").selectOption(id);
    await button("Single batch").click();
    await expect(page.getByLabel("Simulate product")).toHaveValue(id);
    await expect(
      page.getByLabel("Operation and route").locator("option:checked"),
    ).toContainText("M2 →");
    await openModel(page, "Plant map");
  }
});

test("the map opens compact buildings by keyboard and finds equipment directly", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const mixer = button("Mixer · M2");
  if (isMobile) {
    await button("Building · 02 · Mixing").press("Enter");
    await expect(mixer).toBeInViewport();
    await button("Entire plant").click();
  }
  await page.getByLabel("Fit building or locate machine").selectOption("M2");
  await expect(mixer).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Product on M2")).toBeVisible();
  await button("Edit in Equipment").click();
  await expect(page.getByLabel("Equipment name", { exact: true })).toHaveValue(
    "M2",
  );
});
