import { expect, test } from "@playwright/test";
import { tapeStudy } from "../src/app/lean-or-leave/site-builder/tape-supply.fixture";
import { serializeStudy } from "../src/app/lean-or-leave/site-builder/week-study";

for (const [side, delay, expected] of [
  ["O1", 0, "Top film · 85 min late"],
  ["U1", 0, "Bottom film · 85 min late"],
  ["U1", 160, "Fibre delivery · 115 min late"],
  [undefined, 0, "Ready 45 min early"],
] as const) {
  test("find the limiting supply for " + expected, async ({ page }) => {
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const study = tapeStudy(side, delay, !side);
    const calls: string[] = [];
    await page.route("**/api/lean-or-leave/**", async (route) => {
      calls.push(route.request().url());
      await route.abort();
    });
    await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
    await page.getByRole("button", { name: /^Import plant/ }).click();
    await page.getByLabel("Plant file (.json)").setInputFiles({
      name: "T2.json",
      mimeType: "application/json",
      buffer: Buffer.from(serializeStudy(study)),
    });
    await button("Import as new plant").click();
    await button("Plan").click();
    await button("Orders").click();
    await button("Compare simulated week").click();
    const panel = page.getByRole("region", { name: "Tape supply and scrap" });
    await expect(panel).toBeVisible();
    await panel.locator("summary").click();
    await expect(panel).toContainText(expected);
    await expect(panel).toContainText(
      side ? "0 complete sets" : "1 complete set",
    );
    if (!side) {
      const scrap = panel.getByRole("region", { name: "Actual recipe scrap" });
      await expect(scrap).toContainText("40 m");
      await expect(scrap).toContainText("30 m");
      await expect(scrap).toContainText("2 kg");
    }
    await expect(
      panel.getByRole("button", { name: "Explain supply" }),
    ).toBeVisible();
    expect(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    if (side === "O1") {
      if (await button("Open assistant").isVisible())
        await button("Open assistant").click();
      if (await button("Conversation").isVisible())
        await button("Conversation").click();
      await page
        .getByLabel("Message assistant")
        .fill("Warum wartet die Tapeline?");
      await button("Send message").click();
    } else await panel.getByRole("button", { name: "Explain supply" }).click();
    await expect(page.getByText(/A01-1-T1 · T2 ·/).last()).toContainText(
      expected,
    );
    expect(calls).toEqual([]);
  });
}
