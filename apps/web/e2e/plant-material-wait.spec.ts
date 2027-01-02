import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { serializeStudy } from "../src/app/lean-or-leave/site-builder/week-study";
import { projectStore } from "./plant-projects";
import { materialWaitStudy } from "../src/app/lean-or-leave/site-builder/material-wait.fixture";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

for (const [step, label, owner] of [
  ["approval", "Purchase approval", "Purchasing"],
  ["unload", "Unload truck", "Warehouse"],
  ["inspection", "Laboratory test", "Lab"],
] as const) {
  test(
    "trace and correct the mixer wait from " +
      label +
      " manually and through chat",
    async ({ page }) => {
      test.setTimeout(150000);
      const projects = await projectStore(page);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const click = (name: string) => button(name).click();
      const waits = page.getByRole("region", { name: "Material waits" });
      async function check(url: string, after: boolean) {
        await page.goto(url);
        await click("Plan");
        await click("Orders");
        await page
          .locator("summary")
          .filter({ hasText: "Delivery plan" })
          .click();
        await click("Inventory lots");
        await page
          .getByLabel("Filter planned deliveries by material")
          .selectOption("base");
        await click("Simulation results");
        await expect(waits).toContainText("IN-base-A01-1-mix");
        await expect(waits).toContainText(
          after ? "Mon 09:00 – Mon 11:20" : "Mon 09:00 – Mon 13:20",
        );
        await expect(waits).toContainText(after ? "2 h 20 min" : "4 h 20 min");
        expect(
          await waits.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
        ).toBe(true);
      }
      async function ask(text: string, include = false) {
        if (await button("Open assistant").isVisible())
          await click("Open assistant");
        if (await button("Conversation").isVisible())
          await click("Conversation");
        if (include) await page.getByLabel("Include plant context").check();
        await page.getByLabel("Message assistant").fill(text);
        await click("Send message");
      }
      async function exercise(assisted: boolean) {
        const id = randomUUID();
        const { site, plan, options } = materialWaitStudy(step);
        projects.set(id, {
          id,
          work_id: id,
          parent_id: null,
          kind: "work",
          name: "Material release",
          revision: 1,
          shared: false,
          updated_at: new Date().toISOString(),
          document: { site, study: { plan, options } },
        });
        const url = "/lean-lab/factory-twin/plants?project=" + id;
        await check(url, false);
        await expect(waits).toContainText("Check first · " + label);
        const change = waits.getByRole("button", {
          name: "Open step · " + label,
          exact: true,
        });
        await expect(
          waits
            .locator("li")
            .filter({ has: page.getByText(label, { exact: true }) })
            .first(),
        ).toContainText(owner);
        if (assisted) {
          await waits.scrollIntoViewIfNeeded();
          if (step === "approval")
            await ask("Warum wartet der Mischer auf Material?");
          else
            await waits.getByRole("button", { name: "Ask assistant" }).click();
          await expect(
            page.getByText(/Material wait 260 min/).last(),
          ).toContainText("Check first · " + label + " · " + owner);
          await click("Collapse assistant");
        }
        await change.click();
        const field = page.getByLabel("Duration (min)", { exact: true });
        await expect(field).toHaveValue("180");
        if (assisted) {
          await ask(
            "Setze die Dauer von „" + label + "“ von 180 auf 60 Minuten",
            true,
          );
          await expect(button("Accept")).toBeEnabled();
          expect(
            projects
              .get(id)!
              .document.site.workflows!.find((m) => m.id === "goods")!
              .graph.blocks.find((b) => b.id === step)!.minutes,
          ).toBe(180);
          await click("Accept");
          await click("Collapse assistant");
        } else {
          await field.fill("60");
          await field.press("Tab");
        }
        await expect(field).toHaveValue("60");
        await page
          .getByRole("link", { name: "My plants", exact: true })
          .click();
        await page.waitForURL("/lean-lab/factory-twin/plants");
        const saved = normalizeDocument(projects.get(id)!.document);
        expect(
          saved.site
            .workflows!.find((m) => m.id === "goods")!
            .graph.blocks.find((b) => b.id === step)!.minutes,
        ).toBe(60);
        const study = saved.study!;
        const result = simulateWeek(saved.site, study.plan, study.options);
        expect(result.issues).toEqual([]);
        expect(result.lots[0]).toMatchObject({ start: 990, area: 3000 });
        await check(url, true);
        return { site: saved.site, study, result };
      }
      const manual = await exercise(false);
      expect(await exercise(true)).toEqual(manual);
    },
  );
}

test("open a test week as a tab-only preview without reading or writing projects", async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route("**/api/lean-or-leave/**", async (route) => {
    calls.push(route.request().url());
    await route.abort();
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await page.getByRole("button", { name: /^Import plant/ }).click();
  const pick = page.getByLabel("Plant file (.json)");
  const input = serializeStudy(materialWaitStudy("inspection"));
  const file = (text: string) => ({
    name: "labor.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await pick.setInputFiles(
    file(JSON.stringify({ ...JSON.parse(input), engine: 0 })),
  );
  await expect(
    page.getByRole("alert").filter({
      hasText: "Choose a supported Factory Twin production week file.",
    }),
  ).toBeVisible();
  await expect(button("Import as new plant")).toBeDisabled();
  await pick.setInputFiles(file(input));
  await expect(page.getByText(/Test week included/)).toBeVisible();
  await button("Import as new plant").click();
  await button("Plan").click();
  await button("Orders").click();
  await page.locator("summary").filter({ hasText: "Delivery plan" }).click();
  await button("Inventory lots").click();
  await button("Simulation results").click();
  const waits = page.getByRole("region", { name: "Material waits" });
  await expect(waits).toContainText("Check first · Laboratory test");
  await waits.getByRole("button", { name: "Ask assistant" }).click();
  await expect(page.getByText(/Material wait 260 min/).last()).toContainText(
    "Laboratory test · Lab",
  );
  expect(calls).toEqual([]);
});
