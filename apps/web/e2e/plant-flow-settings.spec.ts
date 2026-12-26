import { expect, test } from "@playwright/test";

test("set a week 3 deadline, reserve a machine stop and keep flow settings on a copy", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const control = (name: string) => page.getByLabel(name, { exact: true });
  const flow = page.getByText("Flow settings", { exact: true });
  const edit = async (label: string, value: string) => {
    await control(label).fill(value);
    await control(label).press("Enter");
  };
  await button("Try M2 → F2").click();
  await flow.click();
  await control("Follow machine availability").check();
  await expect(page.getByText(/^Resin only\./)).toBeVisible();
  await control("Freeze waiting rolls").check();
  await expect(page.getByText(/^Resin only\./)).toHaveCount(0);
  await expect(control("Inbound delay")).toHaveValue("0");
  await edit("Inbound delay", "12");
  await control("Shared vehicles and drivers").check();
  await control("Combine compatible rolls").check();
  await control("Earliest outtime first").check();
  await edit("Priority window", "16");
  await control("Keep loads cold during shutdown").check();
  await edit("Drivers", "1");
  await edit("Vehicles", "3");
  await expect(control("Drivers")).toHaveValue("1");
  await expect(control("Defect cut duration")).toHaveCount(0);
  await edit("Stops per master roll", "3");
  await expect(control("Defect cut duration")).toHaveValue("5");
  await edit("Defect cut duration", "11");
  await expect(page.getByText(/Cuts add 33 min/)).toBeVisible();
  await expect(control("Maximum early pickup")).toHaveCount(0);
  await edit("Pickup interval", "24");
  await expect(control("Maximum early pickup")).toHaveValue("24");
  await control("Rebook missed pickups").check();
  await expect(control("Dispatch buffer")).toHaveValue("120");
  await edit("Dispatch buffer", "75");
  await edit("Maximum early pickup", "0");
  await control("Monday pickup time").selectOption("8");
  await control("Technical stop").selectOption("S2");
  await control("Stop start · Week").selectOption("2");
  await control("Stop start · Day").selectOption("2");
  await edit("Stop duration", "90");
  await expect(control("Stop start · Time")).toHaveValue(
    String((7 + 2) * 1440),
  );
  await expect(control("Stop duration")).toHaveValue("90");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await button("Orders").click();
  await button("Order A01 · Edit").click();
  await control("Due date · Week").selectOption("3");
  await expect(control("Due date · Day")).toHaveValue("4");
  await expect(
    page.getByRole("button", { name: /^Schedule A01/ }),
  ).toContainText("W3 Fri 06:00");
  await expect(control("Earliest start · Week")).toHaveCount(0);
  await expect(page.locator(".wplan-chart .wplan-deadline")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await button("Schedule").click();
  if (!(await control("Technical stop").isVisible())) await flow.click();
  await expect(control("Drivers")).toHaveValue("1");
  await expect(control("Inbound delay")).toHaveValue("12");
  await expect(control("Combine compatible rolls")).toBeChecked();
  await expect(control("Priority window")).toHaveValue("16");
  await expect(control("Keep loads cold during shutdown")).toBeChecked();
  await expect(control("Dispatch buffer")).toHaveValue("75");
  await expect(control("Pickup interval")).toHaveValue("24");
  await expect(control("Monday pickup time")).toHaveValue("8");
  await expect(control("Maximum early pickup")).toHaveValue("0");
  await expect(control("Defect cut duration")).toHaveValue("11");
  await expect(control("Technical stop")).toHaveValue("S2");
  await control("Technical stop").selectOption("");
  await expect(control("Stop duration")).toHaveCount(0);
  await button("Leave experiment").click();
  await page
    .getByRole("button", { name: "Discard experiment", exact: true })
    .click();
  await expect(page.getByText(/25 orders in week 1/)).toBeVisible();
});
