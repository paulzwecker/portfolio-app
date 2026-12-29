import { plantFixture } from "./plant-projects";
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

test("staff two independent teams, change shifts, check qualifications and persist the roster", async ({
  page,
}) => {
  test.setTimeout(100000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await field("Plant name").fill("Shifts" + suffix);
  await click("Create plant");
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await openModel(page, "People");
  await click("Warehouse");
  await click("Create 6 profiles");
  await click("W001 · Edit profile and shift");
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: "Shift" })
    .selectOption("Nacht");
  await click("Save");
  await click("Transport vehicles");
  await click("Add vehicle");
  await field("Vehicle name").fill("FL1");
  await click("Save");
  await click("Warehouse");
  await click("W001 · FL1 · Not qualified");
  await click("W001 · FL1 · Qualified");
  await expect(button("W001 · FL1 · Assigned")).toBeVisible();
  await click("Transport vehicles");
  await field("Status · FL1").selectOption("maintenance");
  await click("Warehouse");
  await expect(page.getByText("No available vehicles")).toBeVisible();
  await expect(button("W001 · FL1 · Assigned")).toBeVisible();
  await click("Lab equipment");
  await click("Add device");
  await field("Device name").fill("Gauge");
  await click("Save");
  await click("Lab");
  await click("Add person");
  await expect(field("Team code")).toHaveValue("L001");
  await click("L001 · Gauge · Not qualified");
  await click("Save");
  await expect(button("L001 · Gauge · Qualified")).toBeVisible();
  await click("Shift settings");
  await expect(button("Lab · Early shift · 0 from roster")).toBeVisible();
  await expect(button("Lab · Night shift · 1 from roster")).toBeVisible();
  await click("Warehouse · Night shift · 3 from roster");
  await expect(button("W001 · FL1 · Assigned")).toBeVisible();
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  const { site } = (await read(id)).document;
  expect(site.teams?.Warehouse).toHaveLength(6);
  expect(site.teams?.Lab).toHaveLength(1);
  expect(site.people).toHaveLength(0);
  expect(site.teams?.Lab?.[0].skills).toEqual([site.labDevices?.[0].id]);
  await page.goto("/lean-lab/factory-twin/plants?project=" + id);
  await openModel(page, "People");
  await click("Transport vehicles");
  await click("FL1 · Edit");
  await click("Remove");
  await click("Confirm removal");
  await click("Warehouse");
  await page.getByRole("button", { name: /^Night/ }).click();
  await expect(button("W001 · FL1 · Assigned")).toHaveCount(0);
  await click("Undo");
  await expect(button("W001 · FL1 · Assigned")).toBeVisible();
});

test("example copy shows staff and availability, plus a reversible assignment", async ({
  page,
  isMobile,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button("Copy example plant").click();
  await button("Create copy").click();
  await openModel(page, "People");
  await button("Warehouse").click();
  await expect(button("W001 · Tugger 01 · Assigned")).toBeVisible();
  await button("W001 · Forklift 01 · Qualified").click();
  await expect(button("W001 · Forklift 01 · Assigned")).toBeVisible();
  await expect(
    page.getByText("Maintenance · Forklift 01", { exact: true }),
  ).toBeVisible();
  await button("Undo").click();
  await expect(button("W001 · Tugger 01 · Assigned")).toBeVisible();
  if (!isMobile) {
    await button("Collapse people menu").click();
    await button("Expand people menu").click();
  }
  await button("Transport vehicles").click();
  await expect(
    page.getByText("2 of 3 available", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Status · Forklift 01").selectOption("available");
  await button("Warehouse").click();
  await expect(page.getByRole("button", { name: /^Early/ })).toContainText(
    "2 / 3",
  );
  await button("Lab").click();
  await expect(button("L001 · Test bench A · Assigned")).toBeVisible();
  await button("L001 · Test bench A · Assigned").click();
  await expect(button("L001 · Test bench A · Not qualified")).toBeVisible();
  await button("Undo").click();
  await expect(button("L001 · Test bench A · Assigned")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
