import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("People filters the matrix and cycles each skill through a single shift assignment", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "People");
  const people = page.getByRole("region", { name: "Shifts and people" });
  const button = (name: string) =>
    people.getByRole("button", { name, exact: true });
  const search = people.getByRole("searchbox", { name: "Filter people" });
  await search.fill("P001");
  await people.getByLabel("Show machine first").selectOption({ label: "F1" });
  await expect(people.getByRole("columnheader").nth(1)).toContainText("F1");
  const cell = people.getByRole("button", { name: /^P001 · F1 · / });
  await expect(cell).toHaveAttribute("aria-pressed", "false");
  await cell.click();
  await expect(cell).toHaveAccessibleName("P001 · F1 · Qualified");
  await cell.click();
  await expect(cell).toHaveAccessibleName("P001 · F1 · Assigned");
  await expect(cell).toHaveAccessibleDescription(
    "Remove assignment and qualification",
  );
  await expect(people.getByText("Assigned · F1")).toBeVisible();
  await button("Unassign, keep skill · P001 · F1").click();
  await expect(cell).toHaveAccessibleName("P001 · F1 · Qualified");
  await expect(people.getByText("Assigned · F1")).toHaveCount(0);
  await cell.click();
  await expect(cell).toHaveAccessibleName("P001 · F1 · Assigned");

  await search.clear();
  await button("Sort by F1").click();
  await expect(
    people.getByRole("columnheader").filter({ hasText: "F1" }),
  ).toHaveAttribute("aria-sort", "ascending");
  await button("Filter F1").click();
  const filter = people.getByRole("dialog", { name: "Filter F1" });
  await filter.getByRole("checkbox", { name: "Assigned", exact: true }).check();
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(people.getByText(/^1 of \d+ matches/)).toBeVisible();
  await button("Remove F1 filter").click();
  await cell.click();
  await search.fill("P001");
  await expect(cell).toHaveAttribute("aria-pressed", "false");
  await button("Filter Skills").click();
  const count = people.getByRole("dialog", { name: "Filter Skills" });
  await count.getByRole("spinbutton", { name: "Minimum" }).fill("8");
  await count.getByRole("button", { name: "Done" }).click();
  await expect(people.getByText("No people match your filters.")).toBeVisible();
  await button("Reset all filters").click();
  await expect(cell).toHaveAttribute("aria-pressed", "false");
});
