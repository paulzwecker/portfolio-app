import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import { openModel } from "./plant-navigation";
import { baselineV7Study } from "../src/app/lean-or-leave/site-builder/baseline-v7";

import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

test("reuse returned film with the same material minimum via manual and assisted edits", async ({
  page,
}) => {
  test.setTimeout(180000);
  const projects = await projectStore(page);
  const source = baselineV7Study();
  const [order] = source.plan.orders;
  Object.assign(order, {
    batches: 1,
    filmM: 1600,
    tapeM: 900,
    target: 900,
    due: 8800,
    filmRolls: {
      dailyM: 24000,
      packMinutes: 5,
      labelMinutes: 2,
      directMinutes: 360,
    },
    filmCampaign: {
      mode: "alternate",
      setSize: 4,
      minLeadMinutes: 45,
      crossBatch: true,
      rollChangeMinutes: 5,
    },
  });
  source.plan.orders = [
    order,
    {
      ...structuredClone(order),
      id: "B01",
      release: 2600,
      filmM: 1000,
      tapeM: 600,
      target: 600,
    },
  ];
  source.site.materials!.find((m) => m.id === "h1-a-lower")!.minRest = 701;
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const summary = page.locator("details.film-run-trial summary:visible");
  const trace = page.getByRole("region", {
    name: "Film reuse",
    exact: true,
  });
  const expected: { id: string; current: string }[][] = [];
  await page.route(
    "**/api/lean-or-leave/assistant/chat",
    async (intercepted) => {
      const { targets } = intercepted.request().postDataJSON();
      expected.push(targets);
      await intercepted.fulfill({
        json: {
          reply: "Review the remainder threshold.",
          questions: [],
          changes: [
            {
              id: targets[0].id,
              fields: [{ key: "value", value: "700" }],
              reason: "Keep at least 700 metres.",
              assumption: false,
            },
          ],
        },
      });
    },
  );
  async function exercise(assisted: boolean) {
    const id = randomUUID();
    const { site, plan, options } = structuredClone(source);
    projects.set(id, {
      id,
      work_id: id,
      parent_id: null,
      kind: "work",
      name: "Film rolls",
      revision: 1,
      shared: false,
      updated_at: new Date().toISOString(),
      document: { site, study: { plan, options } },
    });
    const url = "/lean-lab/factory-twin/plants?project=" + id;
    await page.goto(url);
    await openModel(page, "Materials");
    await page
      .getByRole("searchbox", { name: "Search materials" })
      .fill("Top film H1-A");
    await click("Top film H1-A · Edit");
    const modal = page.getByRole("dialog", { name: "Edit material" });
    await modal
      .locator("summary")
      .filter({ hasText: "Handling & delivery" })
      .click();
    const minimum = modal.getByLabel("Minimum remainder");
    if (assisted) {
      await minimum.focus();
      await click("Form assistant");
      const helper = modal.getByRole("group", { name: "Form assistant" });
      await expect(helper.locator("option:checked")).toContainText(
        "Minimum remainder",
      );
      await helper.getByLabel("Ask AI about this field").check();
      await helper
        .getByLabel("Ask about selected field")
        .fill("Setze die Mindestrestmenge auf 700 m");
      await click("Ask assistant");
      await expect(
        helper.getByRole("button", { name: "Accept" }),
      ).toBeEnabled();
      await expect(minimum).toHaveValue("100");
      await helper.getByRole("button", { name: "Accept" }).click();
    } else await minimum.fill("700");
    await expect(minimum).toHaveValue("700");
    await modal.getByRole("button", { name: "Save", exact: true }).click();
    await expect(modal).toHaveCount(0);
    for (const action of ["Simulate", "Orders", "Order B01 · Edit"])
      await click(action);
    await summary.click();
    async function edit(label: string, message: string, value?: string) {
      const input = field(label);
      const old = await input.inputValue();
      if (assisted) {
        if (await button("Open assistant").isVisible())
          await click("Open assistant");
        await field("Include plant context").check();
        await field("Message assistant").fill(message);
        await click("Send message");
        await expect(button("Accept")).toBeEnabled();
        if (value) await expect(input).toHaveValue(old);
        else await expect(input).not.toBeChecked();
        await click("Accept");
        await click("Collapse assistant");
      } else if (!value) await input.check();
      else if (label === "Film reuse policy") await input.selectOption(value);
      else {
        await input.click();
        await input.fill(value);
        await input.press("Enter");
      }
      if (value) await expect(input).toHaveValue(value);
      else await expect(input).toBeChecked();
    }
    await edit("Use returned film", "Aktiviere Restfilm verwenden");
    await edit(
      "Film reuse policy",
      "Wähle Zeit sparen bei Restfilmstrategie",
      "economic",
    );
    await edit(
      "Film reuse policy",
      "Wähle Restrollen bevorzugen bei Restfilmstrategie",
      "prefer",
    );
    await edit("Remnant change", "Setze Restrollenwechsel auf 7 min", "7");
    await expect(
      page.getByText("Minimum remainder 700 m", { exact: false }),
    ).toBeVisible();
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(projects.get(id)!.document);
    const study = saved.study!;
    expect(study.plan.orders[1].filmReuse).toEqual({
      mode: "prefer",
      changeMinutes: 7,
    });
    expect(
      saved.site.materials!.find((m) => m.id === "h1-a-upper")!.minRest,
    ).toBe(700);
    const result = simulateWeek(saved.site, study.plan, study.options);
    expect(result.issues).toEqual([]);
    const [a, b] = result.lots;
    expect(a.tapeRuns![0].returns).toMatchObject([
      { side: "upper", status: "used", target: "B01-1-T1" },
      { side: "lower", status: "scrap" },
    ]);
    expect(b.filmRuns![0].reuse).toMatchObject({
      sourceId: "A01-1-O1-rest",
      metres: 700,
      usedM: 600,
    });
    expect(b.tapeRuns![0].remnantMinutes).toBe(7);
    await page.goto(url);
    for (const action of ["Simulate", "Replay", "Lot tracking"])
      await click(action);
    const lot = field("Select lot");
    await lot.selectOption("B01-1");
    await field("Film run").selectOption("B01-1-O1");
    await expect(trace).toContainText("Film reuse · Used");
    await expect(trace).toContainText("A01-1-O1-rest");
    await expect(trace).toContainText("600 m");
    const tape = page.getByRole("region", {
      name: "Tape production",
      exact: true,
    });
    await expect(tape).toContainText("Remnant change time");
    await expect(tape).toContainText("Scrapped");
    for (const panel of [trace, tape])
      expect(
        await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
      ).toBe(true);
    await click("Source film · A01-1-O1");
    await expect(lot).toHaveValue("A01-1");
    await click("Follow to B01-1-T1");
    await expect(lot).toHaveValue("B01-1");
    await expect(trace).toContainText("A01-1-O1-rest");
    return { study, result };
  }
  const manual = await exercise(false);
  expect(expected).toEqual([]);
  expect(await exercise(true)).toEqual(manual);
  expect(expected).toHaveLength(1);
});
