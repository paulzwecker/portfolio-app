import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";
import { plantFixture } from "./plant-projects";

test("track available vehicles and lab devices, filter the fleet and reopen the saved inventory", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const status = (name: string) => field("Status · " + name);
  const type = page.getByRole("combobox", { name: "Vehicle type" });
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await field("Plant name").fill("Resource inventory" + suffix);
  await click("Create plant");
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await openModel(page, "People");
  await click("Transport vehicles");
  await click("Add vehicle");
  await field("Vehicle name").fill("Cold shuttle");
  await expect(type.getByRole("option")).toHaveText([
    "Walk-behind stacker",
    "Forklift",
    "Transport van",
    "Tugger train",
    "AGV",
  ]);
  await type.selectOption("tugger");
  await field("Pallet slots").fill("3");
  await field("Payload (kg)").fill("1600");
  await field("Speed (km/h)").fill("7,5");
  await field("Refrigerated").check();
  await click("Save");
  await expect(status("Cold shuttle")).toHaveValue("available");
  await status("Cold shuttle").selectOption("maintenance");
  await expect(
    page.getByText("0 of 1 available", { exact: true }),
  ).toBeVisible();

  await click("Add vehicle");
  await field("Vehicle name").fill(" cold SHUTTLE ");
  await click("Save");
  await expect(
    page.getByText("This vehicle name is already in use."),
  ).toBeVisible();
  await field("Vehicle name").fill("Stacker");
  await type.selectOption("walkieStacker");
  await click("Save");
  await expect(
    page.getByText("1 of 2 available", { exact: true }),
  ).toBeVisible();
  const search = field("Search vehicles");
  await search.fill("tugger");
  await expect(button("Cold shuttle · Edit")).toBeVisible();
  await expect(button("Stacker · Edit")).toHaveCount(0);
  await search.clear();
  if (isMobile) await click("Full table");
  await expect(button("Sort by Speed")).toHaveCount(0);
  await click("Choose columns");
  await page.getByRole("checkbox", { name: "Speed", exact: true }).check();
  await page
    .getByRole("checkbox", { name: "Refrigerated", exact: true })
    .check();
  await click("Done");
  const shuttle = page
    .getByRole("row")
    .filter({ has: button("Cold shuttle · Edit") });
  await expect(shuttle).toContainText("7.5 km/h");
  await expect(shuttle).toContainText("Yes");
  await click("Filter Status");
  await page.getByRole("checkbox", { name: "Available", exact: true }).check();
  await click("Done");
  await expect(button("Cold shuttle · Edit")).toHaveCount(0);
  await expect(button("Stacker · Edit")).toBeVisible();
  await click("Remove Status filter");
  await click("Stacker · Edit");
  await field("Vehicle name").fill("Stacker 2");
  await click("Save");
  await expect(button("Stacker 2 · Edit")).toBeVisible();
  await click("Lab equipment");
  await click("Add device");
  await field("Device name").fill("Viscometer");
  await click("Save");
  await status("Viscometer").selectOption("unavailable");
  await expect(
    page.getByText("0 of 1 available", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  const { site } = (await read(id)).document;
  expect(site.vehicles).toHaveLength(2);
  expect(site.vehicles?.find((r) => r.name === "Stacker 2")).toMatchObject({
    type: "walkieStacker",
    status: "available",
  });
  expect(site.vehicles?.find((r) => r.name === "Cold shuttle")).toMatchObject({
    type: "tugger",
    status: "maintenance",
    slots: 3,
    payloadKg: 1600,
    speedKmh: 7.5,
    refrigerated: true,
  });
  expect(site.labDevices).toMatchObject([
    { name: "Viscometer", status: "unavailable" },
  ]);
  await page.goto("/lean-lab/factory-twin/plants?project=" + id);
  await openModel(page, "People");
  await click("Lab equipment");
  await click("Viscometer · Edit");
  await field("Device name").fill("Viscometer 1");
  await click("Save");
  await click("Viscometer 1 · Edit");
  await click("Remove");
  await click("Confirm removal");
  await expect(button("Viscometer 1 · Edit")).toHaveCount(0);
  await click("Transport vehicles");
  await expect(status("Cold shuttle")).toHaveValue("maintenance");
  await click("Stacker 2 · Edit");
  await click("Remove");
  await click("Confirm removal");
  await expect(
    page.getByText("0 of 1 available", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  const reopened = (await read(id)).document.site;
  expect(reopened.labDevices).toHaveLength(0);
  expect(reopened.vehicles).toHaveLength(1);
});

test("lab devices can use a mapped lab and return to it after Undo", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "People");
  await click("Lab equipment");
  await click("Add device");
  await page.getByLabel("Device name").fill("Inspection gauge");
  const location = page.getByRole("combobox", {
    name: "Lab on map",
    exact: true,
  });
  await location.selectOption({ label: "Test lab" });
  await click("Save");
  const row = page
    .getByRole("row")
    .filter({ has: button("Inspection gauge · Edit") });
  await expect(row).toContainText("Test lab");
  await click("Inspection gauge · Edit");
  await expect(location).toHaveValue("lab");
  await location.selectOption("");
  await click("Save");
  await expect(row).toContainText("Unassigned");
  await click("Undo");
  await expect(row).toContainText("Test lab");
});
