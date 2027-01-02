import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("track split resin, quarantine each location and restore normal quality feedback", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  if (isMobile)
    await page
      .getByRole("combobox", { name: "Select equipment", exact: true })
      .selectOption("M1");
  else await button("M1").click();
  await page.getByRole("tab", { name: "Filling" }).click();
  await button("Enable timed filling").click();
  await page
    .getByRole("combobox", { name: "Filling pack", exact: true })
    .selectOption("Drum");
  for (const [label, value] of [
    ["Minutes per container", "26"],
    ["Minutes per slot", "3"],
  ]) {
    await field(label).fill(value);
    await field(label).press("Enter");
  }
  await button("Simulate").click();
  await button("Replay").click();
  await button("Lot tracking").click();

  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  await select("Select lot").selectOption("A09-1");
  const decision = page.getByRole("region", {
    name: "Resin at quality decision",
  });
  await expect(decision).toContainText("Quality release");
  await expect(decision.locator("dd")).toHaveText([
    "40 kg",
    "0 kg",
    "160 kg",
    "0 kg",
  ]);
  const trial = page.locator("details.resin-review");
  await trial.locator("summary").click();
  await select("After resin inspection").selectOption("hold");
  await expect(decision).toContainText("Quality hold");
  await expect(decision.locator("b")).toHaveText([
    "Quarantined",
    "Quarantined",
  ]);
  await select("Mixer and pickup").selectOption("scrap");
  await field("Mixer and pickup clearance").fill("20");
  await field("Mixer and pickup clearance").press("Enter");
  await expect(decision.locator("b")).toHaveText([/^Scrapped/, "Quarantined"]);
  await select("Transport and freezer").selectOption("scrap");
  await expect(decision.locator("b")).toHaveText([/^Scrapped/, /^Scrapped/]);
  await expect(page.locator(".wtrace-balance")).toContainText(
    "200 kg scrapped",
  );
  for (const section of [decision, trial])
    expect(
      await section.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  await button("Reset quality trial").click();
  await expect(decision).toContainText("Quality release");
  await field("Extra feedback time").fill("240");
  await field("Extra feedback time").press("Enter");
  await expect(decision.locator("dd")).toHaveText([
    "0 kg",
    "0 kg",
    "0 kg",
    "200 kg",
  ]);
  await expect(select("Select lot")).toHaveValue("A09-1");
  const waits = select("Select wait event");
  for (const label of ["Awaiting lab feedback", "Awaiting lab release"]) {
    const event = waits.locator("option").filter({ hasText: label });
    await waits.selectOption((await event.getAttribute("value")) as string);
    await expect(page.locator(".wtrace-cause")).toContainText(
      "This delay uses no lab station.",
    );
    await expect(button("Simulate improvement")).toHaveCount(0);
  }
});

test("the local assistant proposes a hold only on the visible order after review", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90000);
  const calls: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/**", async (route) => {
    calls.push(route.request().url());
    await route.abort();
  });
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  async function assistant() {
    if (
      await page
        .getByRole("button", { name: "Open assistant", exact: true })
        .isVisible()
    )
      await click("Open assistant");
  }
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await click("Copy example plant");
  await click("Create copy");
  await openModel(page, "Equipment editor");
  if (isMobile)
    await page
      .getByLabel("Select equipment", { exact: true })
      .selectOption("M1");
  else await click("M1");
  await assistant();
  await page.getByRole("button", { name: /^Time the filling/ }).click();
  await click("Send message");
  await click("Accept");
  await click("Collapse assistant");
  await click("Simulate");
  await click("Replay");
  await click("Lot tracking");
  const lot = page.getByRole("combobox", { name: "Select lot", exact: true });
  await lot.selectOption("A09-1");
  const decision = page.getByRole("region", {
    name: "Resin at quality decision",
  });
  await page.locator("details.resin-review summary").click();
  await assistant();
  await page
    .getByLabel("Message assistant")
    .fill("Select Simulate a quality hold for After resin inspection");
  await click("Send message");
  await expect(
    page.getByRole("button", { name: "Accept", exact: true }),
  ).toBeEnabled();
  await expect(decision).toContainText("Quality release");
  await click("Accept");
  await expect(decision).toContainText("Quality hold");
  await lot.selectOption("A10-1");
  await expect(decision).toContainText("Quality release");
  await lot.selectOption("A09-1");
  await expect(decision).toContainText("Quality hold");
  expect(calls).toEqual([]);
});
