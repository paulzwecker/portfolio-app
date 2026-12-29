import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1680, height: 1050 } });

test("local assistant previews a room gate and keeps shared pickup tied to the reviewed slots", async ({
  page,
}) => {
  test.setTimeout(80000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const suggestions = page.getByRole("region", {
    name: "Suggested conversations",
  });
  async function propose(title: RegExp) {
    await suggestions.getByRole("button", { name: title }).click();
    await button("Send message").click();
    await expect(button("Accept")).toBeEnabled();
  }
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill("Shared handoffs");
  await button("Create plant").click();
  await page
    .getByRole("complementary", { name: "Map objects" })
    .getByRole("button", { name: "Building", exact: true })
    .click();
  await button("Place at centre").click();
  await button("Add room").click();
  await propose(/Add a gate/);
  const gates = page.locator("[data-gate-id]");
  await expect(gates).toHaveCount(0);
  await page.getByLabel("Proposed gate name").fill("Dispatch gate");
  await expect(page.locator(".sb-proposed-gate")).toHaveCount(1);
  await button("Accept").click();
  await expect(gates).toHaveCount(1);
  await expect(gates).toHaveAttribute("aria-label", /Dispatch gate/);
  await button("Add rack").click();
  const first = button("Bay 1, level 1, slot 1");
  const second = button("Bay 2, level 2, slot 2");
  const other = button("Bay 2, level 1, slot 1");
  await button("Clear selection").click();
  await first.click();
  await second.click();
  await button("Examples").click();
  await propose(/Shared pickup/);
  await expect(
    page.getByRole("group", { name: "Review suggestions" }),
  ).toContainText("2 selected slots");
  await expect(first).toHaveAttribute("data-role", "random");
  await button("Clear selection").click();
  await other.click();
  await button("Accept").click();
  await expect(first).toHaveAttribute("data-role", "outbound");
  await expect(second).toHaveAttribute("data-role", "outbound");
  await expect(other).toHaveAttribute("data-role", "random");
  await expect(page.locator(".srk-cells [data-role=outbound]")).toHaveCount(2);
  await button("Clear selection").click();
  await first.click();
  await expect(
    page.getByLabel("Assigned equipment", { exact: true }),
  ).toHaveValue("");
});
