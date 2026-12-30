import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const plant = "/lean-lab/factory-twin/plant";
test("undo and redo a campaign move without changing a qualification", async ({
  page,
}) => {
  await page.goto(plant);
  const primary = page.getByRole("navigation", { name: "Plant areas" });
  await expect(primary.getByRole("button")).toHaveText([
    "Model",
    "Plan",
    "Simulate",
  ]);
  expect(
    await primary
      .getByRole("button")
      .evaluateAll((nodes) =>
        nodes.every(
          (node) => parseFloat(getComputedStyle(node).fontSize) >= 13,
        ),
      ),
  ).toBeTruthy();
  await openModel(page, "People");
  const field = page.getByRole("searchbox", { name: "Filter people" });
  await field.fill("P001");
  await button(page, "P001 · F1 · Empty").click();
  await button(page, "P001 · F1 · In training").click();
  await button(page, "Plan").click();
  await button(page, "Try M2 → F2").click();
  await expect(button(page, "Undo")).toBeDisabled();
  await page.getByLabel("Schedule machine").selectOption("F2");
  await page.getByLabel("Move scope").selectOption("order");
  const week = page.getByLabel("Target week", { exact: true });
  await week.selectOption("3");
  await button(page, "Set start").click();
  await expect(week).toHaveValue("3");
  await expect(button(page, "Undo")).toHaveAttribute("title", "Undo F2 move");
  await button(page, "Undo").click();
  await expect(week).toHaveValue("1");
  await expect(page.getByLabel("Planning horizon")).toHaveValue("1");
  await expect(button(page, "Undo")).toBeDisabled();
  await page.keyboard.press("Control+Shift+z");
  await expect(week).toHaveValue("3");
  await openModel(page, "People");
  await field.fill("P001");
  await expect(button(page, "P001 · F1 · Qualified")).toBeVisible();
  await button(page, "Plan").click();
  await expect(week).toHaveValue("3");
  await page.keyboard.press("Control+z");
  await expect(week).toHaveValue("1");
});
test("preserve week four, repeated demand and an S2 stop across model, simulation and plan", async ({
  page,
}) => {
  await page.goto(plant + "#planning");
  await button(page, "Load example schedule").click();
  await page.getByLabel("Planning horizon").selectOption("6");
  await page.getByLabel("Follow-up demand").selectOption("repeat");
  await page.getByLabel("Visible week").selectOption("4");
  await page.getByText("Flow settings", { exact: true }).click();
  await page.getByLabel("Technical stop", { exact: true }).selectOption("S2");
  const stop = page.getByLabel("Stop duration", { exact: true });
  await stop.fill("90");
  await stop.press("Enter");
  await openModel(page, "Equipment editor");
  await button(page, "Plan").click();
  await expect(page.getByLabel("Schedule machine")).toBeVisible();
  await expect(page.getByLabel("Planning horizon")).toHaveValue("6");
  await expect(page.getByLabel("Follow-up demand")).toHaveValue("repeat");
  await expect(page.getByLabel("Visible week")).toHaveValue("4");
  await button(page, "Simulate").click();
  await button(page, "Results").click();
  await expect(
    page.getByRole("region", { name: "Campaign results" }),
  ).toContainText("Across 6 weeks");
  await button(page, "Compare").click();
  await expect(button(page, "Plan · 6 weeks")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "C · Plant 24/7").click();
  await button(page, "Plan").click();
  if (!(await stop.isVisible()))
    await page.getByText("Flow settings", { exact: true }).click();
  await expect(stop).toHaveValue("90");
  await expect(page.getByLabel("Technical stop", { exact: true })).toHaveValue(
    "S2",
  );
  await expect(
    page.getByLabel("Stops per master roll", { exact: true }),
  ).toHaveValue("3");
  await expect(page.getByLabel("Pickup interval", { exact: true })).toHaveValue(
    "24",
  );
  await expect(page.getByLabel("Shared vehicles and drivers")).toBeChecked();
  await expect(page.getByLabel("Freeze waiting rolls")).toBeChecked();
  await button(page, "Leave experiment").click();
  await page
    .getByRole("button", { name: "Discard experiment", exact: true })
    .click();
  await expect(page.getByLabel("Planning horizon")).toHaveValue("1");
});
test("switch a one-week replay to the selected campaign and copy its planning horizon", async ({
  page,
}) => {
  await page.goto(plant + "#week");
  await button(page, "Replay").click();
  await button(page, "Plan").click();
  await page.getByLabel("Planning horizon").selectOption("6");
  await page.getByLabel("Follow-up demand").selectOption("repeat");
  await page.getByLabel("Visible week").selectOption("4");
  await button(page, "Try a copy").click();
  await button(page, "Simulate").click();
  await expect(
    page.getByRole("region", { name: "Campaign results" }),
  ).toBeVisible();
  await button(page, "Replay").click();
  await expect(page.getByLabel("Visible week")).toHaveValue("4");
  await expect(page.getByLabel("Follow-up demand")).toHaveValue("repeat");
  await expect(
    page.getByRole("region", { name: "Dispatch review" }),
  ).toContainText("Week 4");
});
test("return to an unfiltered machine schedule and replace a stale order filter on an explicit jump", async ({
  page,
}) => {
  await page.goto(plant + "#planning");
  const machine = page.getByLabel("Schedule machine");
  const order = page.getByLabel("Schedule order");
  await machine.selectOption("F2");
  await button(page, "Value stream").click();
  await page.getByRole("button", { name: /Back to schedule/ }).click();
  await expect(machine).toHaveValue("F2");
  await expect(order).toHaveValue("");
  await order.selectOption("A08");
  await button(page, "Simulate").click();
  await button(page, "Replay").click();
  await button(page, "Lot tracking").click();
  await page.getByLabel("Select lot", { exact: true }).selectOption("A02-1");
  await button(page, "Machine plan").click();
  await expect(order).toHaveValue("A02");
  await expect(page.locator(".pp-trace-label")).toContainText("A02-1");
});

test("apply model changes to a trial explicitly and warn guests before reloading", async ({
  page,
}) => {
  await page.goto(plant + "#planning");
  await button(page, "Load example schedule").click();
  await expect(
    page.getByRole("region", { name: "Physical freezer stock" }),
  ).toBeVisible();
  await openModel(page, "People");
  await page.getByRole("searchbox", { name: "Filter people" }).fill("P001");
  await button(page, "P001 · F1 · Empty").click();
  await button(page, "Simulate").click();
  const refresh = button(page, "Use updated model and reset comparison");
  await expect(refresh).toBeVisible();
  await button(page, "Compare").click();
  await button(page, "C · Plant 24/7").click();
  const comparison = page.getByRole("region", { name: "Compare horizons" });
  await expect(comparison.locator("dt")).toHaveCount(3);
  await refresh.click();
  await expect(refresh).toHaveCount(0);
  await expect(comparison).toContainText(
    "Baseline and variant use the same inputs.",
  );
  await expect(button(page, "Undo")).toHaveAttribute(
    "title",
    "Undo shift change",
  );
  const reloadBlocked = () =>
    page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  await expect.poll(reloadBlocked).toBe(true);
  await button(page, "Leave experiment").click();
  await page
    .getByRole("button", { name: "Discard experiment", exact: true })
    .click();
  await expect.poll(reloadBlocked).toBe(false);
});

test("a weekly lot opens its order and returns to the same selection", async ({
  page,
}) => {
  await page.goto(plant + "#week");
  await button(page, "Replay").click();
  await button(page, "Lot tracking").click();
  const lot = page.getByLabel("Select lot", { exact: true });
  await lot.selectOption("A02-1");
  await button(page, "Open order A02").click();
  await expect(
    page.getByRole("button", { name: /^A02 ·/, expanded: true }),
  ).toBeVisible();
  await button(page, "← Back to lot").click();
  await expect(lot).toHaveValue("A02-1");
});

test("return to the same shift and undo a move after accepting an updated plant", async ({
  page,
}) => {
  await page.goto(plant + "#planning");
  await button(page, "Try M2 → F2").click();
  await page.getByLabel("Move scope").selectOption("order");
  const target = page.getByLabel("Target week", { exact: true });
  await target.selectOption("3");
  await button(page, "Set start").click();
  await openModel(page, "People");
  await page.getByRole("searchbox", { name: "Filter people" }).fill("P001");
  await button(page, "P001 · F1 · Empty").click();
  const night = page.getByRole("button", { name: /^Night/ });
  await night.click();
  await button(page, "Plan").click();
  await button(page, "Use updated model and reset comparison").click();
  await expect(target).toHaveValue("3");
  await button(page, "Leave experiment").click();
  await button(page, "Cancel").click();
  await expect(target).toHaveValue("3");
  await expect(button(page, "Undo")).toHaveAttribute("title", "Undo F2 move");
  await button(page, "Undo").click();
  await expect(target).toHaveValue("1");
  await openModel(page, "People");
  await expect(night).toHaveAttribute("aria-pressed", "true");
});

test("clearly distinguish opening stock and booked orders from the delivery cutoff", async ({
  page,
}) => {
  await page.goto(plant + "#planning");
  await button(page, "Load example schedule").click();
  await button(page, "Compare").click();
  await button(page, "Week 1").click();
  const card = page.getByRole("group", { name: "Change versus baseline" });
  await expect(card).toContainText("of 25 orders · Week 1");
  await expect(card).toContainText("of 4 (50 %");
  await expect(card.getByText(/^Due by cutoff/)).toHaveCSS("display", "block");
  await button(page, "Results").click();
  await button(page, "Freezer").click();
  await page.getByText("Storage settings", { exact: true }).click();
  await page.getByLabel("Opening slots").fill("120");
  await button(page, "Apply storage").click();
  await expect(
    page.getByRole("region", { name: "Physical freezer stock" }),
  ).toContainText("0 of 120 slots free");
  await button(page, "Results").click();
  const stock = button(page, "Freezer");
  await expect(stock).toContainText("0 of 120 slots free");
  await expect(stock).toContainText("120 opening");
  await expect(stock).not.toContainText("Peak 0 / 120");
});
