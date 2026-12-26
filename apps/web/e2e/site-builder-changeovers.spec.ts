import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("edit individual times and trigger settings without changing other crews or systems", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await openModel(page, "Equipment editor");
  async function pick(id: string) {
    if (isMobile) await page.getByLabel("Select equipment").selectOption(id);
    else await button(id).click();
    await page.getByRole("tab", { name: "Changeover matrix" }).click();
  }
  await pick("M1");
  const crew = page.getByLabel("Changeover crew");
  const activity = page.getByLabel("Change type", { exact: true });
  const field = (event: string) =>
    page.getByLabel(event + " · H1 to H2 in minutes");
  await expect(field("Setup")).toHaveValue("25");
  await activity.selectOption("cleaning");
  await expect(field("Cleaning")).toHaveValue("70");
  await field("Cleaning").fill("72.5");
  await field("Cleaning").press("Enter");
  await expect(page.getByLabel("Cleaning · H2 to H1 in minutes")).toHaveValue(
    "75",
  );
  await activity.selectOption("deep");
  await expect(field("Deep cleaning")).toHaveValue("72.5");
  await crew.selectOption("3");
  await expect(field("Deep cleaning")).toHaveValue("53");
  await crew.selectOption("4");
  await expect(field("Deep cleaning")).toHaveValue("");
  await button("Copy missing times from 2 people").click();
  await expect(field("Deep cleaning")).toHaveValue("72.5");
  await button("Undo").click();
  await expect(field("Deep cleaning")).toHaveValue("");
  await pick("M3");
  await expect(page.getByLabel("Setup · H4 to H1 in minutes")).toBeVisible();
  await pick("F1");
  await activity.selectOption("paper");
  const mode = page.getByLabel("Time in production week");
  await mode.selectOption("parallel");
  await expect(field("Paper change")).toHaveValue("12");
  await pick("T1");
  await activity.selectOption("fibre");
  await expect(
    page.getByLabel("Fibre change · Carbon fibre to Glass fibre in minutes"),
  ).toHaveValue("25");
  await pick("F1");
  await activity.selectOption("paper");
  await expect(mode).toHaveValue("parallel");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
