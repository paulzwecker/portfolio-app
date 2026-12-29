import { expect, test } from "@playwright/test";
import { weekExample } from "../src/app/lean-or-leave/site-builder/week-routes";

test("apply only available vehicles and assigned lab equipment to a plan on request", async ({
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
  await expect(field("Vehicles")).toHaveValue("1");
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
