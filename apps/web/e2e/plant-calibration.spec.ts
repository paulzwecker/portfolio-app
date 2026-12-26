import { expect, test } from "@playwright/test";

test("edit individual legs, keep machine and expiry policies separate, and restore one route time", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const edit = async (label: string, value: string) => {
    await field(label).fill(value);
    await field(label).press("Enter");
  };
  await button("Try M2 → F2").click();
  const flow = page.getByText("Flow settings", { exact: true });
  await flow.click();
  const leg = field("Transport leg");
  const select = (from: string, to: string) =>
    leg.selectOption({ value: JSON.stringify([from, to]) });
  await select("F2", "TK");
  const time = field("Travel time");
  await expect(time).toHaveAttribute("placeholder", "60");
  await time.fill("10081");
  await expect(time).toHaveAttribute("aria-invalid", "true");
  await time.press("Escape");
  await edit("Travel time", "0");
  await select("TK", "RT");
  await edit("Travel time", "19");
  await select("TK", "ship");
  await expect(time).toHaveAttribute("placeholder", "By route");
  await expect(time).toHaveValue("");
  await field("Follow machine availability").check();
  await edit("Staging buffer", "45");
  await field("Isolate expired rolls").check();
  await expect(page.getByText(/Unaffected bundles can ship/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Orders").click();
  await button("Schedule").click();
  if (!(await leg.isVisible())) await flow.click();
  await expect(field("Staging buffer")).toHaveValue("45");
  await expect(field("Isolate expired rolls")).toBeChecked();
  await select("F2", "TK");
  await expect(time).toHaveValue("0");
  await button("Use route time").click();
  await expect(time).toHaveValue("");
  await expect(time).toHaveAttribute("placeholder", "60");
  await select("TK", "RT");
  await expect(time).toHaveValue("19");
  await field("Follow machine availability").uncheck();
  await expect(field("Staging buffer")).toHaveCount(0);
  await expect(field("Isolate expired rolls")).toBeChecked();
});

test("inspect the second of several isolated bundles and return to the same expiry", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Load example schedule").click();
  await page.getByText("Flow settings", { exact: true }).click();
  await page
    .getByLabel("Transport leg")
    .selectOption({ value: JSON.stringify(["TK", "RT"]) });
  const time = page.getByLabel("Travel time", { exact: true });
  await time.fill("30");
  await time.press("Enter");
  await page.getByLabel("Follow machine availability").check();
  await page.getByLabel("Isolate expired rolls").check();
  await button("Results").click();
  const panel = page.getByRole("region", { name: "Outtime review" });
  await panel.getByRole("button", { name: /^Outtime ·/ }).click();
  const kpis = page.getByRole("region", { name: "Campaign results" });
  await expect(kpis).toContainText("55,000 m²");
  await expect(kpis).toContainText("21,000 m²");
  await expect(kpis).toContainText("Includes 1,000 m² from partial lots");
  const lot = panel.getByRole("group", { name: "Lot W1-A01-1", exact: true });
  await expect(lot.getByText("Partial handover · 1,000 m²")).toHaveCount(1);
  await expect(lot).toContainText("2,000 m² of plan excluded");
  await expect(lot.getByRole("button")).toHaveCount(4);
  const slit = panel.getByRole("button", { name: /^Slit tapes ·/ });
  await slit.click();
  const id = "W1-A01-1-T1.2-S";
  const row = lot.getByRole("button", { name: new RegExp(id) });
  await expect(row).not.toContainText("1,000 m²");
  await row.click();
  const trace = page.getByRole("group", { name: "Exposure at expiry" });
  await expect(trace).toContainText(id);
  await expect(trace).toContainText("500 m² planned");
  await expect(trace).toContainText("Partial handover");
  await page.getByRole("button", { name: /Back to results/ }).click();
  await expect(row).toBeFocused();
  await expect(slit).toHaveAttribute("aria-pressed", "true");
  await expect(lot.getByText("Partial handover · 1,000 m²")).toHaveCount(1);
  expect(
    await kpis.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);

  // Make a route default explicit. The worker reruns the same physical
  // schedule, so the active filter is still meaningful after it returns.
  await page.getByText("Flow settings", { exact: true }).click();
  await page.getByLabel("Transport leg").selectOption({
    value: JSON.stringify(["F2", "TK"]),
  });
  await expect(time).toHaveAttribute("placeholder", "60");
  await time.fill("60");
  await time.press("Enter");
  await expect(button("Use route time")).toBeVisible();
  await expect(kpis).toBeVisible();
  await expect(slit).toHaveAttribute("aria-pressed", "true");
  await expect(row).toBeVisible();
  await expect(row).not.toBeFocused();
  await expect(time).toBeInViewport();
});
