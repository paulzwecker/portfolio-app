import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { baselineV7Study } from "../src/app/lean-or-leave/site-builder/baseline-v7";
import { exampleSchedule } from "../src/app/lean-or-leave/site-builder/example-schedule";
import { useLegacyResinPacks } from "../src/app/lean-or-leave/site-builder/legacy-schedule.fixture";
import { calculateStudy } from "../src/app/lean-or-leave/site-builder/study-results";
import {
  readStudy,
  serializeStudy,
  STUDY_ENGINE,
} from "../src/app/lean-or-leave/site-builder/week-study";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const choose = (page: Page, data: string) =>
  page.locator(".ww-tools input[type=file]").setInputFiles({
    name: "test-study.json",
    mimeType: "application/json",
    buffer: Buffer.from(data),
  });
const imported = (page: Page) => page.getByLabel("Plant model");

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder#week");
  await imported(page).selectOption("reference");
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toContainText("32,000 m²");
});

test("cancel a legacy import, recalculate its inputs, and flag changed historical values without trusting them", async ({
  page,
}) => {
  const exported = page.waitForEvent("download");
  await button(page, "Export experiment").click();
  const data = JSON.parse(
    await readFile(await (await exported).path(), "utf8"),
  );
  expect(data.engine).toBe(STUDY_ENGINE);
  expect(data.recorded.variant.area).toBe(32000);
  const old = { ...data, schema: 4, engine: 4 };
  delete old.recorded;
  await choose(page, JSON.stringify(old));
  const dialog = page.getByRole("dialog", { name: "Open experiment?" });
  await expect(dialog).toContainText("inputs only");
  await button(page, "Cancel").click();
  await expect(imported(page)).toHaveValue("reference");
  await choose(page, JSON.stringify(old));
  await button(page, "Recalculate and open").click();
  await expect(imported(page)).toHaveValue("import");
  await expect(page.getByText(/Inputs only · No saved results/)).toBeVisible();
  data.recorded.variant.area = 1;
  await choose(page, JSON.stringify(data));
  await page.getByText(/Results differ from file/).click();
  const row = page.locator(".study-record tbody tr").first();
  await expect(row.getByRole("cell")).toHaveText(["1", "32,000"]);
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toContainText("32,000 m²");
  await choose(page, JSON.stringify({ ...data, engine: 999 }));
  await expect(
    page.getByRole("alert").filter({ hasText: "supported Factory Twin" }),
  ).toBeVisible();
  await expect(row).toBeVisible();
});

test("reopen a comparison at its own horizon and keep baseline data out of plan-only exports", async ({
  page,
}) => {
  test.setTimeout(120000);
  const { site, options } = baselineV7Study();
  const study = {
    ...exampleSchedule(site, options),
    period: { weeks: 3, week: 2, demand: "carry" as const },
  };
  await choose(page, serializeStudy(study));
  await expect(imported(page)).toHaveValue("import");
  await button(page, "Compare").click();
  await button(page, "C · Plant 24/7").click();
  await button(page, "Week 1").click();
  await expect(
    page.getByRole("region", { name: "Weekly comparison" }),
  ).toContainText("OTIF");
  const download = async (label: string) => {
    await button(page, "Export experiment").click();
    const exported = page.waitForEvent("download");
    await button(page, label).click();
    return readFile(await (await exported).path(), "utf8");
  };
  const draft = readStudy(await download("Plan only · 3 weeks"));
  expect(draft.comparison).toBeUndefined();
  expect(draft.recorded?.baseline).toBeUndefined();
  expect(draft.study.period).toEqual(study.period);
  const file = await download("Export comparison · 1 week");
  const saved = readStudy(file);
  expect(saved.comparison?.mode).toBe("week");
  expect(saved.recorded?.baseline).toBeDefined();
  expect(saved.comparison?.baseline.options.production24).toBe(false);
  expect(saved.study.options.production24).toBe(true);
  await button(page, "Plan · 3 weeks").click();
  await choose(page, file);
  await expect(page.getByRole("dialog")).toContainText("edited import");
  await button(page, "Recalculate and open").click();
  await expect(button(page, "Week 1")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Saved figures match/)).toBeVisible();
  await expect(page.getByText(/Pinned baseline ·/)).toBeVisible();
  const canLeave = () =>
    page.evaluate(() =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  await expect.poll(canLeave).toBe(true);
  await button(page, "Use starting baseline").click();
  await expect(page.getByText(/Export to keep changes/)).toBeVisible();
  await expect.poll(canLeave).toBe(false);
  await choose(page, file);
  await expect(page.getByRole("dialog")).toContainText("edited import");
  await button(page, "Cancel").click();
  await expect(page.getByText(/Starting baseline ·/)).toBeVisible();
  await expect(
    page.getByText("Comparing 1 week", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("open valid legacy inputs even when the new calculation reports a staffing issue", async ({
  page,
}) => {
  const { site, options } = baselineV7Study();
  const study = exampleSchedule(site, options);
  useLegacyResinPacks(study.site);
  study.site.support!.rework.daily = 3;
  const rewinders = study.site.assets
    .filter((a) => a.kind === "rewinder")
    .map((a) => a.id);
  study.site.people = study.site.people.filter(
    (p) => !p.skills.some((id) => rewinders.includes(id)),
  );
  const old = JSON.stringify({
    ...JSON.parse(serializeStudy(study)),
    schema: 4,
    engine: 4,
  });
  expect(readStudy(old).engine).toBe(4);
  await choose(page, old);
  await button(page, "Recalculate and open").click();
  await expect(imported(page)).toHaveValue("import");
  await page.getByText(/Inputs only · Recalculation unavailable/).click();
  await expect(page.locator(".study-record")).toContainText(
    "Scheduled rewinding shifts lack qualified staff",
  );
  await expect(page.locator(".study-record table")).toHaveCount(0);
});

test("recalculate service and stock waits and follow the actual order and refill", async ({
  page,
}) => {
  const baseline = baselineV7Study();
  baseline.plan.orders = baseline.plan.orders.slice(0, 1);
  const study = {
    ...structuredClone(baseline),
    period: { weeks: 1, week: 1, demand: "carry" as const },
  };
  const assets = study.site.assets;
  assets.find((a) => a.id === "M2")!.parts[0].maintenance = {
    elapsed: 499,
    duration: 57,
  };
  const stock = assets.find((a) => a.id === "KB2")!.place!;
  stock.occupied = 0;
  stock.replenishment = { unitsPerSlot: 7.5, leadMinutes: 117 };
  const comparison = { mode: "week" as const, baseline };
  const { outcome } = calculateStudy({ study, comparison });
  outcome.variant.maintenanceMinutes = 900;
  const file = serializeStudy(
    study,
    { ...outcome, savedAt: "2026-12-26T14:00:00.000Z" },
    comparison,
  );
  await choose(page, file);
  await page.getByText(/Results differ from file/).click();
  const changed = page.locator(".study-record tbody tr").filter({
    has: page.getByRole("rowheader", { name: "Service · min", exact: true }),
  });
  await expect(changed).toHaveAttribute("data-change", "true");
  await expect(changed.getByRole("cell")).toHaveText(["900", "57"]);
  await button(page, "Results").click();
  await button(page, "Review operations").click();
  const log = page.getByRole("region", { name: "Maintenance and Kanban log" });
  await expect(log).toContainText("Agitator");
  await expect(log).toContainText("Technician 1");
  await expect(log).toContainText("KB2");
  await expect(log).toContainText("Vehicle 1");
  await expect(log).toContainText("15 kg remaining");
  expect(await log.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
  await button(page, "Compare").click();
  const results = page.getByRole("region", { name: "Weekly comparison" });
  await results
    .locator("summary")
    .filter({ hasText: "Maintenance and Kanban" })
    .click();
  const table = results.getByRole("table", { name: "Maintenance and Kanban" });
  for (const [name, value] of [
    ["Service · min", "57"],
    ["Waiting for stock · min", "117"],
  ]) {
    const row = table
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name, exact: true }) });
    await expect(row.getByRole("cell")).toHaveText(["–", value, "–"]);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
