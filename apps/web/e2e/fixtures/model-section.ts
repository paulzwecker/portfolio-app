import type { Page } from "@playwright/test";

export function openModelSection(
  page: Page,
  name: "Overview" | "Assumptions" | "What-if" | "Reviews" | "History",
) {
  return page
    .getByRole("navigation", { name: "Model workspace sections" })
    .getByRole("button", { name, exact: true })
    .click();
}
