import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("trial read overrides stay local to the group and reset to the actual model", async ({
  page,
}) => {
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await page.getByLabel("Product", { exact: true }).selectOption("h1-a-c");
  await page.getByLabel("Search components").fill("Check material coverage");
  await page
    .getByRole("button", { name: /^Add Check material coverage ·/ })
    .first()
    .click();
  await click("Open group · Check material coverage");
  await click("Test group");
  const trial = page.getByRole("dialog", { name: "Test group" });
  const result = trial.getByText(/kg ≥ .*kg · (Yes|No)/);
  const baseline = await result.innerText();
  await trial.getByText("Scenario inputs", { exact: true }).click();
  const fill = async (label: string, value: string) => {
    const input = trial.getByLabel("Trial · " + label, { exact: true });
    await input.fill(value);
    await input.press("Tab");
  };
  await fill("Read inventory", "100");
  await fill("Read material demand", "110");
  await expect(result).toContainText("100 kg ≥ 110 kg · No");
  await fill("Read inventory", "125");
  await expect(result).toContainText("125 kg ≥ 110 kg · Yes");
  await click("Reset scenario inputs");
  await expect(result).toHaveText(baseline);
  await fill("Read inventory", "202");
  await click("Close group test");
  await click("Test group");
  await expect(result).toHaveText(baseline);
});
