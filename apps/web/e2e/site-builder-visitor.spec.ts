import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";
import { emptySite } from "../src/app/lean-or-leave/site-builder/example";

test("the public plant only reads the published snapshot, even in a browser with an owner draft", async ({
  page,
}) => {
  const calls: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/lean-or-leave/**", (route) => {
    const request = route.request();
    if (
      request.method() === "GET" &&
      new URL(request.url()).pathname ===
        "/api/lean-or-leave/factory-twin/public"
    ) {
      return route.continue();
    }
    calls.push(request.method() + " " + request.url());
    return route.abort();
  });
  const key = "lean-or-leave.builder.v1";
  const owner = JSON.stringify({ ...emptySite(), name: "Private draft" });
  await page.goto("/lean-lab");
  await page.evaluate(
    ([key, data]) => localStorage.setItem(key, data),
    [key, owner],
  );
  // Fail on reads as well as writes, even when the editor catches a storage error.
  page.on("console", (msg) => {
    if (msg.text().startsWith("private access:")) calls.push(msg.text());
  });
  await page.addInitScript((key) => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (name === key) console.warn("private access: draft");
      return get.call(this, name);
    };
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, version) {
      if (name === "lean-or-leave.plans.v1")
        console.warn("private access: plans");
      return open.call(this, name, version);
    };
  }, key);
  await page.goto("/lean-or-leave/beispiel");
  await expect(page).toHaveURL(/\/lean-lab\/factory-twin\/plant$/);
  await expect(
    page.getByRole("link", { name: "Back to Factory Twin" }),
  ).toHaveAttribute("href", "/lean-lab/factory-twin");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const name = page.getByLabel("Plant name", { exact: true });
  const open = page.getByTitle("Edit plant dimensions");
  const checkPublic = async () => {
    await expect(
      page.getByRole("strong").filter({ hasText: "Guest" }),
    ).toBeVisible();
    for (const action of [
      "Save draft",
      "Publish",
      "Version history",
      "Project",
      "Plants and variants",
      "Plant data",
      "Local floor plan",
      "Save a copy of the experiment",
    ])
      await expect(button(action)).toHaveCount(0);
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Private draft");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(await page.evaluate((k) => localStorage[k], key)).toBe(owner);
    expect(calls).toEqual([]);
    expect(errors).toEqual([]);
  };
  await expect(page.locator('[data-asset="p1"]')).toBeVisible();
  await checkPublic();
  await open.click();
  const original = await name.inputValue();
  expect(original).toBe("The Plant");
  await name.fill("Visitor");
  await name.press("Enter");
  await button("Undo").click();
  await expect(name).toHaveValue(original);
  await button("Redo").click();
  await expect(name).toHaveValue("Visitor");
  await button("Simulate").click();
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toBeVisible();
  const result = page.getByRole("region", { name: "Weekly results" });
  await expect(result).toContainText("64,000 m²");
  await expect(result).toContainText("5,000 kg");
  await expect(result).toContainText("21 / 25");
  await button("Compare").click();
  await button("Custom experiment").click();
  await button("B · Production 24/7").click();
  await expect(result).toContainText("64,000 m²");
  await expect(result).toContainText("22 / 25");
  await button("Test 24/7 lab").click();
  await expect(result).toContainText("72,000 m²");
  await expect(result).toContainText("24 / 25");
  await expect(page.getByLabel("Logistics 24/7")).not.toBeChecked();
  await button("C · Plant 24/7").click();
  await checkPublic();
  await button("Reset plant").click();
  await button("Confirm").click();
  await expect(button("Undo")).toBeDisabled();
  await expect(button("Redo")).toBeDisabled();
  await page.keyboard.press("Control+z");
  await open.click();
  await expect(name).toHaveValue(original);
  await name.fill("Only in this tab");
  await name.press("Enter");
  await page.goto(
    "/lean-lab/factory-twin/plant?projekt=56aa3cb5-e303-4053-ad39-b669f9b88758",
  );
  await open.click();
  await expect(name).toHaveValue(original);
  await checkPublic();
});

test("visitors can inspect the slow coating grade, edit its rate and follow a direct sale", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#campus");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByLabel("Fit building").selectOption("p3");
  await expect(page.locator('[data-asset="F1"]')).toBeVisible();
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("F1");
  else await button("F1").click();
  await page
    .getByLabel("Recipe for")
    .selectOption(JSON.stringify(["h3-b-c", "upper"]));
  await page.getByRole("tab", { name: "Procedure", exact: true }).click();
  const rate = page.getByLabel("Web speed", { exact: true });
  await expect(rate).toHaveValue("10");
  await rate.fill("20");
  await rate.press("Enter");
  await expect(page.getByText(/50 min of production/)).toBeVisible();
  await button("Simulate").click();
  await button("Replay").click();
  await button("Lot tracking").click();
  await page.getByLabel("Select lot").selectOption("A03-1");
  await expect(page.locator(".wtrace")).toContainText("Direct sale");
  await expect(page.getByLabel("Select output")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("NaN");
});
