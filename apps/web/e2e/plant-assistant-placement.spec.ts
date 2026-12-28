import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function example(page: Page, name: RegExp) {
  await page.goto("/lean-lab/factory-twin/plant?view=assistant-preview");
  await page.getByRole("button", { name }).click();
  await button(page, "Send message").click();
}

test("an outlined location can be dragged, nudged, corrected and reset before one explicit acceptance", async ({
  page,
  isMobile,
}) => {
  await example(page, /Place a freezer/);
  const x = page.getByLabel("Proposed X (m)", { exact: true });
  const slots = page.getByLabel("Proposed slots", { exact: true });
  const initial = Number(await x.inputValue());
  const draft = button(page, "Position proposal · Cold store B");
  const accept = button(page, "Accept");
  const existing = button(page, "Freezer · Cold store B");
  await expect(existing).toHaveCount(0);
  await expect(slots).toHaveValue("24");
  if (!isMobile) {
    const box = (await draft.boundingBox())!;
    const start = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(start, y);
    await page.mouse.down();
    await page.mouse.move(start + Math.max(8, box.width * 0.13), y, {
      steps: 5,
    });
    await page.mouse.up();
    expect(Number(await x.inputValue())).toBeGreaterThan(initial);
    await expect(existing).toHaveCount(0);
    await button(page, "Reset placement proposal").click();
    await expect(x).toHaveValue(String(initial));
  }
  await draft.press("ArrowRight");
  await expect(x).toHaveValue(String(initial + 1));
  await x.fill(String(initial + 1.5));
  await slots.fill("0");
  await expect(accept).toBeDisabled();
  await expect(
    page.getByRole("region", { name: "Proposed locations" }).getByRole("alert"),
  ).toBeVisible();
  await slots.fill("27");
  await page.getByLabel("Proposed name", { exact: true }).fill("Trial freezer");
  const summary = page.getByRole("group", { name: "Review suggestions" });
  await expect(summary).toContainText("27 slots");
  await expect(x).toHaveValue(String(initial + 1.5));
  await expect(button(page, "Freezer · Trial freezer")).toHaveCount(0);
  await accept.click();
  await expect(button(page, "Freezer · Trial freezer")).toBeVisible();
  await button(page, "Undo assistant edit").click();
  await expect(button(page, "Freezer · Trial freezer")).toHaveCount(0);
});

test("relink a delivery point to another machine and keep the pending material", async ({
  page,
}) => {
  await example(page, /Connect a material delivery/);
  await button(page, "Next change").click();
  const machine = page.getByLabel("Proposed equipment link", { exact: true });
  const material = page.getByLabel("Proposed material link", { exact: true });
  await expect(machine).toHaveValue("equipment:M2");
  await expect(material).toHaveValue("create:material:1");
  await machine.selectOption("equipment:M1");
  await expect(material).toHaveValue("create:material:1");
  await expect(
    page.getByRole("group", { name: "Review suggestions" }),
  ).toContainText("Equipment M1");
  await button(page, "Reset placement proposal").click();
  await expect(machine).toHaveValue("equipment:M2");
});
