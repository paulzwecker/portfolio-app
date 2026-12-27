import type { Page } from "@playwright/test";

export async function openModel(page: Page, name: string) {
  const model = page
    .getByRole("navigation", { name: "Plant areas" })
    .getByRole("button", { name: "Model", exact: true });
  if ((await model.getAttribute("aria-pressed")) !== "true")
    await model.click();
  const tools = page.getByRole("navigation", { name: "Model tools" });
  if (!(await tools.isVisible())) await page.locator(".sb-model-title").click();
  await tools.getByRole("button", { name, exact: true }).click();
  if (name === "Processes") {
    const overview = page.getByRole("button", {
      name: "Product flow",
      exact: true,
    });
    await overview
      .or(page.getByRole("combobox", { name: "Product", exact: true }))
      .or(page.getByText("Your first product", { exact: true }))
      .first()
      .waitFor();
    if (await overview.isVisible()) await overview.click();
  }
}
