import { openModel } from "./plant-navigation";
import { plantFixture } from "./plant-projects";
import { expect, test } from "@playwright/test";
import { weekExample } from "../src/app/lean-or-leave/site-builder/week-routes";

test("new plans follow tracked resources, editing one value overrides only its own source", async ({
  page,
}) => {
  const site = weekExample();
  site.vehicles = [
    { id: "V1", name: "Lift", type: "forklift", slots: 2, status: "available" },
    { id: "V2", name: "Truck", type: "truck", slots: 6, status: "available" },
    {
      id: "V3",
      name: "Cart",
      type: "palletTruck",
      slots: 1,
      status: "maintenance",
    },
  ];
  site.labDevices = [
    { id: "D1", name: "Device 1", labId: "lab", status: "available" },
    { id: "D2", name: "Device 2", labId: "lab", status: "available" },
    { id: "D3", name: "Portable", status: "available" },
  ];
  await page.addInitScript(
    (json) => localStorage.setItem("lean-or-leave.builder.v1", json),
    JSON.stringify(site),
  );
  await page.goto("/lean-or-leave/site-builder#planning");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await button("Orders").click();
  await button("Add order").click();
  await button("Schedule").click();
  await page.getByText("Flow settings", { exact: true }).click();
  await expect(
    page.getByText("2 of 3 vehicles available", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/smallest available capacity/)).toBeVisible();
  await expect(field("Vehicles")).toHaveValue("2");
  await expect(field("Test stations per lab")).toHaveValue("2");
  await field("Vehicles").fill("1");
  await field("Vehicles").press("Enter");
  await expect(field("Vehicles")).toHaveValue("1");
  await field("Test stations per lab").fill("1");
  await field("Test stations per lab").press("Enter");
  await field("Shared vehicles and drivers").check();
  await button("Use available fleet").click();
  await expect(field("Vehicles")).toHaveValue("2");
  await expect(field("Slots per vehicle")).toHaveValue("2");
  await expect(field("Drivers")).toHaveValue("1");
  await expect(field("Test stations per lab")).toHaveValue("1");
  await expect(page.getByText("1 unassigned · excluded")).toBeVisible();
  await button("Use 2 stations per lab").click();
  await expect(field("Test stations per lab")).toHaveValue("2");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("linked capacities reach Plan and Simulate, survive reopen, and block an empty fleet", async ({
  page,
}) => {
  test.setTimeout(110000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const summary = page.locator(".ft-resources:visible summary");
  const area = (name: string) =>
    page
      .getByRole("navigation", { name: "Plant areas" })
      .getByRole("button", { name, exact: true })
      .click();
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /^Explore example/ }).click();
  await page
    .getByLabel("Plant name", { exact: true })
    .fill("Capacity link" + suffix);
  await button("Create copy").click();
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await area("Plan");
  await expect(summary).toContainText("2 × 4 slots · People");
  await expect(summary).toContainText("2 per lab · People");
  await openModel(page, "People");
  await button("Transport vehicles").click();
  await page.getByLabel("Status · Forklift 01").selectOption("available");
  await button("Lab equipment").click();
  await page.getByLabel("Status · Test bench B").selectOption("maintenance");
  await area("Plan");
  await expect(summary).toContainText("3 × 1 slot · People");
  await expect(summary).toContainText("1 per lab · People");
  await button("Open assistant").click();
  await expect(page.locator(".fta-title")).toHaveAttribute(
    "title",
    /Fleet People · 3 × 1 slot.*Lab People · 1 per lab/,
  );
  await button("Collapse assistant").click();
  await area("Simulate");
  await expect(summary).toContainText("3 × 1 slot · People");
  await summary.click();
  await expect(page.locator(".ft-resources:visible")).toContainText(
    "Early 2/3",
  );
  await button("Use fixed stations · 1 per lab").click();
  await openModel(page, "People");
  await button("Lab equipment").click();
  await page.getByLabel("Status · Test bench B").selectOption("available");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  const saved = (await read(id)).document.study?.options;
  expect(saved).toMatchObject({
    plantFleet: true,
    vehicles: 3,
    vehicleSlots: 1,
    labSlots: 1,
  });
  expect(saved?.plantStations).toBeUndefined();
  await page.goto("/lean-lab/factory-twin/plants?project=" + id);
  await area("Plan");
  await expect(summary).toContainText("1 per lab · Plan");
  await summary.click();
  await button("Follow lab equipment").click();
  await expect(summary).toContainText("2 per lab · People");
  await openModel(page, "People");
  await button("Transport vehicles").click();
  for (const name of ["Forklift 01", "Cold shuttle", "Tugger 01"])
    await page.getByLabel("Status · " + name).selectOption("maintenance");
  await area("Simulate");
  await expect(summary).toContainText("Run blocked");
  if (!(await button("Open People").isVisible())) await summary.click();
  await expect(page.locator(".ft-resources:visible")).toContainText(
    "No vehicles available",
  );
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector(".ft-resources")!.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Open People").click();
  await button("Undo").click();
  await area("Plan");
  await expect(summary).toContainText("1 × 4 slots · People");
  await expect(summary).not.toContainText("Run blocked");
});
