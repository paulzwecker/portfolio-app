import { expect, test } from "@playwright/test";

test("follow a film expiry from the result count to its exact event and back", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await button("Planning rules").click();
  await button("Apply rules").click();
  await page.getByRole("button", { name: /Show through week/ }).click();
  await button("Simulate").click();
  await button("Results").click();
  const panel = page.getByRole("region", { name: "Outtime review" });
  const toggle = panel.getByRole("button", { name: /^Outtime ·/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const film = panel.getByRole("button", { name: /^Film ·/ });
  await film.click();
  const rows = panel.getByRole("button", { name: /Trace expiry/ });
  await expect(rows).toHaveCount(
    Number((await film.innerText()).split("·")[1]),
  );
  const row = rows.first();
  const id = await row.locator("b").innerText();
  await expect(row).toContainText("No freezer entry");
  await row.click();
  const stream = page.getByRole("region", { name: "Lot value stream" });
  await expect(
    stream.getByLabel("Stream event").locator("option:checked"),
  ).toContainText(id);
  const trace = stream.getByRole("group", { name: "Exposure at expiry" });
  await expect(trace).toContainText("Film · No freezer entry");
  await expect(trace).toContainText("Time outside the freezer on this step");
  await page.getByRole("button", { name: /Back to results/ }).click();
  await expect(
    panel.getByRole("button", { name: new RegExp(id) }),
  ).toBeFocused();
  await expect(film).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(
    Number((await film.innerText()).split("·")[1]),
  );
  expect(
    await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBeTruthy();
});
