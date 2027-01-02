import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import { clock } from "../src/app/lean-or-leave/site-builder/batch-engine";
import { baselineV7Study } from "../src/app/lean-or-leave/site-builder/baseline-v7";
import { weekRoutes } from "../src/app/lean-or-leave/site-builder/week-routes";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

test("individual film rolls travel before release via the freezer and direct, with or without the assistant", async ({
  page,
}) => {
  test.setTimeout(180000);
  const projects = await projectStore(page);
  const source = baselineV7Study();
  const [order] = source.plan.orders;
  source.plan.orders = [order];
  order.batches = 1;
  order.target = 3000;
  order.bookings = [{ assetId: "T2", batch: 1, step: "T1", at: 4150 }];
  const route = weekRoutes(source.site).routes.find(
    (r) => r.id === order.routeId,
  )!;
  route.upperMaterial.inspection!.measurement = 150;
  route.lowerMaterial.inspection!.measurement = 120;
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const summary = page.locator("details.film-run-trial summary:visible");
  const trace = page.getByRole("region", {
    name: "Film roll handover",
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
          reply: "Review the direct transfer window.",
          questions: [],
          changes: [
            {
              id: targets[0].id,
              fields: [{ key: "value", value: "60" }],
              reason: "Allow one hour of waiting at the tape line.",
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
        if (label === "Direct transfer window") {
          await input.focus();
          await click("Use field · Direct transfer window");
        }
        await field("Message assistant").fill(message);
        await click("Send message");
        await expect(button("Accept")).toBeEnabled();
        if (value) await expect(input).toHaveValue(old);
        else await expect(input).not.toBeChecked();
        await click("Accept");
        await click("Collapse assistant");
      } else if (!value) await input.check();
      else {
        await input.click();
        await input.fill(value);
        await input.press("Enter");
      }
      if (value) await expect(input).toHaveValue(value);
      else await expect(input).toBeChecked();
    }
    await edit(
      "Track individual film rolls",
      "Aktiviere Einzelrollen verfolgen",
    );
    await edit(
      "Film metres per day",
      "Setze Filmmeter pro Tag auf 24000",
      "24000",
    );
    await edit("Top and bottom film", "Setze Filmlänge auf 1500 m", "1500");
    await edit("Wrap roll", "Setze Rolle verpacken auf 5 min", "5");
    await edit("Label roll", "Setze Rolle kennzeichnen auf 2 min", "2");
    await edit(
      "Direct transfer window",
      "Keep it near the tape line for at most one hour",
      "60",
    );
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(projects.get(id)!.document);
    const study = saved.study!;
    expect(study.plan.orders[0]).toMatchObject({
      filmM: 1500,
      bookings: order.bookings,
      filmRolls: {
        dailyM: 24000,
        packMinutes: 5,
        labelMinutes: 2,
        directMinutes: 60,
      },
    });
    const result = simulateWeek(saved.site, study.plan, study.options);
    expect(result.issues).toEqual([]);
    const [lot] = result.lots;
    expect(lot.filmRuns).toHaveLength(4);
    expect(lot.usedKg).toBe(187.5);
    await page.goto(url);
    for (const action of ["Simulate", "Replay", "Lot tracking"])
      await click(action);
    for (const [index, destination] of [
      [0, "Via freezer"],
      [2, "Direct to tape"],
    ] as const) {
      const film = lot.filmRuns![index];
      const roll = film.roll!;
      const item = lot.items.find((i) => i.id === film.id)!;
      await field("Film run").selectOption(film.id);
      if (index === 0) expect(item.frozen!).toBeLessThan(item.release!);
      else expect(item.available!).toBeLessThan(item.release!);
      await expect(trace).toContainText("4 of 4 rolls wound");
      await expect(trace.locator(".film-roll-milestones dd")).toHaveText([
        ...[
          roll.wound,
          roll.wrapped,
          roll.labelled,
          roll.sampled,
          item.release,
        ].map((v) => clock(v!)),
        destination,
        clock(roll.demandAt!),
        item.frozen === undefined ? "–" : clock(item.frozen),
        item.exit === undefined ? "–" : clock(item.exit),
        clock(item.available!),
        clock(Math.max(item.release!, item.available!)),
      ]);
      expect(
        await trace.evaluate(
          (node) => node.scrollWidth <= node.clientWidth + 1,
        ),
      ).toBe(true);
    }
    await summary.click();
    await expect(field("Track individual film rolls")).toBeChecked();
    await field("Track individual film rolls").uncheck();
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
