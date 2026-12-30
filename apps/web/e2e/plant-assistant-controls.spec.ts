import { test, expect, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";
import { plantFixture } from "./plant-projects";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function send(page: Page, message: string) {
  if (await button(page, "Open assistant").isVisible())
    await button(page, "Open assistant").click();
  if (await button(page, "Conversation").isVisible())
    await button(page, "Conversation").click();
  await page.getByLabel("Message assistant").fill(message);
  await button(page, "Send message").click();
}

test("named editor actions are reviewed, scoped, and unavailable after navigation", async ({
  page,
  isMobile,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await click("Copy example plant");
  await click("Create copy");
  await send(page, "Click Zoom in");
  await expect(button(page, "Accept")).toBeEnabled();
  const scale = page.getByTitle("Fit plant", { exact: true });
  const before = await scale.innerText();
  await click("Accept");
  await expect(scale).not.toHaveText(before);
  await openModel(page, "People");
  await send(page, "Bitte öffne die Schichteinstellungen.");
  await expect(button(page, "Accept")).toBeEnabled();
  await expect(button(page, "Add person")).toBeVisible();
  await click("Accept");
  await expect(button(page, "Add shift model")).toBeVisible();
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await click("M1");
  await page.getByRole("tab", { name: "Equipment details" }).click();
  const crew = page.getByLabel("Crew size", { exact: true });
  await send(page, "Set Crew size to 3");
  await expect(crew).toHaveValue("2");
  await click("Accept");
  await expect(crew).toHaveValue("3");
  const scheduled = page.getByLabel("Schedule maintenance for Agitator");
  await send(page, "Check Schedule maintenance for Agitator");
  await expect(button(page, "Accept")).toBeEnabled();
  await expect(scheduled).not.toBeChecked();
  await click("Accept");
  await expect(scheduled).toBeChecked();
  await send(page, "Click Add component");
  await expect(button(page, "Accept")).toBeEnabled();
  await page.getByRole("tab", { name: "Recipes & BOM" }).click();
  await expect(button(page, "Accept")).toBeDisabled();
  await click("Decline");
  await send(page, "Click Save");
  await expect(
    page.getByText(/Choose one visible, enabled button/),
  ).toBeVisible();
  await expect(button(page, "Accept")).toHaveCount(0);
});

test("form assistant changes one draft field, keeps other values local and leaves saving to the operator", async ({
  page,
}) => {
  const { suffix } = await plantFixture(page);
  const click = (name: string) => button(page, name).click();
  const payloads: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const data = route.request().postDataJSON();
    payloads.push(JSON.stringify(data));
    expect(data.targets).toHaveLength(1);
    expect(data.targets[0]).toMatchObject({
      label: "Selected field",
      current: "Hidden",
    });
    await route.fulfill({
      json: {
        reply: "Check the form.",
        changes: [
          {
            id: data.targets[0].id,
            fields: [{ key: "value", value: "355" }],
            reason: "Adjust the container quantity.",
            assumption: false,
          },
        ],
        questions: [],
      },
    });
  });
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /^Explore example/ }).click();
  await page
    .getByLabel("Plant name", { exact: true })
    .fill("Form edit" + suffix);
  await click("Create copy");
  await page.waitForURL(/\?project=/);
  await openModel(page, "Materials");
  await click("Base resin · Edit");
  const modal = page.getByRole("dialog", { name: "Edit material" });
  const qty = modal.getByLabel("Quantity per container");
  await qty.fill("298");
  await click("Form assistant");
  const helper = modal.getByRole("group", { name: "Form assistant" });
  await expect(helper).toBeVisible();
  await expect(helper.locator("option:checked")).toHaveText(
    "Number · Quantity per container",
  );
  await expect(helper.locator("select")).not.toContainText("Save");
  await helper.getByLabel("Ask AI about this field").check();
  await helper
    .getByLabel("Ask about selected field")
    .fill("Please set this to 355");
  await click("Ask assistant");
  await expect(helper).toContainText("298 → 355");
  await expect(qty).toHaveValue("298");
  await helper.getByRole("button", { name: "Accept" }).click();
  await expect(qty).toHaveValue("355");
  expect(payloads).toHaveLength(1);
  expect(payloads[0]).not.toMatch(/298|Base resin|Quantity per container/);
  await expect(modal).toBeVisible();
  await click("Form assistant");
  const controls = helper.getByLabel("Form control");
  const pack = controls
    .locator("option")
    .filter({ hasText: "Button · Add pack" });
  await controls.selectOption((await pack.getAttribute("value"))!);
  await helper.getByRole("button", { name: "Review" }).click();
  await expect(modal.getByLabel("Allowed packs")).toHaveCount(0);
  await helper.getByRole("button", { name: "Accept" }).click();
  const allowed = modal.getByLabel("Allowed packs");
  await expect(allowed).toHaveValue("1");
  await qty.fill("405");
  await allowed.focus();
  await click("Form assistant");
  await helper.getByLabel("Proposed field value").selectOption({ index: 1 });
  await helper.getByRole("button", { name: "Review" }).click();
  await expect(allowed).toHaveValue("1");
  await helper.getByRole("button", { name: "Accept" }).click();
  await expect(allowed).toHaveValue("0");
  expect(payloads).toHaveLength(1);
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  await click("Base resin · Edit");
  await expect(qty).toHaveValue("355");
});
