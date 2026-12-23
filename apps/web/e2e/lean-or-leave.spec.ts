import { expect, test } from "@playwright/test";

test("configure a prepreg week and restore the freezer, machine and order controls", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lean-lab/lean-or-leave");
  await expect(page.getByRole("link", { name: "Lean Lab" })).toHaveAttribute(
    "href",
    "/lean-lab",
  );
  await expect(
    page.getByRole("heading", { name: "Save Plant 07" }),
  ).toBeVisible();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Start week")).toBeEnabled();
  await button("Plant setup").click();
  await page.getByLabel("Freezer · slots").fill("0");
  await expect(button("Apply settings")).toBeDisabled();
  await page.getByLabel("Freezer · slots").fill("21");
  await page
    .getByRole("combobox", { name: "Section" })
    .selectOption({ label: "Opening stock" });
  await page.getByLabel("Comet · resin batches").fill("1");
  await button("Apply settings").click();
  await expect(page.getByText("/ 21", { exact: true })).toBeVisible();
  await button("Challenge").click();
  await page.reload();
  await expect(button("Start week")).toBeEnabled();
  await expect(button("Challenge")).toHaveAttribute("aria-pressed", "true");
  await button("Campaign").click();
  await expect(page.getByText("/ 21", { exact: true })).toBeVisible();
  await button("WIP").click();
  await page.getByLabel("Storage policy").selectOption("2");
  await button("Freezer").click();
  await expect(page.getByText("H009 · Resin")).toBeVisible();
  await page.getByText("H001 · Resin").click();
  await page.getByRole("button", { name: /Thaw ·/ }).click();
  await button("Ambient").click();
  await expect(page.getByText("Thawing").first()).toBeVisible();
  await button("Orders").click();
  await button("Move up").first().click();
  await expect(page.getByText(/1\. Boreal/)).toBeVisible();
  await button("Plant").click();
  await button("Film Line 1").click();
  await expect(page.getByRole("option", { name: /Boreal/ })).toHaveJSProperty(
    "disabled",
    true,
  );
  await page.getByLabel("Next jobs").selectOption("2");
  await button("Close").click();
  await page.reload();
  await button("Start week").click();
  await button("Pause").click();
  await button("Fast forward").click();
  await expect(page.getByText("The slitter plays techno")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByText("The slitter plays techno")).toBeVisible();
  await page.getByRole("button", { name: /Replace the bearing/ }).click();
  await button("Fast forward").click();
  await expect(page.getByText("Late", { exact: true })).toBeVisible();
  await button("Orders").click();
  await expect(page.getByText(/1\. Boreal/)).toBeVisible();
  await button("Plant").click();
  await button("Film Line 1").click();
  await expect(page.getByLabel("Next jobs")).toHaveValue("2");
  await button("Close").click();
  for (const name of ["WIP", "Team", "Lab", "Results", "Plant"]) {
    await button(name).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});
test("run all 21 sandbox shifts via the legacy link, reload results and restart", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/lean-or-leaf/spiel");
  await expect(page).toHaveURL(/\/lean-lab\/lean-or-leave$/);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Start week")).toBeEnabled();
  await button("Sandbox").click();
  await button("Start week").click();
  await button("Pause").click();
  for (let i = 0; i < 21; i++) await button("Fast forward").click();
  await expect(page.getByText("Experiment complete")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Experiment complete")).toBeVisible();
  await button("New week").click();
  await button("Challenge").click();
  await button("Plant setup").click();
  await expect(page.getByLabel("Freezer · slots")).toBeDisabled();
});
