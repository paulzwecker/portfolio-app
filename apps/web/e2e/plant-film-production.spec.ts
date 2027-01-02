import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import {
  clock,
  duration,
} from "../src/app/lean-or-leave/site-builder/batch-engine";
import { chainStudy } from "../src/app/lean-or-leave/site-builder/week-resin-chain.fixture";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

test("the editor and confirmed assistant changes reproduce a stop, two resin draws and the next barrel", async ({
  page,
}) => {
  test.setTimeout(180000);
  const projects = await projectStore(page);
  const source = chainStudy();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const summary = page.locator("details.film-run-trial summary:visible");
  const trace = page.getByRole("region", {
    name: "Film production",
    exact: true,
  });
  const requests: { id: string; current: string }[][] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const { targets } = route.request().postDataJSON();
    requests.push(targets);
    await route.fulfill({
      json: {
        reply: "Review the change time.",
        questions: [],
        changes: [
          {
            id: targets[0].id,
            fields: [{ key: "value", value: "7" }],
            reason: "Allow seven minutes for a barrel change.",
            assumption: false,
          },
        ],
      },
    });
  });
  async function exercise(assisted: boolean) {
    const id = randomUUID();
    const { site, plan, options } = structuredClone(source);
    projects.set(id, {
      id,
      work_id: id,
      parent_id: null,
      kind: "work",
      name: "Film coating check",
      revision: 1,
      shared: false,
      updated_at: new Date().toISOString(),
      document: { site, study: { plan, options } },
    });
    async function edit(label: string, value: string, message: string) {
      const input = field(label);
      const old = await input.inputValue();
      if (assisted) {
        if (await button("Open assistant").isVisible())
          await click("Open assistant");
        await field("Include plant context").check();
        if (label === "Container change") {
          await input.focus();
          await click("Use field · Container change");
        }
        await field("Message assistant").fill(message);
        await click("Send message");
        await expect(button("Accept")).toBeEnabled();
        await expect(input).toHaveValue(old);
        await click("Accept");
        await click("Collapse assistant");
      } else if (message.startsWith("Wähle")) await input.selectOption(value);
      else {
        await input.click();
        await input.fill(value);
        await input.press("Enter");
      }
      await expect(input).toHaveValue(value);
    }
    const url = "/lean-lab/factory-twin/plants?project=" + id;
    await page.goto(url);
    await click("Plan");
    await page.getByText("Flow settings", { exact: true }).click();
    await edit("Technical stop", "F1", "Wähle F1 bei Technischer Stopp");
    await edit("Stop start · Day", "1", "Wähle Tue bei Stoppbeginn Tag");
    await edit(
      "Stop start · Time",
      "2280",
      "Wähle 20:00 bei Stoppbeginn Uhrzeit",
    );
    await edit("Stop duration", "20", "Setze Stillstandsdauer auf 20 min");
    await click("Simulate");
    await click("Orders");
    await click("Order A · Edit");
    await summary.click();
    await edit(
      "Extra staging time",
      "28",
      "Setze zusätzliche Bereitstellungszeit auf 28 min",
    );
    await edit(
      "Container change",
      "7",
      "Allow seven minutes to switch the drum",
    );
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(projects.get(id)!.document);
    const study = saved.study!;
    expect(study.plan.orders[0].filmTrial).toEqual({
      stagingMinutes: 28,
      changeMinutes: 7,
    });
    expect(study.options).toMatchObject({
      outageAsset: "F1",
      outageStart: 2280,
      outageMinutes: 20,
    });
    const result = simulateWeek(saved.site, study.plan, study.options);
    expect(result.issues).toEqual([]);
    const [lot] = result.lots;
    const [run, , next] = lot.filmRuns!;
    expect(run.finished).toBe(2325);
    await page.goto(url);
    for (const action of ["Simulate", "Replay", "Lot tracking"])
      await click(action);
    await expect(trace).toContainText("m² produced · Released " + clock(2325));
    const metrics = trace.locator(".film-run-metrics dd");
    await expect(metrics).toHaveText([
      ...[2250, 2250, 2265, 2315, 2325].map(clock),
      "40 of 40 kg",
      "15 min",
      "30 min",
      "0 · 0 min",
      "10 min",
      "20 min",
      duration(lot.expires! - 2325),
    ]);
    await trace.locator("details.film-run-details summary").click();
    const inputs = trace.getByRole("list", { name: "Film inputs" });
    await expect(inputs).toContainText("Backing paper");
    await expect(inputs).toContainText("Roll core");
    await expect(
      trace.getByRole("list", { name: "Film interruptions" }),
    ).toContainText("Technical stop · 20 min");
    const rows = trace
      .getByRole("list", { name: "Resin draws" })
      .getByRole("listitem");
    await expect(rows).toHaveCount(2);
    for (const [i, draw] of run.draws.entries()) {
      await expect(rows.nth(i)).toContainText("A-1-LE1 · Container 1");
      await expect(rows.nth(i)).toContainText(
        clock(draw.start) + " – " + clock(draw.end),
      );
      await expect(rows.nth(i)).toContainText("20 kg drawn");
      await expect(rows.nth(i)).toContainText(
        (i ? 40 : 60) + " kg left in container",
      );
    }
    expect(
      await trace.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    ).toBe(true);
    await field("Film run").selectOption(next.id);
    await expect(metrics.nth(8)).toHaveText("1 · 7 min");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("A-1-LE1 · Container 2");
    await click("Plan");
    if (!(await field("Technical stop").isVisible()))
      await page.getByText("Flow settings", { exact: true }).click();
    await edit("Technical stop", "", "Wähle No outage bei Technischer Stopp");
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const baseline = normalizeDocument(projects.get(id)!.document);
    const reference = simulateWeek(
      baseline.site,
      baseline.study!.plan,
      baseline.study!.options,
    );
    expect(reference.lots[0].filmRuns![0]).toMatchObject({
      usedKg: 40,
      finished: 2305,
      draws: [{ kg: 40, leftKg: 40 }],
    });
    await page.goto(url);
    for (const action of ["Simulate", "Replay", "Lot tracking"])
      await click(action);
    await expect(metrics.nth(4)).toHaveText(clock(2305));
    await expect(metrics.nth(10)).toHaveText("0 min");
    await expect(metrics.last()).toHaveText(duration(lot.expires! - 2305));
    await summary.click();
    await click("Reset film trial");
    await expect(field("Extra staging time")).toHaveValue("0");
    await expect(field("Container change")).toHaveValue("0");
    return { study, result, reference };
  }
  const manual = await exercise(false);
  expect(requests).toEqual([]);
  expect(await exercise(true)).toEqual(manual);
  expect(requests).toEqual([
    [
      expect.objectContaining({
        id: expect.stringMatching(/^control:C/),
        current: "0",
      }),
    ],
  ]);
});
