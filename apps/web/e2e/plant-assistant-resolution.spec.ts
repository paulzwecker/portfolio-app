import { expect, test } from "@playwright/test";

test("local questions resolve exact destinations across editors and leave changes for approval", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/assistant/")) calls.push(r.url());
  });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button("Copy example plant").click();
  await button("Create copy").click();
  async function send(text: string) {
    if (await button("Open assistant").isVisible())
      await button("Open assistant").click();
    if (await button("Conversation").isVisible())
      await button("Conversation").click();
    await page.getByLabel("Message assistant").fill(text);
    await button("Send message").click();
  }
  const log = page.getByRole("log", { name: "Assistant conversation" });
  await send("Set the mixer capacity to 350 kg");
  await expect(log).toContainText("Which mixer");
  await expect(button("Accept")).toHaveCount(0);
  await send("M2");
  await expect(button("Accept")).toBeEnabled();
  const limit = page.getByLabel("Maximum batch size", { exact: true });
  await expect(limit).toHaveValue("300");
  await button("Accept").click();
  await expect(limit).toHaveValue("350");
  await send("Go to person W003");
  const person = page.getByRole("dialog", { name: "Edit person · Warehouse" });
  await expect(person).toBeVisible();
  await expect(
    person.locator('input[placeholder="e.g. Person 24"]'),
  ).toHaveValue("W003");
  await person.getByRole("button", { name: "Close", exact: true }).click();
  await send("Öffne Fahrzeug Forklift 01");
  const vehicle = page.getByRole("dialog", { name: "Edit vehicle" });
  await expect(vehicle.getByLabel("Vehicle name")).toHaveValue("Forklift 01");
  await vehicle.getByRole("button", { name: "Close", exact: true }).click();
  await send("Go to material Base resin");
  const material = page.getByRole("dialog", { name: "Edit material" });
  await expect(material.getByLabel("Material name")).toHaveValue("Base resin");
  await page.keyboard.press("Escape");
  await send("Öffne Raum Thaw");
  await expect(log).toContainText("Opened Location · Thaw");
  await send("Add a gate to the selected room.");
  await expect(page.getByLabel("Proposed gate name")).toBeVisible();
  await button("Decline").click();
  await send("Lösche den Mischer");
  await expect(log).toContainText("Which exact object");
  await expect(button("Accept removal")).toHaveCount(0);
  expect(calls).toEqual([]);
});
