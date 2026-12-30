import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function setup(page: Page, example = false) {
  await page.goto("/lean-lab/factory-twin/plant");
  if (example) {
    await button(page, "Plan").click();
    await button(page, "Load example schedule").click();
  }
  for (const name of ["Simulate", "Compare", "Monte Carlo"])
    await button(page, name).click();
  const panel = page.getByRole("region", { name: "Monte Carlo", exact: true });
  await panel.getByLabel("Run mode").selectOption("fixed");
  return panel;
}
async function csv(page: Page) {
  const download = page.waitForEvent("download");
  await button(page, "Export trials CSV").click();
  return readFile((await (await download).path())!, "utf8");
}

test("rank uncertainty, replay the original largest change and keep the paired series intact", async ({
  page,
}) => {
  test.setTimeout(180000);
  const panel = await setup(page);
  await panel.getByLabel("Trials per setting").fill("6");
  await panel.getByLabel("What to test").selectOption("vehicles");
  await panel.getByLabel("Values to test").fill("1,2");
  await button(page, "Run Monte Carlo").click();
  await expect(button(page, "View sensitivity")).toBeVisible({
    timeout: 80000,
  });
  const before = await csv(page);
  await button(page, "View sensitivity").click();
  await panel.getByLabel("Decision setting", { exact: true }).selectOption("1");
  await panel.getByLabel("Sensitivity measure").selectOption("setupHours");
  const count = panel.getByLabel("Trials per source");
  await count.fill("7");
  await expect(button(page, "Run sensitivity")).toBeDisabled();
  await count.fill("6");
  await button(page, "Run sensitivity").click();
  await button(page, "Stop analysis").click();
  await expect(panel).toContainText("Partial redraws were discarded");
  await button(page, "Run sensitivity").click();
  const results = panel.getByRole("region", { name: "Sensitivity results" });
  await expect(results).toContainText("6 paired trials per source", {
    timeout: 75000,
  });
  await expect(results).toContainText("Changeover time");
  await expect(results).not.toContainText(/NaN|Infinity|undefined/);
  const peak = results.getByRole("button", { name: /^Replay run \d+/ }).first();
  const run = Number((await peak.innerText()).split(" ").at(-1));
  await peak.click();
  const replay = panel.getByRole("region", { name: "Run replay" });
  await expect(replay).toContainText(
    "Verified replay · Run " + run + " · Seed " + (41 + run),
    { timeout: 40000 },
  );
  await replay.getByText("Sampled inputs", { exact: true }).click();
  await expect(replay).toContainText("Run-wide assumptions");
  await replay.getByText("Compare all measures").click();
  const measures = replay.getByRole("table", { name: "Replayed measures" });
  await expect(measures.getByRole("row")).toHaveCount(15);
  // No linked Lab task in this plan. Missing observations must stay distinct from zero.
  await expect(
    measures
      .getByRole("row")
      .filter({ hasText: "Waiting for Lab staff" })
      .getByRole("cell"),
  ).toHaveText(["—", "—", "—"]);
  const playback = replay.getByRole("region", { name: "Trial playback" });
  const lot = playback.getByLabel("Replay lot");
  await expect(lot).toBeEnabled();
  const key = await lot.inputValue();
  await playback.getByRole("button", { name: "Baseline", exact: true }).click();
  await expect(lot).toHaveValue(key);
  await playback.getByRole("button", { name: "Variant", exact: true }).click();
  await playback.getByLabel("Time in week").press("Home");
  await playback.getByRole("button", { name: "Play week" }).click();
  await playback.getByRole("button", { name: "Pause", exact: true }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button(page, "Close replay").click();
  await panel.getByLabel("Sensitivity measure").selectOption("area");
  await expect(results).toContainText("Released area");
  await expect(replay).toHaveCount(0);
  await panel.getByLabel("Decision setting", { exact: true }).selectOption("0");
  await expect(results).toHaveCount(0);
  await panel.getByLabel("Decision setting", { exact: true }).selectOption("1");
  await expect(results).toContainText("6 paired trials per source");
  await expect(replay).toHaveCount(0);
  expect(await csv(page)).toBe(before);
});

test("replay an exact seed after rollover and switch weeks without changing the saved plan", async ({
  page,
}) => {
  test.setTimeout(150000);
  const panel = await setup(page, true);
  await panel.getByLabel("Trials per setting").fill("2");
  await panel.getByText("Uncertainty & seed").click();
  await panel.getByLabel("Starting seed").fill("2147483647");
  await button(page, "Run Monte Carlo").click();
  await expect(button(page, "Replay a run")).toBeVisible({ timeout: 80000 });
  await button(page, "Replay a run").click();
  await panel.getByLabel("Show run").selectOption("seed");
  const seed = panel.getByLabel("Recorded seed");
  await seed.fill("2");
  await expect(button(page, "Replay run")).toBeDisabled();
  await seed.fill("1");
  await button(page, "Replay run").click();
  await expect(panel).toContainText("Verified replay · Run 2 · Seed 1", {
    timeout: 55000,
  });
  const playback = panel.getByRole("region", { name: "Trial playback" });
  await playback.getByLabel("Replay week").selectOption("3");
  await expect(playback.getByLabel("Replay week")).toHaveValue("3");
  await expect(playback.getByLabel("Time in week")).toBeVisible();
  await panel.getByLabel("Show run").selectOption("median");
  await expect(playback).toHaveCount(0);
  await button(page, "Edit settings").click();
  await expect(panel.getByLabel("Trials per setting")).toHaveValue("2");
});
