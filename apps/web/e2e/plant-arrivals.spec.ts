import { test, expect, type Page } from "@playwright/test";
import type { components } from "@portfolio/contracts";
import { openModel } from "./plant-navigation";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function example(page: Page, privateView = false) {
  await page.goto(
    privateView
      ? "/lean-or-leave/site-builder#processes"
      : "/lean-lab/factory-twin/plant",
  );
  await openModel(page, "Processes");
  await button(page, "New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Warehouse arrivals");
  await button(page, "Create product").click();
  await page
    .getByRole("button", { name: /^Add Truck arrivals · Example/ })
    .click();
  await expect(button(page, "Open group · Gate to dock")).toHaveCount(3);
}
test("gate visits compete for docks and the replay respects the document decision", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const visits = page.getByRole("region", { name: "Temporary visits" });
  await expect(visits).toBeVisible();
  const slider = page.getByLabel("Replay minute");
  await slider.press("Home");
  await expect(visits).toContainText("1 active");
  for (let n = 0; n < 10; n++) await slider.press("ArrowRight");
  await expect(visits).toContainText("3 active");
  await expect(visits).toContainText("Dock A · Liquid occupied");
  await expect(visits).toContainText("Dock B · Dry goods");
  await view.getByText(/Step times ·/).click();
  await expect(view.getByRole("table", { name: "Step times" })).toContainText(
    "Gate to dock #2",
  );
  await page.getByText("Scenario inputs", { exact: true }).click();
  await page
    .getByLabel(/Truck 2 · Check appointment and documents · First result/)
    .selectOption("denied");
  await expect(visits).toContainText("Entry denied");
  await slider.press("End");
  await expect(visits).toContainText("0 active");
  expect(
    await view.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
});
test("local settings, explicit module ports and a reviewed shared edit", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Open group · Gate to dock").nth(1).click();
  await button(page, "Linked process settings").click();
  const box = page.locator(".sc-box");
  await expect(box).toContainText("3 linked uses");
  await expect(box).toContainText("Vehicle arrived");
  await expect(box).toContainText("Dock assigned");
  await box
    .getByText(/Check appointment and documents · Shared defaults/)
    .click();
  const duration = box.getByLabel("Duration (min)", { exact: true }).first();
  await duration.fill("5");
  await duration.press("Tab");
  await expect(box.getByText("Reset to shared defaults")).toBeVisible();
  await button(page, "Edit shared process").click();
  const editor = page.getByRole("dialog", { name: "Edit shared process" });
  await editor
    .getByText(/Module interface/)
    .first()
    .click();
  await expect(editor.getByLabel("Temporary visit")).toHaveValue("truck");
  const port = editor.getByLabel("Port name", { exact: true }).first();
  await port.fill("Gate check requested");
  await button(page, "Apply to all").click();
  await expect(editor).toHaveCount(0);
  await expect(box).toContainText("Gate check requested");
  await expect(duration).toHaveValue("5");
  await button(page, "Reset to shared defaults").click();
  await expect(box.getByText("Reset to shared defaults")).toHaveCount(0);
});
test("a mapped gate is occupied only during the visit and ports can be wired directly", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Open group · Gate to dock").first().click();
  await button(page, "Linked process settings").click();
  const box = page.locator(".sc-box");
  await box
    .getByText("Connect destination · Dock assigned", { exact: true })
    .click();
  const destination = box.getByRole("combobox", {
    name: "Dock assigned · Destination",
    exact: true,
  });
  await destination.selectOption({
    label: "Truck arrivals › Truck 2 · Handover",
  });
  await expect(box).toContainText("To Truck 1 · Handover, Truck 2 · Handover");
  await box
    .getByText(/Check appointment and documents · Shared defaults/)
    .click();
  const resource = box
    .getByRole("combobox", { name: "Resource", exact: true })
    .first();
  await resource.selectOption({ label: "10 · Shipping" });
  await button(page, "Close selection").click();
  await button(page, "Test this process").click();
  const map = page.getByRole("img", { name: "Plant map with active visits" });
  const slider = page.getByLabel("Replay minute");
  await slider.press("Home");
  await expect(map).toBeVisible();
  await expect(map.locator("g[data-present=true]")).toHaveCount(1);
  await expect(page.locator(".vr-map ol")).toContainText("Truck 1");
  await slider.press("End");
  await expect(map.locator("g[data-present=true]")).toHaveCount(0);
  await expect(page.locator(".vr-map ol")).toContainText("No active visit");
});
test("a demo-only assistant scopes the proposal to the second vehicle", async ({
  page,
}) => {
  test.setTimeout(80000);
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const body: components["schemas"]["TwinChatRequest"] = route
      .request()
      .postDataJSON();
    const target = body.targets.find(
      (t) => t.kind === "process" && t.current.includes("Gate to dock"),
    )!;
    const definition = JSON.parse(target.current).modules.find(
      (m: { name: string }) => m.name === "Gate to dock",
    );
    const param = definition.parameters.find(
      (p: string[]) => p[2] === "minutes",
    )[0];
    const group = Object.keys(definition.uses)[1];
    await route.fulfill({
      json: {
        reply: "Review the gate check.",
        questions: [],
        changes: [
          {
            id: target.id,
            reason: "Change truck two only.",
            assumption: false,
            operations: [
              {
                op: "module",
                ref: group,
                fields: [{ key: param, value: "7" }],
              },
            ],
          },
        ],
      },
    });
  });
  await example(page, true);
  await button(page, "Open assistant").click();
  await page.getByLabel("Include plant context").check();
  await page
    .getByLabel("Message assistant")
    .fill("Set the gate check on truck 2 to seven minutes.");
  await button(page, "Send message").click();
  const field = page.getByLabel(
    "Proposed check appointment and documents · duration (min)",
    { exact: true },
  );
  await expect(field).toHaveValue("7");
  await expect(page.getByText(/Use 2 of 3/).first()).toBeVisible();
  await field.fill("6");
  await button(page, "Test draft").click();
  await expect(
    page.getByRole("dialog", { name: "Draft process test" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Accept").click();
  await button(page, "Undo assistant edit").click();
});
