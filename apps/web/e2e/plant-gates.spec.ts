import { expect, test } from "@playwright/test";
import { plantFixture } from "./plant-projects";
import { parseProject } from "../src/app/lean-or-leave/site-builder/storage";

test.use({ hasTouch: true });

test("draw, drag and edit room gates independently of the room", async ({
  page,
}) => {
  test.setTimeout(80000);
  const { read, suffix } = await plantFixture(page);
  const name = "Room gates" + suffix;
  const click = (label: string) =>
    page.getByRole("button", { name: label, exact: true }).click();
  const field = (label: string) => page.getByLabel(label, { exact: true });
  async function enter(label: string, value: string) {
    await field(label).fill(value);
    await field(label).press("Enter");
    await expect(field(label)).toHaveValue(value);
  }
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await field("Plant name").fill(name);
  await click("Create plant");
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await click("Collapse assistant");
  await page
    .getByRole("complementary", { name: "Map objects" })
    .getByRole("button", { name: "Building", exact: true })
    .click();
  await click("Place at centre");
  await click("Add room");

  const group = page.locator(".sbi-group summary").filter({ hasText: "Gates" });
  await group.click();
  await click("Draw gate");
  const rect = page.locator('.sb-asset[aria-label*="RT1"] rect').first();
  const box = (await rect.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y);
  await expect(field("Wall")).toHaveValue("N");
  await enter("Gate name", "Receiving");
  await enter("Gate width", "2.5");
  await enter("Centre position", "5");
  const gates = page.locator("[data-gate-id]");
  await expect(gates).toHaveCount(1);

  const first = (await gates.boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width, box.y + box.height / 2, {
    steps: 10,
  });
  await page.mouse.up();
  await expect(field("Wall")).toHaveValue("E");
  await expect(field("Gate width")).toHaveValue("2.5");
  expect(await rect.boundingBox()).toEqual(box);
  await click("Add gate");
  await expect(gates).toHaveCount(2);
  await click("Remove gate");
  await expect(gates).toHaveCount(1);
  await group.click();
  await gates.click();
  await expect(field("Gate name")).toHaveValue("Receiving");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.getByLabel("Search plants").fill(name);
  await page.getByRole("link", { name: new RegExp(name + " Plant") }).click();
  await expect(gates).toHaveCount(1);
  const site = parseProject(JSON.stringify((await read(id)).document.site));
  expect(site.assets.find((a) => a.kind === "room")?.gates).toMatchObject([
    { name: "Receiving", side: "E", widthM: 2.5 },
  ]);
});
