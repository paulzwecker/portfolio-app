import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";
import { plantFixture } from "./plant-projects";

test("the same forklift and staffed early shift reach a reopened plan from People and reviewed chat", async ({
  page,
}) => {
  test.setTimeout(135_000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const area = (name: string) =>
    page
      .getByRole("navigation", { name: "Plant areas" })
      .getByRole("button", { name, exact: true })
      .click();
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const ids = route
      .request()
      .postDataJSON()
      .targets.map((t: { id: string }) => t.id);
    expect(ids).toEqual(
      expect.arrayContaining(["vehicle:lift", "create:warehouse:1"]),
    );
    await route.fulfill({
      json: {
        reply: "Review the forklift and the additional early-shift driver.",
        questions: [],
        changes: [
          {
            id: "vehicle:lift",
            fields: [{ key: "status", value: "available" }],
            reason: "Maintenance finished",
            assumption: false,
          },
          {
            id: "create:warehouse:1",
            fields: [
              { key: "shift", value: "early" },
              { key: "skills", value: "vehicle:lift" },
              { key: "assignment", value: "vehicle:lift" },
            ],
            reason: "Additional qualified driver",
            assumption: false,
          },
        ],
      },
    });
  });
  async function run(assisted: boolean) {
    await page.goto("/lean-lab/factory-twin/plants");
    await page.getByRole("button", { name: /^Explore example/ }).click();
    await page
      .getByLabel("Plant name", { exact: true })
      .fill((assisted ? "Reviewed" : "Direct") + " shift" + suffix);
    await click("Create copy");
    await page.waitForURL(/\?project=/);
    const id = new URL(page.url()).searchParams.get("project")!;
    await area("Plan");
    const summary = page.locator(".ft-resources:visible summary");
    await expect(summary).toContainText("2 × 4 slots · People");
    await openModel(page, "People");
    await click("Transport vehicles");
    const status = page.getByLabel("Status · Forklift 01", { exact: true });
    if (assisted) {
      await click("Open assistant");
      await page.getByLabel("Include plant context").check();
      await page
        .getByLabel("Message assistant")
        .fill(
          "Return Forklift 01 to service. Add and assign a qualified early shift driver to it.",
        );
      await click("Send message");
      await click("Review changes");
      await expect(button("Accept all")).toBeEnabled();
      await expect(status).toHaveValue("maintenance");
      await click("Accept all");
      await click("Collapse assistant");
    } else {
      await status.selectOption("available");
      await click("Warehouse");
      await click("Add person");
      await click("W007 · Forklift 01 · Empty");
      await click("W007 · Forklift 01 · In training");
      await click("W007 · Forklift 01 · Qualified");
      await click("Save");
    }
    await click("Warehouse");
    await expect(button("W007 · Forklift 01 · Assigned")).toBeVisible();
    await area("Plan");
    await expect(summary).toContainText("3 × 1 slot · People");
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const { site, study } = (await read(id)).document;
    expect(study?.options).toMatchObject({
      plantFleet: true,
      vehicles: 3,
      vehicleSlots: 1,
    });
    await page.goto("/lean-lab/factory-twin/plants?project=" + id);
    await openModel(page, "People");
    await click("Warehouse");
    await expect(button("W007 · Forklift 01 · Assigned")).toBeVisible();
    await area("Simulate");
    await expect(summary).toContainText("3 × 1 slot · People");
    await summary.click();
    await expect(page.locator(".ft-resources:visible")).toContainText(
      "Late 2/3, Night 2/3",
    );
    await expect(page.locator(".ft-resources:visible")).not.toContainText(
      "Early 2/3",
    );
    return { fleet: site.vehicles, team: site.teams?.Warehouse };
  }
  const manual = await run(false);
  expect(await run(true)).toEqual(manual);
});

test("only the chosen open editor field can be changed and a manual correction wins", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button("Copy example plant").click();
  await button("Create copy").click();
  await page
    .getByRole("navigation", { name: "Plant areas" })
    .getByRole("button", { name: "Plan", exact: true })
    .click();
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await button("Schedule").click();
  await page.getByText("Flow settings", { exact: true }).click();
  const field = page.getByLabel("Vehicles", { exact: true });
  await expect(field).toHaveValue("2");
  const request = async () => {
    await field.focus();
    await button("Use field · Vehicles").click();
    await page.getByLabel("Message assistant").fill("Set field to 4");
    await button("Send message").click();
    await expect(button("Accept")).toBeEnabled();
  };
  await request();
  await expect(field).toHaveValue("2");
  await field.fill("3");
  await field.press("Enter");
  await expect(button("Accept")).toBeDisabled();
  await button("Decline").click();
  await expect(field).toHaveValue("3");
  await request();
  await button("Accept").click();
  await expect(field).toHaveValue("4");
  await expect(button("Accept")).toHaveCount(0);
  await expect(
    page.getByLabel("Slots per vehicle", { exact: true }),
  ).toHaveValue("4");
});

test("a private recipe draft accepts a reviewed name without sharing its previous text or saving the recipe", async ({
  page,
}) => {
  const { suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = page.getByLabel("Recipe name", { exact: true });
  const captured: { id: string; current: string }[][] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const { targets } = route.request().postDataJSON();
    captured.push(targets);
    await route.fulfill({
      json: {
        reply: "Review the selected input.",
        questions: [],
        changes: [
          {
            id: targets[0].id,
            fields: [{ key: "value", value: "Blend B" }],
            reason: "Use the requested recipe name.",
            assumption: false,
          },
        ],
      },
    });
  });
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page
    .getByLabel("Plant name", { exact: true })
    .fill("Field review" + suffix);
  await button("Create plant").click();
  await page.waitForURL(/\?project=/);
  await openModel(page, "Equipment editor");
  await button("New mixer recipe").click();
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page.getByLabel("Include plant context").check();
  await field.fill("Private draft A");
  await button("Use field · Recipe name").click();
  await page.getByLabel("Message assistant").fill("Set field to Blend B");
  await button("Send message").click();
  await expect(button("Accept")).toBeEnabled();
  expect(captured[0]).toHaveLength(1);
  expect(captured[0][0]).toMatchObject({
    id: expect.stringMatching(/^control:C/),
    current: "Hidden",
  });
  expect(JSON.stringify(captured[0])).not.toContain("Private draft A");
  await expect(field).toHaveValue("Private draft A");
  await button("Accept").click();
  await expect(field).toHaveValue("Blend B");
  await expect(button("Next · Procedure")).toBeVisible();
});
