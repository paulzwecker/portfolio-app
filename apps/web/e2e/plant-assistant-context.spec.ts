import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("the assistant follows map selection, equipment tabs and saved gaps without changing the draft", async ({
  page,
}) => {
  test.setTimeout(75_000);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/")) requests.push(r.url());
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const starters = page.getByRole("region", {
    name: "Suggested conversations",
  });
  const first = starters.getByRole("button").first();
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill("Live context");
  await button("Create plant").click();
  await expect(first).toContainText("Add first machine");
  await first.click();
  await button("Send message").click();
  await expect(button("Accept")).toBeEnabled();
  await button("Help with setup gaps").click();
  const gaps = page.getByRole("region", { name: "Setup gaps" });
  await expect(gaps).toContainText("Add your first production machine");
  await expect(gaps).not.toContainText("No recipe yet");
  await button("Conversation").click();
  await button("Accept").click();
  await openModel(page, "Plant map");
  await expect(first).toContainText("Add another machine");
  const input = page.getByLabel("Message assistant");
  await input.fill("Unsent note");
  await starters.getByRole("button", { name: /Missing recipe.*M1/ }).click();
  await gaps.getByRole("button", { name: /M1.*No recipe yet/ }).click();
  await expect(page.getByRole("tab", { name: "Recipes & BOM" })).toBeFocused();
  await expect(first).toContainText("Set up a recipe");
  await expect(first).toContainText("M1");
  await expect(input).toHaveValue("Unsent note");
  await page.getByRole("tab", { name: "Changeover matrix" }).click();
  await expect(first).toContainText("Set up changeovers");
  await expect(first).toContainText("M1");
  await button("Recipe library").click();
  await button("Film Line").click();
  await expect(first).toContainText("Build a base recipe");
  await expect(first).toContainText("Film Line");
  // A plant-wide gap remains useful, but the contextual chip follows the type.
  await expect(
    starters.getByRole("button", { name: /Missing recipe.*M1/ }),
  ).toBeVisible();
  await openModel(page, "People");
  await expect(first).toContainText("Check shift coverage");
  for (const [area, guide] of [
    ["Lab", "Staff the lab"],
    ["Lab equipment", "Set up lab equipment"],
    ["Transport vehicles", "Check vehicle availability"],
    ["Shift settings", "Check shift settings"],
    ["Warehouse", "Staff the warehouse"],
  ]) {
    await button(area).click();
    await expect(first).toContainText(guide);
  }
  await button("Help with setup gaps").click();
  await gaps.getByLabel("Filter setup gaps").fill("night");
  await expect(gaps.getByRole("button")).toHaveCount(1);
  await gaps.getByRole("button", { name: /Night shift/ }).click();
  await expect(
    page
      .getByRole("group", { name: "Select shift" })
      .getByRole("button", { name: /^Night\b/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await openModel(page, "Materials");
  await expect(first).toContainText("Set up a material");
  await expect(input).toHaveValue("Unsent note");
  expect(requests).toEqual([]);
});

test("available equipment updates setup gaps, shift coverage and the local assistant together", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button("Copy example plant").click();
  await button("Create copy").click();
  await openModel(page, "People");
  await button("Transport vehicles").click();
  await page.getByLabel("Status · Forklift 01").selectOption("available");
  await button("Help with setup gaps").click();
  const gaps = page.getByRole("region", { name: "Setup gaps" });
  await gaps
    .getByRole("button", { name: /Warehouse · Night shift.*Forklift 01/ })
    .click();
  await expect(button("Warehouse")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /^Night\b/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByText("Coverage gaps · Forklift 01 (−1)"),
  ).toBeVisible();
  await button("Lab equipment").click();
  await page.getByLabel("Status · Test bench A").selectOption("maintenance");
  await page
    .getByLabel("Message assistant")
    .fill("Prüfe die Verfügbarkeit meiner Laborgeräte.");
  await button("Send message").click();
  await expect(
    page.getByRole("log", { name: "Assistant conversation" }),
  ).toContainText("1 of 2 devices available");
  await expect(button("Lab equipment")).toHaveAttribute("aria-pressed", "true");
});
