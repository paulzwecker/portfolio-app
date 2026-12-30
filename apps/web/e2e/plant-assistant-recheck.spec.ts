import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const preview = "/lean-lab/factory-twin/plant?view=plant-preview";

async function propose(page: Page, message: string) {
  if (await button(page, "Open assistant").isVisible())
    await button(page, "Open assistant").click();
  if (await button(page, "Conversation").isVisible())
    await button(page, "Conversation").click();
  await page.getByLabel("Message assistant").fill(message);
  await button(page, "Send message").click();
  await expect(button(page, "Accept")).toBeEnabled();
}

async function rejectStale(page: Page) {
  await expect(button(page, "Accept")).toBeDisabled();
  await expect(
    page.getByRole("group", { name: "Review suggestions" }),
  ).toContainText("Conflict");
  await button(page, "Decline").click();
}

test("a manual material edit blocks a stale pack until fresh review and stays editable after acceptance", async ({
  page,
}) => {
  await page.goto(preview);
  await button(page, "Copy example plant").click();
  await button(page, "Create copy").click();
  await openModel(page, "Materials");
  const addPack = () => propose(page, "Add pack 160 kg, ±10% for Base resin");
  const edit = button(page, "Base resin · Edit");
  const dialog = page.getByRole("dialog", { name: "Edit material" });
  const nominal = dialog.getByLabel("Quantity per container");
  const save = dialog.getByRole("button", { name: "Save", exact: true });
  await addPack();
  await edit.click();
  await nominal.fill("205");
  await save.click();
  await rejectStale(page);

  await addPack();
  await button(page, "Accept").click();
  await edit.click();
  await expect(nominal).toHaveValue("205");
  await dialog.getByLabel("Allowed packs").selectOption("1");
  await expect(nominal).toHaveValue("160");
  await nominal.fill("165");
  await save.click();
  await edit.click();
  await expect(nominal).toHaveValue("205");
  await dialog.getByLabel("Allowed packs").selectOption("1");
  await expect(nominal).toHaveValue("165");
});

test("a manual gate blocks a stale placement and survives acceptance and correction of the next gate", async ({
  page,
}) => {
  await page.goto(preview);
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill("Reviewed gates");
  await button(page, "Create plant").click();
  await page
    .getByRole("complementary", { name: "Map objects" })
    .getByRole("button", { name: "Building", exact: true })
    .click();
  await button(page, "Place at centre").click();
  await button(page, "Add room").click();
  const addGate = () => propose(page, "Add a gate to the selected room.");
  const gates = page.locator("[data-gate-id]");
  const group = page.locator(".sbi-group summary").filter({ hasText: "Gates" });
  const name = page.getByLabel("Gate name", { exact: true });
  await addGate();
  await button(page, "Collapse assistant").click();
  await group.click();
  await button(page, "Add gate").click();
  await name.fill("Receiving");
  await name.press("Enter");
  await button(page, "Open assistant").click();
  await rejectStale(page);
  await expect(gates).toHaveCount(1);

  await addGate();
  await page.getByLabel("Proposed gate name").fill("Dispatch gate");
  await button(page, "Accept").click();
  await expect(gates).toHaveCount(2);
  await button(page, "Collapse assistant").click();
  const selected = page.getByLabel("Selected gate", { exact: true });
  if (!(await selected.isVisible())) await group.click();
  await selected.selectOption({ index: 1 });
  await expect(name).toHaveValue("Dispatch gate");
  await name.fill("Outbound");
  await name.press("Enter");
  await expect(
    page.locator('[data-gate-id][aria-label*="Outbound"]'),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-gate-id][aria-label*="Receiving"]'),
  ).toHaveCount(1);
  await expect(gates).toHaveCount(2);
});
