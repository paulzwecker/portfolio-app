import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("keep the measured crew as the source for a copy and an experiment override", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (people: number) =>
    button("Distribution · Setup · H1 to H2 · " + people + " people");
  const dialog = page.getByRole("dialog");
  const origin = dialog.getByLabel("Origin", { exact: true });
  const note = dialog.getByLabel("Source note", { exact: true });
  await page.goto("/lean-lab/factory-twin/plant");
  await button("Simulate").click();
  await button("Compare").click();
  await expect(button("Set as baseline")).toBeVisible();
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await button("M1").click();
  await page.getByRole("tab", { name: "Changeover matrix" }).click();
  await field(2).click();
  await dialog.getByLabel("Distribution type").selectOption("normal");
  await dialog.getByLabel("Mean", { exact: true }).fill("24");
  await origin.selectOption("measured");
  await note.fill("Two-person setup log");
  await button("Save distribution").click();

  const crew = page.getByLabel("Changeover crew");
  await crew.selectOption("4");
  await button("Copy missing times from 2 people").click();
  await field(4).click();
  await expect(origin).toHaveValue("assumption");
  await expect(note).toHaveValue("Copied from the 2-person crew.");
  await expect(dialog.getByLabel("Mean", { exact: true })).toHaveValue("24");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await crew.selectOption("2");
  await field(2).click();
  await expect(origin).toHaveValue("measured");
  await expect(note).toHaveValue("Two-person setup log");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await button("Simulate").click();
  await button("Compare").click();
  await button("Set as baseline").click();
  await button("Monte Carlo").click();
  const panel = page.getByRole("region", { name: "Monte Carlo", exact: true });
  await panel
    .getByRole("button", { name: /^Distribution · Setup · H1 → H2/ })
    .click();
  await dialog.getByLabel("Mean", { exact: true }).fill("18");
  await note.fill("Proposed setup");
  await button("Apply override").click();
  await expect(panel).toContainText("Proposed setup");
  await expect(panel).toContainText(
    /Model and baseline · Normal · 24 .*Measured · Two-person setup log/,
  );
  await button("Use starting baseline").click();
  await expect(panel).toContainText(
    /Model · Normal · 24 .*Measured · Two-person setup log/,
  );
  await expect(panel).toContainText("Baseline · Fixed · 25 min");
});
