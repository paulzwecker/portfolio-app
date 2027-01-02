import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import { filmReuseStudy } from "../src/app/lean-or-leave/site-builder/week-reuse.fixture";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

test("reserve before mixing manually or through a reviewed assistant change", async ({
  page,
}) => {
  test.setTimeout(150000);
  const projects = await projectStore(page);
  const source = filmReuseStudy();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const check = field("Check before mixing");
  const trace = page.getByRole("region", {
    name: "Before mixing",
    exact: true,
  });

  async function exercise(assisted: boolean) {
    const id = randomUUID();
    const { site, plan, options } = structuredClone(source);
    plan.orders[1].filmReuse = { mode: "prefer", changeMinutes: 7 };
    projects.set(id, {
      id,
      work_id: id,
      parent_id: null,
      kind: "work",
      name: "Film cover",
      revision: 1,
      shared: false,
      updated_at: new Date().toISOString(),
      document: { site, study: { plan, options } },
    });
    const url = "/lean-lab/factory-twin/plants?project=" + id;
    await page.goto(url);
    for (const action of ["Simulate", "Orders", "Order B01 · Edit"])
      await click(action);
    await page.locator("details.film-run-trial summary:visible").click();
    await expect(check).not.toBeChecked();
    if (assisted) {
      if (await button("Open assistant").isVisible())
        await click("Open assistant");
      await field("Include plant context").check();
      await field("Message assistant").fill(
        "Aktiviere Restrollen vor dem Mischen prüfen",
      );
      await click("Send message");
      await expect(button("Accept")).toBeEnabled();
      await expect(check).not.toBeChecked();
      await click("Accept");
      await click("Collapse assistant");
    } else await check.check();
    await expect(check).toBeChecked();
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(projects.get(id)!.document);
    const study = saved.study!;
    expect(study.plan.orders[1].filmReuse).toEqual({
      mode: "prefer",
      changeMinutes: 7,
      beforeMix: true,
    });
    const result = simulateWeek(saved.site, study.plan, study.options);
    expect(result.issues).toEqual([]);
    const b = result.lots[1];
    expect(b).toMatchObject({
      status: "complete",
      kg: 0,
      area: 600,
      mixCheck: { skipped: true, resinKg: 250, paperM: 2000 },
    });
    expect(b.batchEnd).toBeUndefined();
    await page.goto(url);
    for (const action of ["Simulate", "Replay", "Lot tracking"])
      await click(action);
    await field("Select lot").selectOption("B01-1");
    await expect(trace).toContainText("Mixing avoided");
    await expect(trace).toContainText("250 kg resin");
    await expect(trace).toContainText("2 films reserved");
    await trace.locator("summary").click();
    await expect(trace).toContainText("Existing purchase orders");
    expect(
      await trace.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
    ).toBe(true);
    await field("Film run").selectOption("B01-1-U1");
    await expect(
      page.getByRole("region", { name: "Film reuse", exact: true }),
    ).toContainText("A01-1-U1-rest");
    await field("Select lot").selectOption("A01-1");
    await expect(trace).toHaveCount(0);
    return { study, result };
  }
  const manual = await exercise(false);
  expect(await exercise(true)).toEqual(manual);
});
