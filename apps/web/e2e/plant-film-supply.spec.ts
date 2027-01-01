import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import {
  clock,
  duration,
} from "../src/app/lean-or-leave/site-builder/batch-engine";
import { chainStudy } from "../src/app/lean-or-leave/site-builder/week-resin-chain.fixture";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { bookingSteps } from "../src/app/lean-or-leave/site-builder/week-bookings";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";
import { weekRoutes } from "../src/app/lean-or-leave/site-builder/week-routes";
import type { WeekStudy } from "../src/app/lean-or-leave/site-builder/week-study";

test("the order editor and assistant reproduce a late pallet delivery, a hold and a reset", async ({
  page,
}) => {
  test.setTimeout(150000);
  const projects = await projectStore(page);
  const { site, plan, options }: WeekStudy = chainStudy();
  const [route] = weekRoutes(site).routes;
  const [order] = plan.orders;
  order.bookings = bookingSteps(order, route, 1)
    .filter((s) => s.assetId === route.upper.film.id)
    .map(({ assetId, step }) => ({ assetId, step, batch: 1, at: 4000 }));
  options.thawSlots = 2;
  options.travelTimes = [{ from: "RT", to: "F1", minutes: 13 }];
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const trace = page.getByRole("region", { name: "Film supply", exact: true });
  const list = trace.getByRole("list", { name: "Resin pallets", exact: true });
  const summary = page.locator("details.resin-supply-trial summary:visible");
  const requests: { id: string; current: string }[][] = [];
  await page.route(
    "**/api/lean-or-leave/assistant/chat",
    async (intercepted) => {
      const { targets } = intercepted.request().postDataJSON();
      requests.push(targets);
      await intercepted.fulfill({
        json: {
          reply: "Review the delay.",
          questions: [],
          changes: [
            {
              id: targets[0].id,
              fields: [{ key: "value", value: "180" }],
              reason: "Simulate a three-hour pickup delay.",
              assumption: false,
            },
          ],
        },
      });
    },
  );
  async function edit(label: string, value: string, assisted: boolean) {
    const input = field(label);
    if (assisted) {
      if (await button("Open assistant").isVisible())
        await click("Open assistant");
      await field("Include plant context").check();
      const selected = label === "Pickup delay";
      if (selected) {
        await input.focus();
        await click("Use field · Pickup delay");
      }
      await field("Message assistant").fill(
        selected
          ? "Simulate a pickup three hours late"
          : "Setze frühere Auslagerung auf 60 min",
      );
      await click("Send message");
      await expect(button("Accept")).toBeEnabled();
      await expect(input).toHaveValue("0");
      await click("Accept");
      await click("Collapse assistant");
    } else {
      await input.click();
      await input.fill(value);
      await expect(input).toHaveValue(value);
      await input.press("Enter");
    }
    await expect(input).toHaveValue(value);
  }
  async function exercise(assisted: boolean) {
    const id = randomUUID();
    projects.set(id, {
      id,
      work_id: id,
      parent_id: null,
      kind: "work",
      name: "Film supply check",
      revision: 1,
      shared: false,
      updated_at: new Date().toISOString(),
      document: { site, study: { plan, options } },
    });
    const url = "/lean-lab/factory-twin/plants?project=" + id;
    await page.goto(url);
    await click("Simulate");
    await click("Orders");
    await click("Order A · Edit");
    await summary.click();
    await edit("Earlier withdrawal", "60", assisted);
    await edit("Pickup delay", "180", assisted);
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(projects.get(id)!.document);
    const study = saved.study!;
    expect(study.plan.orders[0].resinSupply).toEqual({
      advanceMinutes: 60,
      delayMinutes: 180,
    });
    const result = simulateWeek(saved.site, study.plan, study.options);
    expect(result.issues).toEqual([]);
    const [lot] = result.lots;
    expect(lot.supply!.target).toBe(4000);
    expect(lot.ready).toBe(4075);
    expect(lot.filmStart).toBe(lot.ready);
    await page.goto(url);
    await click("Simulate");
    await click("Replay");
    await click("Lot tracking");
    await expect(trace).toContainText("4 of 4 pallets at the line");
    await expect(trace.locator(":scope > dl dd")).toHaveText(
      [
        4000,
        lot.supply!.planned!,
        lot.labEnd!,
        lot.supply!.coldReady!,
        lot.supply!.requested!,
        lot.ready!,
        lot.filmStart!,
      ].map(clock),
    );
    await expect(trace).toContainText("1 h 15 min after the booking");
    const pallets = list.getByRole("listitem");
    await expect(pallets).toHaveCount(4);
    for (const [i, unit] of lot.units.entries()) {
      const row = pallets.nth(i);
      await expect(row).toContainText(unit.id + " · " + unit.kg + " kg");
      await expect(row).toContainText(clock(unit.exit!));
      await expect(row).toContainText(clock(unit.atFilm!));
      const remaining =
        route.upper.material.outtime! * 60 -
        (unit.frozen! - lot.batchEnd!) -
        (lot.filmStart! - unit.exit!);
      await expect(row).toContainText(
        "Outtime left at film start · " + duration(remaining),
      );
    }
    expect(
      await trace.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    ).toBe(true);
    await summary.click();
    await expect(field("Pickup delay")).toHaveValue("180");
    await click("Reset film supply trial");
    await expect(field("Earlier withdrawal")).toHaveValue("0");
    await expect(field("Pickup delay")).toHaveValue("0");
    await page.locator("details.resin-review summary:visible").click();
    await field("After resin inspection").selectOption("hold");
    await expect(trace).toContainText("Quality hold stops withdrawal");
    await expect(trace).toContainText("0 of 4 pallets at the line");
    await expect(trace.locator(":scope > dl dd").last()).toHaveText("–");
    return { study, result };
  }
  const manual = await exercise(false);
  expect(requests).toEqual([]);
  const assisted = await exercise(true);
  expect(requests).toEqual([
    [
      expect.objectContaining({
        id: expect.stringMatching(/^control:C/),
        current: "0",
      }),
    ],
  ]);
  expect(assisted).toEqual(manual);
});

test("a classic route switches to pallet supply on approval and keeps frozen orders read-only", async ({
  page,
}) => {
  const projects = await projectStore(page);
  const { site, plan, options }: WeekStudy = chainStudy();
  const [route] = weekRoutes(site).routes;
  delete route.upper.mixer.recipes![0].filling;
  const id = randomUUID();
  projects.set(id, {
    id,
    work_id: id,
    parent_id: null,
    kind: "work",
    name: "Classic supply check",
    revision: 1,
    shared: false,
    updated_at: new Date().toISOString(),
    document: { site, study: { plan, options } },
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const supply = page.getByRole("checkbox", {
    name: "Use pallet supply",
    exact: true,
  });
  const trace = page.getByRole("region", { name: "Film supply", exact: true });
  async function open() {
    await page.goto("/lean-lab/factory-twin/plants?project=" + id);
    for (const action of ["Simulate", "Replay", "Lot tracking"])
      await button(action).click();
    await page.locator("details.resin-supply-trial summary:visible").click();
  }
  await open();
  await expect(supply).not.toBeChecked();
  await expect(trace).toHaveCount(0);
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await field("Include plant context").check();
  await field("Message assistant").fill(
    "Aktiviere die palettenweise Bereitstellung",
  );
  await button("Send message").click();
  await expect(button("Accept")).toBeEnabled();
  await expect(supply).not.toBeChecked();
  await button("Accept").click();
  await button("Collapse assistant").click();
  await expect(supply).toBeChecked();
  await expect(trace).toContainText("5 of 5 pallets at the line");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  const saved = projects.get(id)!.document.study!.plan;
  expect(saved.orders[0].resinSupply).toEqual({
    advanceMinutes: 0,
    delayMinutes: 0,
  });
  saved.orders[0].filmTrial = { stagingMinutes: 28, changeMinutes: 7 };
  saved.frozen = true;
  await open();
  await expect(supply).toBeChecked();
  await expect(supply).toBeDisabled();
  await expect(field("Pickup delay")).toBeDisabled();
  await expect(button("Reset film supply trial")).toBeDisabled();
  await page.locator("details.film-run-trial summary:visible").click();
  await expect(field("Extra staging time")).toHaveValue("28");
  await expect(field("Extra staging time")).toBeDisabled();
  await expect(field("Container change")).toBeDisabled();
  await expect(button("Reset film trial")).toBeDisabled();
});
