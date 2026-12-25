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
}
