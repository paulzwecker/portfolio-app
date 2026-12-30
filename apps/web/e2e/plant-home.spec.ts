import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("My plants sorts saved works and filters the example without creating a copy", async ({
  page,
  isMobile,
}) => {
  const saved = [
    {
      name: "Alpha",
      revision: 12,
      kind: "work",
      updated_at: "2026-12-20T08:00:00Z",
    },
    {
      name: "Beta",
      revision: 2,
      kind: "variant",
      updated_at: "2026-12-20T12:00:00Z",
    },
  ].map((p) => ({
    ...p,
    id: randomUUID(),
    work_id: randomUUID(),
    parent_id: null,
    shared: false,
  }));
  const requests: string[] = [];
  await page.route("**/api/lean-or-leave/projects**", (route) => {
    requests.push(route.request().method());
    return route.fulfill({ json: saved });
  });
  await page.goto("/lean-lab/factory-twin/plants");
  const table = page.getByRole("table", { name: "Plants" });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const first = table.locator("tbody tr").first();
  await expect(first).toContainText("Beta");
  await expect(
    table.getByRole("link", { name: "Alpha Plant" }),
  ).toHaveAttribute(
    "href",
    "/lean-lab/factory-twin/plants?project=" + saved[0].id,
  );
  await button("Sort by Name").click();
  await expect(first).toContainText("Alpha");
  if (isMobile) await button("Full table").click();
  await button("Sort by Revision").click();
  await expect(first).toContainText("R12");
  await button("Filter Type").click();
  const dialog = page.getByRole("dialog", { name: "Filter Type" });
  await dialog.getByLabel("Example").check();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await button("Copy example plant").click();
  await expect(
    page.getByRole("dialog", { name: "Copy example plant" }),
  ).toBeVisible();
  await button("Cancel").click();
  await button("Remove Type filter").click();
  const search = page.getByLabel("Search plants");
  await search.fill("unknown");
  await expect(page.getByText("No plants match your filters.")).toBeVisible();
  await search.fill("Beta");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(first).toContainText("Beta");
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every((method) => method === "GET")).toBe(true);
});

test("preview offers only the example without fetching private plants", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/lean-or-leave/")) requests.push(req.url());
  });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  const table = page.getByRole("table", { name: "Plants" });
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await table.getByRole("button", { name: "Copy example plant" }).click();
  await page.getByRole("button", { name: "Create copy" }).click();
  await expect(
    page.getByRole("button", { name: "Export plant" }),
  ).toBeVisible();
  expect(requests).toEqual([]);
});
