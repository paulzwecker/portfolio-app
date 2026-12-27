import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const select = (page: Page, name: string) =>
  page.getByRole("combobox", { name, exact: true });

async function fits(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        Array.from(document.querySelectorAll(".ww,.pp,.pp-card")).every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
    ),
  ).toBe(true);
}

async function compare(
  page: Page,
  metric: string,
  direct: string,
  planned: string,
) {
  const row = page
    .getByRole("region", { name: "Campaign comparison" })
    .locator(".pp-compare > div")
    .filter({ hasText: metric });
  await expect(row.locator("span")).toHaveText([metric, direct, planned]);
}

async function filmTrial(page: Page) {
  await button(page, "Try M2 → F2").click();
  await expect(select(page, "Schedule machine")).toHaveValue("F2");
  await expect(
    select(page, "Schedule operation").locator("option"),
  ).toHaveCount(12);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await expect(
    page.getByRole("region", { name: "Machine schedule" }),
  ).toBeVisible();
});

test("compare a two-batch campaign with direct production and drill into F2", async ({
  page,
}) => {
  await fits(page);
  await filmTrial(page);
  await expect(
    page.getByText("Simulated · On time", { exact: true }),
  ).toBeVisible();
  await compare(page, "Released tape", "6,000 m²", "6,000 m²");
  await compare(page, "On time in full", "1/1 · 100%", "1/1 · 100%");
  await compare(page, "Peak slots per freezer", "1", "2");
  await compare(page, "Reserved slot-hours", "2", "39.03");
  await compare(page, "Frozen resin · kg·h", "0", "9,258.33");
  await compare(page, "Loaded vehicle trips", "4", "4");
  await fits(page);

  await select(page, "Schedule machine").selectOption("M2");
  await button(page, "Capacity").click();
  const row = button(page, "Show operations · F2");
  await expect(row).toContainText("12 operations");
  await expect(row.locator("[data-label=Booked]")).toHaveText("12.77 h");
  await expect(row.locator("[data-label=Available]")).toHaveText("144 h");
  await expect(row.locator("[data-label=Missing]")).toHaveText("0 h");
  await expect(row.locator('[data-label="CO/C plan"]')).toHaveText("2.37 h");
  await expect(row.locator('[data-label="Run time"]')).toHaveText("10.4 h");
  await fits(page);
  await row.click();
  await expect(select(page, "Schedule machine")).toHaveValue("F2");
  await expect(page.getByLabel("Earliest start")).toHaveValue("06:00");
  await expect(select(page, "Target day")).toHaveValue("2");
  await button(page, "Trace week 1 lot").click();
  await expect(select(page, "Select lot")).toHaveValue("A01-1");
});

test("inspect freezer reservations, block storage and restore the original plan", async ({
  page,
}) => {
  await filmTrial(page);
  await button(page, "Cold chain").click();
  const freezer = page.getByRole("region", { name: "Freezer reservations" });
  const opening = page.getByLabel("Opening slots");
  const slots = page.getByLabel("Slots per freezer");
  await expect(slots).toHaveValue("300");
  await expect(opening).toHaveValue("0");
  await expect(freezer).toContainText("298 of 300 slots free");
  await expect(freezer).toContainText("2 slots · 500 kg");
  await select(page, "Resin allocations").selectOption("reserved");
  const lots = freezer.locator(".pp-lot");
  await expect(lots).toHaveCount(2);
  const first = lots.filter({ hasText: "A01-1" });
  await expect(first.locator("summary")).toContainText("Paused");
  await first.locator("summary").click();
  await expect(first).toContainText("Film start Wed 06:00");
  await fits(page);

  await freezer.getByText("Storage settings", { exact: true }).click();
  await opening.fill("301");
  await button(page, "Apply storage").click();
  await expect(freezer.getByRole("alert")).toHaveText(
    "Opening reservations exceed capacity.",
  );
  await opening.fill("300");
  await button(page, "Apply storage").click();
  await expect(freezer).toContainText("0 of 300 slots free");
  await expect(lots).toHaveCount(0);
  await select(page, "Resin allocations").selectOption("issues");
  await expect(lots).toHaveCount(2);
  await expect(first).toContainText("0 free.");
  await fits(page);
  await button(page, "Use plant storage").click();
  await expect(slots).toHaveValue("120");
  await expect(opening).toHaveValue("0");
  await expect(freezer).toContainText("2 slots · 500 kg");
  await button(page, "Leave experiment").click();
  await page
    .getByRole("button", { name: "Discard experiment", exact: true })
    .click();
  await expect(
    page.getByText("25 orders in week 1 · 0 planned starts"),
  ).toBeVisible();
  await compare(page, "Released tape", "64,000 m²", "64,000 m²");
});

test("move all F2 starts to week 3 and carry both frozen lots through week 2", async ({
  page,
}) => {
  await filmTrial(page);
  await select(page, "Move scope").selectOption("order");
  await select(page, "Target week").selectOption("3");
  await expect(page.locator(".pp-preview")).toContainText(
    "12 operations on F2 · First start W3 Wed 06:00",
  );
  const worker = page.waitForEvent("worker");
  await button(page, "Set start").click();
  await worker;
  await expect(page.locator(".pp-confirm")).toContainText(
    "Order A01 on F2 · First target W3 Wed 06:00",
  );
  await expect(select(page, "Planning horizon")).toHaveValue("3");
  await expect(select(page, "Visible week")).toHaveValue("3");
  await expect(
    select(page, "Schedule operation").locator("option"),
  ).toHaveCount(12);
  await expect(
    page.getByRole("button", {
      name: /^Target F2 · W1-A01-1 · O1 · .*W3 Wed 06:00/,
    }),
  ).toBeVisible();
  await compare(page, "On time in full", "1/1 · 100%", "0/1 · 0%");
  await fits(page);
  await button(page, "Cold chain").click();
  await select(page, "Visible week").selectOption("2");
  await select(page, "Resin allocations").selectOption("reserved");
  await expect(page.getByText("2 slots · 500 kg")).toBeVisible();
  const lot = page.locator(".pp-lot").filter({ hasText: "W1-A01-1" });
  await lot.locator("summary").click();
  await expect(lot).toContainText("Film start W3 Wed 06:00");
  await fits(page);
  await button(page, "Plan").click();
  await button(page, "Capacity").click();
  const booked = button(page, "Show operations · F2").locator(
    "[data-label=Booked]",
  );
  await select(page, "Capacity period").selectOption("2");
  await expect(booked).toHaveText("0 h");
  await select(page, "Capacity period").selectOption("3");
  await expect(booked).toHaveText("12.77 h");
});

test("drag a film bar into a conflict, restore one target and clear the rest", async ({
  page,
}) => {
  await filmTrial(page);
  await button(page, "Zoom to Wednesday").click();
  await expect(select(page, "Schedule zoom")).toHaveValue("2");
  const bar = page.getByRole("button", {
    name: /^Target F2 · A01-1 · O1 · .*Wed 06:00/,
  });
  await bar.scrollIntoViewIfNeeded();
  const box = (await bar.boundingBox())!;
  const lane = (await page.locator(".pp-lane").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // The day view spans 24 hours, independent of the device width.
  await page.mouse.move(x + lane.width / 24, y, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByLabel("Earliest start")).toHaveValue("07:00");
  await expect(page.getByText(/Another operation is planned/)).toBeVisible();
  await button(page, "Restore direct").click();
  await expect(page.getByText(/11 planned starts/)).toBeVisible();
  await button(page, "Clear targets").click();
  await expect(page.getByText(/0 planned starts/)).toBeVisible();
  await compare(page, "Reserved slot-hours", "2", "2");
});

test("edit a copy while the original week stays frozen", async ({ page }) => {
  await button(page, "Orders").click();
  if (await button(page, "Lock week").isVisible())
    await button(page, "Lock week").click();
  await expect(button(page, "Unlock week")).toBeVisible();
  await button(page, "Schedule").click();
  await expect(page.getByText(/This plan is frozen/)).toBeVisible();
  await expect(button(page, "Set start")).toHaveCount(0);
  await button(page, "Try a copy").click();
  await page.getByLabel("Earliest start").fill("07:00");
  await button(page, "Set start").click();
  await expect(page.getByText(/· 1 planned start$/)).toBeVisible();
  await button(page, "Leave experiment").click();
  await page
    .getByRole("button", { name: "Discard experiment", exact: true })
    .click();
  await expect(page.getByText(/This plan is frozen/)).toBeVisible();
  await expect(page.getByText(/· 0 planned starts/)).toBeVisible();
});

test("pick A10-1 directly with a mouse or resolve a near miss on the touch timeline", async ({
  page,
}, testInfo) => {
  // A forecast has one nominal slot. Actual breaks are visible on the run only.
  const bar = page.getByRole("button", {
    name: /^Target M1 · A10-1 · mix · .*Mon 13:25$/,
  });
  const selected = select(page, "Schedule operation");
  if (!testInfo.project.use.hasTouch) {
    await bar.click();
    await expect(selected.locator("option:checked")).toContainText(
      "M1 · A10-1",
    );
    return;
  }
  const original = await selected.inputValue();
  await bar.scrollIntoViewIfNeeded();
  const box = (await bar.boundingBox())!;
  const tap = () =>
    page.touchscreen.tap(box.x + box.width / 2 + 4, box.y + box.height / 2);
  await tap();
  const dialog = page.getByRole("dialog", { name: "M1 · Nearby operations" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /A11-1/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(selected).toHaveValue(original);
  await tap();
  await dialog.getByRole("button", { name: /A10-1/ }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(selected.locator("option:checked")).toContainText("M1 · A10-1");
  await expect(page.locator(".pp-selected")).toContainText(
    "M1 · A10-1 · mix · Target Mon 13:25",
  );
  await expect(page.locator(".pp-selected")).toBeInViewport();
  await fits(page);
});
