import { test, expect } from "@playwright/test";
import { plantFixture } from "./plant-projects";
import { openModel } from "./plant-navigation";

test("the recipe sheet and manual entry retain the same material IDs, quantities and procedure after reopening", async ({
  page,
}) => {
  test.setTimeout(110_000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const choose = (name: string, label: string) =>
    page.getByRole("combobox", { name, exact: true }).selectOption({ label });
  const row = (name: string) =>
    page.getByRole("button", { name: new RegExp(name + ".*30 min") });
  async function reopen() {
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL(/\/plants$/);
    await page.goto("/lean-lab/factory-twin/plants?project=" + id);
    await openModel(page, "Equipment editor");
  }
  let calls = 0;
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    calls++;
    const data = route.request().postDataJSON();
    expect(data).toMatchObject({
      context: "Recipe sheet transcription",
      history: [],
      targets: [],
    });
    expect(JSON.stringify(data)).not.toContain("Private hardener");
    await route.fulfill({
      json: {
        reply:
          "recipe\tReviewed blend\noutput\tResin B\ninput\tBase\t90\tkg\ninput\t?\t10\tkg\nphase\tMix\t30",
        changes: [],
        questions: [],
      },
    });
  });
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /^Create new plant/ }).click();
  await field("Plant name").fill("Sheet review" + suffix);
  await button("Create plant").click();
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await openModel(page, "Materials");
  for (const name of ["Resin B", "Base", "Private hardener"]) {
    await button("Add material").click();
    await field("Material name").fill(name);
    await field("Container").fill("Drum");
    await button("Save").click();
  }
  await openModel(page, "Equipment editor");
  await button("New mixer recipe").click();
  await field("Recipe name").fill("Manual blend");
  await choose("Output material", "Resin B · kg");
  for (const [label, value] of [
    ["Base", "90"],
    ["Private hardener", "10"],
  ]) {
    await choose("Add from materials", label + " · kg");
    await field("Quantity " + label).fill(value);
    await field("Quantity " + label).press("Enter");
  }
  await button("Next · Procedure").click();
  await choose("Phase template", "Mix");
  await field("New phase minutes").fill("30");
  await button("Add phase").click();
  await button("Create recipe").click();
  await expect(row("Manual blend")).toBeVisible();
  await reopen();

  await button("New mixer recipe").click();
  await button("Recipe sheet").click();
  await field("Recipe sheet text").fill(
    "Resin B. Mix 90 kg Base with 10 kg of an unlabelled ingredient for 30 min.",
  );
  expect(calls).toBe(0);
  await button("Send sheet to assistant").click();
  await expect(button("Use draft")).toBeDisabled();
  await expect(page.getByText(/Match 1 more material/)).toBeVisible();
  await choose("Input 2 · ?", "Private hardener · kg");
  await button("Use draft").click();
  await expect(field("Quantity Private hardener")).toHaveValue("10");
  expect((await read(id)).document.site.products).toHaveLength(1);
  await button("Create recipe").click();
  await expect(row("Reviewed blend")).toBeVisible();
  await reopen();
  await expect(row("Reviewed blend")).toBeVisible();
  await expect(row("Manual blend")).toBeVisible();
  const site = (await read(id)).document.site;
  const [manual, assisted] = site.products.map((p) => p.steps[0]);
  expect(assisted.inputs).toEqual(manual.inputs);
  expect(assisted.inputs.map((i) => i.materialId)).toEqual(
    ["Base", "Private hardener"].map(
      (name) => site.materials?.find((m) => m.name === name)!.id,
    ),
  );
  expect(assisted.outputMaterialId).toBe(manual.outputMaterialId);
  expect(assisted.phases).toEqual(manual.phases);
  expect(site.materials).toHaveLength(3);
  expect(calls).toBe(1);
});

test("leaving the sheet field keeps the local review button under the pointer", async ({
  page,
  isMobile,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill("Local review");
  await button("Create plant").click();
  await openModel(page, "Equipment editor");
  await button("New mixer recipe").click();
  await button("Recipe sheet").click();
  await page
    .getByLabel("Recipe sheet text")
    .fill(
      "recipe;Reviewed blend\noutput;Resin B\ninput;Base;90;kg\ninput;?;10;kg\nphase;Mix;30",
    );
  const review = button("Review locally");
  if (isMobile) await review.tap();
  else await review.click();
  await expect(page.getByText(/Match 3 more materials/)).toBeVisible();
  await expect(button("Use draft")).toBeDisabled();
});
