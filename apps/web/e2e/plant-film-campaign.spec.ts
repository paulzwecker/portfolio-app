import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import { clock } from "../src/app/lean-or-leave/site-builder/batch-engine";
import { baselineV7Study } from "../src/app/lean-or-leave/site-builder/baseline-v7";

import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

test("plan adaptive film sets in the editor and assistant and replay physical tape rolls", async ({
  page,
}) => {
  test.setTimeout(180000);
  const projects = await projectStore(page);
  const source = baselineV7Study();
  const [order] = source.plan.orders;
  source.plan.orders = [order];
  order.batches = 1;
  delete order.target;
  delete order.tolerance;
  order.filmM = 1000;
  order.filmRolls = {
    dailyM: 24000,
    packMinutes: 5,
    labelMinutes: 2,
    directMinutes: 360,
  };
  for (const paper of source.site.materials ?? [])
    if (paper.id.startsWith("paper")) paper.quantity = 6000;
  order.bookings = Array.from({ length: 4 }, (_, i) => ({
    assetId: "T2",
    batch: 1,
    step: "T" + (i + 1),
    at: 2100 + i * 80,
  }));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const summary = page.locator("details.film-run-trial summary:visible");
  const trace = page.getByRole("region", {
    name: "Film campaign",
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
          reply: "Review the roll change.",
          questions: [],
          changes: [
            {
              id: targets[0].id,
              fields: [{ key: "value", value: "5" }],
              reason: "Allow five minutes per change.",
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
    for (const action of ["Simulate", "Orders", "Order A01 · Edit"])
      await click(action);
    await summary.click();
    async function edit(label: string, message: string, value?: string) {
      const input = field(label);
      const old = await input.inputValue();
      if (assisted) {
        if (await button("Open assistant").isVisible())
          await click("Open assistant");
        await field("Include plant context").check();
        if (label === "Tape roll change") {
          await input.focus();
          await click("Use field · Tape roll change");
        }
        await field("Message assistant").fill(message);
        await click("Send message");
        await expect(button("Accept")).toBeEnabled();
        if (value) await expect(input).toHaveValue(old);
        else await expect(input).not.toBeChecked();
        await click("Accept");
        await click("Collapse assistant");
      } else if (!value) await input.check();
      else if (label === "Film sequence") await input.selectOption(value);
      else {
        await input.click();
        await input.fill(value);
        await input.press("Enter");
      }
      if (value) await expect(input).toHaveValue(value);
      else await expect(input).toBeChecked();
    }
    await edit("Plan film campaigns", "Aktiviere Filmkampagnen planen");
    await edit(
      "Film sequence",
      "Wähle Adaptive Sätze bei Filmreihenfolge",
      "adaptive",
    );
    await edit("Films per set", "Setze Filme pro Satz auf 4", "4");
    await edit(
      "Minimum tape lead",
      "Setze Mindestvorsprung zur Tapeline auf 45 min",
      "45",
    );
    await edit(
      "Allow different resin batches",
      "Aktiviere Unterschiedliche Harzchargen erlauben",
    );
    await edit("Tape roll change", "Change tape rolls in five minutes", "5");
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(projects.get(id)!.document);
    const study = saved.study!;
    expect(study.plan.orders[0]).toMatchObject({
      filmM: 1000,
      bookings: order.bookings,
      filmCampaign: {
        mode: "adaptive",
        setSize: 4,
        minLeadMinutes: 45,
        crossBatch: true,
        rollChangeMinutes: 5,
      },
    });
    const result = simulateWeek(saved.site, study.plan, study.options);
    expect(result.issues).toEqual([]);
    const [lot] = result.lots;
    expect(lot.tapeRuns).toHaveLength(4);
    expect(result.paperChanges).toBe(3);
    await page.goto(url);
    for (const action of ["Simulate", "Replay", "Lot tracking"])
      await click(action);
    await field("Film run").selectOption("A01-1-O1");
    await expect(trace).toContainText(
      "Paper switches · 3 · Paper roll changes · 3",
    );
    await expect(trace.getByRole("button")).toHaveText([
      "Top A01-1-O1",
      "Top A01-1-O2",
      "Top A01-1-O3",
      "Bottom A01-1-U1",
      "Bottom A01-1-U2",
      "Bottom A01-1-U3",
      "Top A01-1-O4",
      "Bottom A01-1-U4",
    ]);
    const tape = page.getByRole("region", {
      name: "Tape production",
      exact: true,
    });
    await expect(tape).toContainText("2 of 2 rolls wound");
    const balance = tape.getByRole("table", { name: "Tape input balance" });
    await expect(balance).toContainText("A01-1-O1");
    await expect(balance).toContainText("A01-1-U1");
    const rolls = tape.getByRole("list", { name: "Wound tape rolls" });
    for (const at of lot.tapeRuns![0].wound)
      await expect(rolls).toContainText(clock(at));
    await trace.getByRole("button", { name: "Top A01-1-O4" }).click();
    await expect(balance).toContainText("A01-1-O4");
    for (const panel of [trace, tape])
      expect(
        await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
      ).toBe(true);
    await summary.click();
    await expect(field("Plan film campaigns")).toBeChecked();
    await field("Plan film campaigns").uncheck();
    await expect(trace).toHaveCount(0);
    return { study, result };
  }
  const manual = await exercise(false);
  expect(expected).toEqual([]);
  expect(await exercise(true)).toEqual(manual);
  expect(expected).toEqual([
    [
      expect.objectContaining({
        id: expect.stringMatching(/^control:C/),
        current: "0",
      }),
    ],
  ]);
});
