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
  await expect(visits).toContainText(
    "Dock A · Liquid and sealed goods occupied",
  );
  await expect(visits).toContainText("Dock B · Dry goods");
  await view.getByText(/Resource reservations · 2 active/).click();
  const log = view.getByRole("list", { name: "Resource reservations" });
  await expect(log).toContainText("Truck 3 · Dock B");
  await expect(log).toContainText("Alternative to Dock A");
  await expect(log).not.toContainText("Truck 2");
  for (let n = 10; n < 24; n++) await slider.press("ArrowRight");
  const second = visits
    .locator(".vr-board > div")
    .filter({ hasText: "Truck 2" });
  await expect(second).toContainText("reserved through Unload shipment");
  await expect(second).toContainText("Since +6 min");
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
  await expect(log.getByRole("listitem")).toHaveCount(2);
  await expect(log).toContainText("Released");
  await expect(visits).toContainText("Unloading complete");
  await page
    .getByLabel(/Truck 1 · Check seal and load · First result/)
    .selectOption("refuse");
  await slider.press("End");
  await expect(log).toContainText("Released on cancellation");
  await expect(visits).toContainText("Unloading cancelled");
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
  await expect(box).toContainText("Unloading complete");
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
    .getByText("Connect destination · Receipt recorded", { exact: true })
    .click();
  const destination = box.getByRole("combobox", {
    name: "Receipt recorded · Destination",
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

test("one alternative lets truck two go first on the other dock without changing the shared release", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Open group · Gate to dock").nth(1).click();
  await button(page, "Linked process settings").click();
  const box = page.locator(".sc-box");
  await box.getByText(/Call forward and dock · Shared defaults/).click();
  const alternative = box.getByRole("combobox", {
    name: "Add alternative",
    exact: true,
  });
  await alternative.selectOption({ label: "Dock B · Dry goods" });
  await expect(
    button(page, "Remove alternative · Dock B · Dry goods"),
  ).toBeVisible();
  await button(page, "Edit shared process").click();
  const editor = page.getByRole("dialog", { name: "Edit shared process" });
  await editor
    .getByRole("button", { name: "Call forward and dock", exact: true })
    .click();
  const release = editor.getByRole("combobox", {
    name: "Release resource after",
  });
  await expect(release.locator("option:checked")).toHaveText(/Unload shipment/);
  await release.selectOption({ value: "" });
  await expect(release.locator("option:checked")).toHaveText("This step");
  await button(page, "Cancel").click();
  await button(page, "Close selection").click();
  await button(page, "Test this process").click();
  const slider = page.getByLabel("Replay minute");
  await slider.press("Home");
  for (let n = 0; n < 10; n++) await slider.press("ArrowRight");
  const view = page.getByRole("region", { name: "Schedule outlook" });
  await view.getByText(/Resource reservations · 2 active/).click();
  const log = view.getByRole("list", { name: "Resource reservations" });
  await expect(log).toContainText("Truck 2 · Dock B");
  await expect(log).not.toContainText("Truck 3");
  await expect(log).toContainText("Unload shipment");
  await slider.press("End");
  await expect(log.getByRole("listitem")).toHaveCount(3);
  await expect(
    view.getByText("Resource reservations · 0 active"),
  ).toBeVisible();
  expect(
    await view.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
});

test("selecting only the preferred dock makes the third truck wait for A", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Open group · Gate to dock").nth(2).click();
  await button(page, "Linked process settings").click();
  const options = page
    .locator(".sc-box details")
    .filter({ hasText: "Call forward and dock" });
  await options
    .getByRole("button", { name: "Preferred resource only", exact: true })
    .click();
  await expect(
    options.getByRole("button", { name: /Remove alternative/ }),
  ).toHaveCount(0);
  await button(page, "Close selection").click();
  await button(page, "Test this process").click();
  await page.getByLabel("Replay minute").press("End");
  const view = page.getByRole("region", { name: "Schedule outlook" });
  await view.getByText("Resource reservations · 0 active").click();
  const log = view.getByRole("list", { name: "Resource reservations" });
  await expect(log.getByRole("listitem")).toHaveCount(3);
  await expect(log).toContainText("Truck 3 · Dock A");
  await expect(log).not.toContainText("Dock B");
});

test("review a demo-only proposal to remove the third truck's alternative, then undo it", async ({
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
      (p: string[]) => p[2] === "alternatives",
    )[0];
    const group = Object.keys(definition.uses)[2];
    await route.fulfill({
      json: {
        reply: "Review the change.",
        questions: [],
        changes: [
          {
            id: target.id,
            reason: "Wait for the preferred dock on this visit.",
            assumption: false,
            operations: [
              {
                op: "module",
                ref: group,
                fields: [{ key: param, value: "empty" }],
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
    .fill("Use only the preferred dock for truck three.");
  await button(page, "Send message").click();
  await expect(page.getByText(/Use 3 of 3/).first()).toBeVisible();
  await expect(
    page.getByText(/Held through Unload shipment/).first(),
  ).toBeVisible();
  await button(page, "Test draft").click();
  await expect(
    page.getByRole("dialog", { name: "Draft process test" }),
  ).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Draft process test" });
  for (const scope of ["Original", "Draft"]) {
    const comparison = dialog.getByRole("region", { name: scope, exact: true });
    await comparison.getByText("Resource reservations · 0 active").click();
    const log = comparison.getByRole("list", { name: "Resource reservations" });
    await expect(log.getByRole("listitem")).toHaveCount(3);
    await expect(log).toContainText(
      scope === "Draft" ? "Truck 3 · Dock A" : "Truck 3 · Dock B",
    );
    if (scope === "Draft") await expect(log).not.toContainText("Dock B");
  }
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
  await page.keyboard.press("Escape");
  await button(page, "Accept").click();
  await button(page, "Undo assistant edit").click();
});

test("each completed unit is visible only after its check, and refusing the load removes all four", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const slider = page.getByLabel("Replay minute");
  await slider.press("Home");
  await view.getByText("Cargo checks · 0 checked · 0 exceptions").click();
  const checks = view.getByRole("region", { name: "Cargo checks" });
  await expect(checks).toContainText("No units checked yet.");
  await expect(checks).not.toContainText("DRUM-02");
  for (let i = 0; i < 31; i++) await slider.press("ArrowRight");
  await expect(
    view.getByRole("progressbar", { name: /Units checked/ }),
  ).toHaveCount(1);
  await expect(
    view.getByRole("region", { name: "Temporary visits" }),
  ).toContainText(/of 4 checked · Handling/);
  await slider.press("End");
  const units = checks.getByRole("list", { name: "Checked units" });
  await expect(units.getByRole("listitem")).toHaveCount(9);
  await expect(
    units.getByRole("listitem").filter({ hasText: "DRUM-01" }),
  ).toContainText("Damaged");
  await expect(
    units.getByRole("listitem").filter({ hasText: "DRUM-02" }),
  ).toContainText("Quantity variance");
  const totals = checks.getByRole("list", { name: "Lot totals" });
  await expect(totals).toContainText("390 / 400 kg");
  await expect(totals).toContainText("-10 kg");
  expect(
    await checks.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
  await page.getByText("Scenario inputs", { exact: true }).click();
  await page
    .getByLabel(/Truck 1 · Check seal and load · First result/)
    .selectOption("refuse");
  await slider.press("End");
  await expect(units.getByRole("listitem")).toHaveCount(5);
  await expect(totals).not.toContainText("A-201");
  await expect(view).toContainText("Cargo checks · 5 checked · 0 exceptions");
});

test("edit one drum by hand, retain its damaged neighbour and reject duplicate unit IDs", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Open group · Gate to dock").first().click();
  await button(page, "Linked process settings").click();
  const box = page.locator(".sc-box");
  await box.getByText("Cargo manifest · 4 units").click();
  await button(page, "Edit unit · DRUM-02").click();
  const id = box.getByLabel("Unit ID", { exact: true });
  await id.fill("DRUM-01");
  await button(page, "Save unit").click();
  await expect(id).toBeVisible();
  await id.fill("DRUM-02");
  await box.getByLabel("Actual quantity (kg)", { exact: true }).fill("200");
  await button(page, "Save unit").click();
  await expect(id).toHaveCount(0);
  await button(page, "Close selection").click();
  await button(page, "Test this process").click();
  await page.getByLabel("Replay minute").press("End");
  const view = page.getByRole("region", { name: "Schedule outlook" });
  await view
    .getByText("Cargo checks · 9 checked · 1 exception", { exact: true })
    .click();
  await expect(view.getByRole("list", { name: "Lot totals" })).toContainText(
    "400 / 400 kg",
  );
  await expect(view.getByRole("list", { name: "Checked units" })).toContainText(
    "Damaged",
  );
});

test("test and undo a demo cargo correction and longer lab check for the first visit only", async ({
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
    const graph = JSON.parse(target.current);
    const def = graph.modules.find(
      (m: { name: string }) => m.name === "Gate to dock",
    );
    const i = def.parameters.findIndex((p: string[]) => p[2] === "cargo");
    const group = Object.keys(def.uses)[0];
    const block = def.uses[group][i];
    const units = graph.blocks.find((b: string[]) => b[0] === block)[4].cargo;
    const value = JSON.stringify(
      units.map((u: { id: string; expected: number }) =>
        u.id === "DRUM-02" ? { ...u, actual: u.expected } : u,
      ),
    );
    await route.fulfill({
      json: {
        reply: "Review the change.",
        questions: [],
        changes: [
          {
            id: target.id,
            reason: "Correct the short drum only.",
            assumption: false,
            operations: [
              {
                op: "module",
                ref: group,
                fields: [{ key: def.parameters[i][0], value }],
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
    .fill("Truck one, change DRUM-02 to 200 kg.");
  await button(page, "Send message").click();
  const delta = page.getByRole("group", { name: "Cargo changes" });
  await expect(delta).toContainText("DRUM-02");
  await expect(delta).toContainText("190 / 200 kg");
  await expect(delta).toContainText("200 / 200 kg");
  await expect(delta).not.toContainText("DRUM-01");
  const check = page.getByLabel(
    "Proposed inspect incoming material · duration (min)",
    { exact: true },
  );
  await expect(check).toHaveValue("90");
  await check.fill("120");
  await button(page, "Test draft").click();
  const dialog = page.getByRole("dialog", { name: "Draft process test" });
  // Truck 3 can win the inbound forklift. Compare 105 minutes after
  // truck 1's actual handoff, between the 90 and 120 minute checks.
  const baseline = dialog.getByRole("region", {
    name: "Original",
    exact: true,
  });
  await baseline.getByText(/Cycle history ·/).click();
  const firstTrip = baseline
    .getByRole("list", { name: "Cycle history" })
    .getByRole("listitem")
    .filter({ hasText: "IBC-01" });
  const start = Number(
    (await firstTrip.innerText()).match(/\+(\d+) min –/)![1],
  );
  await dialog
    .getByLabel("Compare stock at minute")
    .evaluate((input: HTMLInputElement, minute) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, String(minute));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, start + 105);
  for (const scope of ["Original", "Draft"]) {
    const comparison = dialog.getByRole("region", { name: scope, exact: true });
    await comparison.getByText(/Cargo checks · 9 checked/).click();
    await expect(
      comparison.getByRole("list", { name: "Lot totals" }),
    ).toContainText(scope === "Draft" ? "400 / 400 kg" : "390 / 400 kg");
    await comparison.getByText(/Storage & quality · 5 occupied/).click();
    const first = comparison
      .getByRole("list", { name: "Stock by unit" })
      .getByRole("listitem")
      .filter({ hasText: "IBC-01" });
    await expect(first).toContainText("Stored · Receiving store");
    await expect(first).toContainText(
      scope === "Draft" ? "Testing" : "Released",
    );
    await expect(first).toContainText(
      scope === "Draft" ? "Available 0 kg" : "Available 1000 kg",
    );
  }
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
  await page.keyboard.press("Escape");
  await button(page, "Accept").click();
  await button(page, "Undo assistant edit").click();
});

test("a full receiving store has zero available stock until QA finishes and blocked pallets stay in place", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const slider = page.getByLabel("Replay minute");
  await slider.press("Home");
  await view.getByText(/Storage & quality · 0 occupied/).click();
  const stock = view.getByRole("region", { name: "Storage & quality" });
  await expect(stock).toContainText("No cargo received yet.");
  // Replay the final putaway. Docking variation changes the visit order.
  await slider.press("End");
  await view.getByText(/Cycle history ·/).click();
  const trips = view
    .getByRole("list", { name: "Cycle history" })
    .getByRole("listitem");
  await expect(trips).toHaveCount(5);
  const full = Number(
    (await trips.last().innerText()).match(/– \+(\d+) min/)![1],
  );
  await slider.evaluate((input: HTMLInputElement, minute) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, String(minute));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, full);
  const units = stock.getByRole("list", { name: "Stock by unit" });
  const totals = stock.getByRole("list", { name: "Stock by material" });
  await expect(units.getByRole("listitem")).toHaveCount(9);
  await expect(stock).toContainText("5 of 5 slots occupied");
  await expect(totals).toContainText("Stored 3000 kg");
  await expect(totals).toContainText("Stored 390 kg");
  await expect(totals.getByText("Available 0 kg", { exact: true })).toHaveCount(
    3,
  );
  const first = units.getByRole("listitem").filter({ hasText: "IBC-01" });
  await expect(first).toContainText("Testing");
  await expect(first).toContainText("Stored · Receiving store");
  await slider.press("End");
  await expect(stock).toContainText("5 of 5 slots occupied");
  await expect(first).toContainText("Released");
  await expect(totals).toContainText("Available 3000 kg");
  await expect(totals).toContainText("Available 100 kg");
  const drums = units.getByRole("listitem").filter({ hasText: "Blocked" });
  await expect(drums).toHaveCount(2);
  await expect(drums.last()).toContainText("Actual 190 kg");
  await expect(drums.last()).toContainText("Available 0 kg");
  expect(
    await stock.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
});
