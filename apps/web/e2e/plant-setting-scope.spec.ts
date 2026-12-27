import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("supply follows the selected plan, opens its fleet and keeps dedicated defaults", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const services = page.getByRole("region", { name: "Plant workflow" });
  const shared = field("Shared vehicles and drivers");
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await button("Load example schedule").click();
  await page.getByText("Flow settings", { exact: true }).click();
  await field("Vehicles").fill("3");
  await field("Vehicles").press("Enter");
  await field("Drivers").fill("1");
  await field("Drivers").press("Enter");
  await button("Plan").click();
  await button("Orders").click();
  await openModel(page, "Processes");
  await button("Open plant workflow · Supply").click();
  await expect(services).toContainText("Plan uses a separate model");
  await expect(services).toContainText("Vehicles 3 · Drivers 1");
  await expect(field("Staging vehicles")).toBeDisabled();
  await expect(field("Return to warehouse")).toBeDisabled();
  await expect(field("Delivery to machine")).toBeEnabled();
  await button("Open fleet settings").click();
  await expect(shared).toBeFocused();
  await expect(shared).toBeInViewport();
  await expect(field("Vehicles")).toHaveValue("3");
  await shared.uncheck();
  await openModel(page, "Processes");
  await expect(services).toContainText("Dedicated staging");
  await expect(field("Staging vehicles")).toBeEnabled();
  await expect(field("Return to warehouse")).toHaveValue("15");
  await button("Open fleet settings").click();
  await expect(shared).toBeFocused();
  await shared.check();
  await expect(field("Drivers")).toHaveValue("1");
  await button("Leave experiment").click();
  await button("Discard experiment").click();
  await openModel(page, "Processes");
  await expect(services).not.toContainText("Plan uses a separate model");
  await expect(field("Staging vehicles")).toBeEnabled();
  await services
    .getByRole("combobox", { name: "Plant workflow", exact: true })
    .selectOption({ label: "Rework" });
  await expect(services).toContainText("No stock rolls scheduled");
  await field("Rolls to rework per day").fill("3");
  await field("Rolls to rework per day").press("Enter");
  await expect(services).not.toContainText("No stock rolls scheduled");
});
