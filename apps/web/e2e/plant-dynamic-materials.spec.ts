import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { dynamicMaterialsStudy } from "../src/app/lean-or-leave/site-builder/week-dynamic.fixture";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

test("manual and reviewed assistant settings reassign the same released materials after reopening", async ({
  page,
}) => {
  test.setTimeout(150000);
  const projects = await projectStore(page);
  const source = dynamicMaterialsStudy();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const setting = field("Reallocate released materials");
  const trace = page.getByRole("region", { name: "Material reallocation" });
  const lots = page.getByRole("region", { name: "Inventory lots" });
  const filter = field("Filter planned deliveries by material");

  async function openSettings(url: string) {
    await page.goto(url);
    await click("Plan");
    await click("Schedule");
    await page.getByText("Flow settings", { exact: true }).click();
  }

  async function exercise(assisted: boolean) {
    const id = randomUUID();
    const { site, plan, options } = structuredClone(source);
    projects.set(id, {
      id,
      work_id: id,
      parent_id: null,
      kind: "work",
      name: "Material planning",
      revision: 1,
      shared: false,
      updated_at: new Date().toISOString(),
      document: { site, study: { plan, options } },
    });
    const url = "/lean-lab/factory-twin/plants?project=" + id;
    await openSettings(url);
    await expect(setting).not.toBeChecked();
    if (assisted) {
      if (await button("Open assistant").isVisible())
        await click("Open assistant");
      await field("Include plant context").check();
      await field("Message assistant").fill(
        "Aktiviere dynamische Materialbedarfsplanung",
      );
      await click("Send message");
      await expect(button("Accept")).toBeEnabled();
      await expect(setting).not.toBeChecked();
      await click("Accept");
      await click("Collapse assistant");
    } else await setting.check();
    await expect(setting).toBeChecked();
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(projects.get(id)!.document);
    const study = saved.study!;
    expect(study.options.dynamicMaterials).toBe(true);
    const result = simulateWeek(saved.site, study.plan, study.options);
    expect(result.issues).toEqual([]);
    expect(result.lots.map((lot) => lot.area)).toEqual([900, 600, 600, 600]);
    expect(result.lots[1].mixCheck?.skipped).toBe(true);
    expect(result.materialPlan?.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "transfer",
          materialId: "base",
          amount: 125,
          operation: "C01-1-mix",
        }),
        expect.objectContaining({
          kind: "reduce",
          materialId: "paper",
          containers: 1,
        }),
      ]),
    );

    await openSettings(url);
    await expect(setting).toBeChecked();
    await click("Orders");
    await page.locator("summary").filter({ hasText: "Delivery plan" }).click();
    await click("Inventory lots");
    await filter.selectOption("base");
    await expect(lots.getByRole("article")).toHaveCount(4);
    await expect(trace).toHaveCount(0);
    await click("Simulation results");
    await expect(trace).toContainText("Released 125 kg · B01-1-mix");
    await expect(trace).toContainText("Reassigned 125 kg · C01-1-mix");
    await expect(trace).toContainText("Cancelled purchase");
    await expect(trace).toContainText("1 container avoided");
    await expect(trace).toContainText("1 inbound slot avoided");
    await expect(lots.getByRole("article")).toHaveCount(3);
    await expect(
      lots.getByRole("article").filter({ hasText: "IN-base-B01-1-mix" }),
    ).toContainText("C01-1-mix");
    await expect(lots).toContainText("IN-base-D01-1-mix");
    expect(
      await trace.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
    ).toBe(true);
    await filter.selectOption("paper");
    await expect(trace).toContainText("Backing paper");
    await expect(trace).not.toContainText("Base resin");
    await expect(trace).toContainText("Cancelled purchase");
    await click("Inventory lots");
    await expect(trace).toHaveCount(0);
    await filter.selectOption("base");
    await expect(lots.getByRole("article")).toHaveCount(4);
    await expect(lots).toContainText("IN-base-C01-1-mix");

    // Follow the original B01 demand into the run where the mix was skipped.
    await click("Demand");
    const demand = page.getByRole("region", { name: "Planned deliveries" });
    await demand
      .getByRole("button", { name: "Base resin", exact: true })
      .nth(1)
      .click();
    await expect(lots).toContainText("IN-base-B01-1-mix");
    await click("Simulation results");
    await expect(lots).toContainText("Lots supplying 0 kg");
    await expect(lots).toContainText("Originally 125 kg");
    await expect(lots.getByRole("article")).toHaveCount(0);

    await click("Simulate");
    await click("Results");
    await expect(trace).toContainText("3 containers avoided");
    await expect(trace).toContainText("3 inbound slots avoided");
    await trace.locator("summary").click();
    await click("Next changes");
    await expect(button("Previous changes")).toBeEnabled();
    await click("Replay");
    await click("Lot tracking");
    await field("Select lot").selectOption("B01-1");
    const mix = page.getByRole("region", { name: "Before mixing" });
    await expect(mix).toContainText("Mixing avoided");
    await mix.locator("summary").click();
    await expect(mix).toContainText("Material reallocation in Results");
    return { study, result };
  }
  const manual = await exercise(false);
  expect(await exercise(true)).toEqual(manual);
});
