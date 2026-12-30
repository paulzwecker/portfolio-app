import { blankMaterial } from "../src/app/lean-or-leave/site-builder/materials";
import {
  createAsset,
  emptySite,
} from "../src/app/lean-or-leave/site-builder/example";
import { plantFixture } from "./plant-projects";
import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("Materials filters the catalogue and saves a receipt rule, slot size and test plan", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await openModel(page, "Materials");
  const table = page.getByRole("table", { name: "Materials" });
  if (isMobile) await button("Full table").click();
  await button("Sort by Containers per slot").click();
  await expect(
    table.getByRole("columnheader").filter({ hasText: "Containers per slot" }),
  ).toHaveAttribute("aria-sort", "descending");
  await button("Filter Containers per slot").click();
  const filter = page.getByRole("dialog", {
    name: "Filter Containers per slot",
  });
  await filter.getByRole("spinbutton", { name: "Minimum" }).fill("25");
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(button("Additive · Edit")).toBeVisible();
  await expect(button("Base resin · Edit")).toHaveCount(0);
  await button("Remove Containers per slot filter").click();
  const search = page.getByRole("searchbox", { name: "Search materials" });
  await search.fill("Base resin");
  await button("Base resin · Edit").click();
  const edit = page.getByRole("dialog", { name: "Edit material" });
  await expect(edit.getByLabel("Material type")).toHaveValue("raw");
  await expect(edit.getByLabel("Containers per slot")).toHaveValue("2");
  await expect(edit.getByLabel("Delivery lead time (days)")).toHaveValue("10");
  await expect(edit.locator("details[open]")).toHaveCount(0);
  await edit.locator("summary").filter({ hasText: "Carrier & load" }).click();
  await edit.getByLabel("Containers per slot").fill("3");
  await expect(edit.getByText("600 kg per slot")).toBeVisible();
  await edit
    .locator("summary")
    .filter({ hasText: "Handling & delivery" })
    .click();
  await edit.getByLabel("Delivery lead time (days)").fill("8");
  await edit.locator("summary").filter({ hasText: "Test plan" }).click();
  await expect(edit.getByLabel("After receipt")).toBeChecked();
  await edit.getByLabel("Test frequency").selectOption("order");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(button("Base resin · Edit")).toContainText(
    "After receipt · Per order",
  );
  await expect(button("View delivery plan in Orders →")).toHaveCount(0);
  await button("Plan").click();
  await button("Orders").click();
  await page.locator(".sb-receipts summary").click();
  const selected = page.getByLabel("Filter planned deliveries by material");
  await selected.selectOption("base");
  const rows = page.getByRole("region", { name: "Planned deliveries" });
  await expect(rows.getByRole("rowheader").first()).toHaveText("Base resin");
  await expect(
    rows.getByRole("rowheader", { name: "Base resin B" }),
  ).toHaveCount(0);
  const firstDelivery = page
    .getByRole("region", { name: "Planned deliveries" })
    .getByRole("row")
    .filter({
      has: page.getByRole("rowheader", { name: "Base resin", exact: true }),
    })
    .first();
  await expect(firstDelivery.getByRole("cell").first()).toHaveText("Day -8");
  await expect(firstDelivery.getByRole("cell").last()).toHaveText("3");
  await selected.selectOption("");
  await expect(
    rows.getByRole("rowheader", { name: "Base resin B" }).first(),
  ).toBeVisible();
  await openModel(page, "Materials");
  await expect(search).toHaveValue("Base resin");
  await button("Base resin · Edit").click();
  await expect(edit.getByLabel("Containers per slot")).toHaveValue("3");
  await expect(edit.getByLabel("Delivery lead time (days)")).toHaveValue("8");
  await edit.getByLabel("Material type").selectOption("wip");
  await expect(edit.getByLabel("Delivery lead time (days)")).toHaveCount(0);
  await edit.getByRole("button", { name: "Close" }).click();
});

test("a material has independent inspection events and one shelf-life threshold", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Materials");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const edit = page.getByRole("dialog", { name: "Edit material" });
  const open = async () => {
    await button("Base resin · Edit").click();
    await expect(
      edit.locator("summary").filter({ hasText: "Used by" }),
    ).toHaveCount(0);
    await edit.locator("summary").filter({ hasText: "Test plan" }).click();
  };
  await open();
  await edit.getByLabel("After receipt").uncheck();
  await expect(edit.getByRole("alert")).toContainText("at least one");
  for (const event of [
    "After receipt",
    "After production",
    "Before dispatch",
    "Shelf life",
  ]) {
    await edit.getByRole("checkbox", { name: event, exact: true }).check();
  }
  await edit.getByLabel("Maximum shelf life (days)").fill("60");
  await edit.getByLabel("Test at (% of shelf life)").fill("75");
  await expect(edit.getByText("Test after 45 days")).toBeVisible();
  await button("Save").click();
  await open();
  await expect(edit.locator(".sbm-triggers :checked")).toHaveCount(4);
  await expect(edit.getByText("Test after 45 days")).toBeVisible();
  await button("Close").click();
  await button("Used by · Base resin").click();
  await expect(page.getByRole("dialog")).toContainText("Machine recipe");
});

test("loaded pallets, material properties and map permissions stay connected", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80000);
  const { suffix } = await plantFixture(page);
  const site = emptySite();
  site.name = "Material fit" + suffix;
  site.materials = [
    {
      ...blankMaterial("other"),
      name: "Other drum",
      container: "Drum",
      hazards: ["Water hazardous", "Toxic"],
      minTemperatureC: 2,
      maxTemperatureC: 6,
    },
    { ...blankMaterial("dry"), name: "Dry powder", container: "Bag" },
  ];
  site.assets = [
    {
      ...createAsset("rack", [], "cold"),
      name: "Cold rack",
      storage: {
        temperatureC: 4,
        allowed: ["Toxic", "Water hazardous"],
        layout: { bays: 2, levels: 2, slots: 2 },
        overrides: [{ bay: 1, level: 2, slot: 1, allowed: ["Toxic"] }],
      },
    },
  ];
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /Import plant/ }).click();
  await page.getByLabel("Plant file").setInputFiles({
    name: "materials.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(site)),
  });
  await button("Import as new plant").click();
  await page.waitForURL(/\?project=/);
  await openModel(page, "Materials");
  await button("Add material").click();
  const dialog = page.locator("dialog.sbm-dialog[open]");
  const expand = (label: string) =>
    dialog.locator("summary").filter({ hasText: label }).click();
  const fill = (name: string, value: string) =>
    dialog.getByLabel(name, { exact: true }).fill(value);
  await fill("Material name", "Chilled resin");
  await fill("Container", "Drum");
  await fill("Quantity per container", "100");
  await expand("Carrier & load");
  await dialog.getByLabel("Load carrier").selectOption("euro-pallet");
  await dialog.getByLabel("Containers per pallet").selectOption("4");
  await expect(dialog.getByLabel("Width (mm)")).toHaveValue("1200");
  await expect(dialog.getByLabel("Depth (mm)")).toHaveValue("800");
  await expect(dialog.getByLabel("Height (mm)")).toHaveValue("");
  await expect(dialog.getByLabel("Carrier weight (kg)")).toHaveValue("25");
  await fill("Height (mm)", "1100");
  await expect(dialog.getByLabel("Gross weight (kg)")).toHaveText(
    "425 kg gross",
  );
  await fill("Carrier weight (kg)", "-1");
  await button("Save").click();
  await expect(dialog.getByRole("alert")).toContainText("carrier weight");
  await fill("Carrier weight (kg)", "20");
  await expect(dialog.getByLabel("Gross weight (kg)")).toHaveText(
    "420 kg gross",
  );
  await expand("Storage requirements");
  await fill("Minimum (°C)", "2");
  await fill("Maximum (°C)", "6");
  for (const name of ["Toxic", "Water hazardous"])
    await dialog.getByRole("checkbox", { name }).check();
  await expand("Storage fit");
  await expect(dialog.getByText("7 slots · 1 other material")).toBeVisible();
  await expect(button("Show Cold rack on map")).toBeDisabled();
  await fill("Height (mm)", "1600");
  await expect(
    dialog.getByText("No matching locations on the map."),
  ).toBeVisible();
  await fill("Height (mm)", "1100");
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Save").click();
  await expect(
    page.getByRole("searchbox", { name: "Search materials" }),
  ).toHaveValue("");
  if (isMobile) await button("Full table").click();
  const filter = async (label: string, value: string) => {
    const name = "Filter " + label;
    await button(name).click();
    const modal = page.getByRole("dialog", { name, exact: true });
    await modal.getByRole("checkbox", { name: value, exact: true }).check();
    await modal.getByRole("button", { name: "Done" }).click();
  };
  await filter("Properties", "Water hazardous");
  await expect(button("Other drum · Edit")).toBeVisible();
  await expect(button("Dry powder · Edit")).toHaveCount(0);
  await filter("Carrier", "Euro pallet");
  await expect(button("Other drum · Edit")).toHaveCount(0);
  await button("Storage fit · Chilled resin").click();
  await expect(dialog.getByText("7 slots · 1 other material")).toBeVisible();
  await dialog.getByRole("button", { name: /^Other drum/ }).click();
  await expect(dialog.getByLabel("Material name")).toHaveValue("Other drum");
  await expect(
    dialog.getByText(/Unchecked · Carrier dimensions/),
  ).toBeVisible();
  await button("Show Cold rack on map").click();
  await expect(
    page.getByRole("region", { name: "Rack front view" }),
  ).toBeVisible();
});

test("linked bottom film paper cannot be saved with an incompatible unit", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Materials");
  await page
    .getByRole("searchbox", { name: "Search materials" })
    .fill("Release paper · bottom film");
  await page
    .getByRole("button", {
      name: "Release paper · bottom film · Edit",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", { name: "Edit material" });
  const unit = dialog.getByLabel("Unit", { exact: true });
  const save = dialog.getByRole("button", { name: "Save", exact: true });
  await unit.fill("kg");
  await expect(dialog.getByRole("alert")).toContainText("metres (m)");
  await expect(save).toBeDisabled();
  await unit.fill("m");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(dialog).toHaveCount(0);
});

test("roll sizes keep independent loads, supplier variation and a shared remainder unit", async ({
  page,
}) => {
  test.setTimeout(80000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const dialog = page.locator("dialog.sbm-dialog[open]");
  const dropdown = (name: string) =>
    dialog.getByRole("combobox", { name, exact: true });
  const field = (name: string) => dialog.getByLabel(name, { exact: true });
  const expand = (label: string) =>
    dialog.locator("summary").filter({ hasText: label }).click();

  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill("Paper rolls" + suffix);
  await button("Create plant").click();
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await openModel(page, "Materials");
  await button("Add material").click();
  await field("Material name").fill("Backing paper");
  await field("Container").fill("Roll");
  await field("Unit").fill("m");
  await field("Quantity per container").fill("3600");
  await expand("Carrier & load");
  await dropdown("Load carrier").selectOption("euro-pallet");
  await field("Height (mm)").fill("950");
  await field("Mass per container (kg)").fill("180");
  await expect(field("Gross weight (kg)")).toHaveText("205 kg gross");
  await expand("Handling & delivery");
  await dropdown("Pack variation").selectOption("normal");
  await field("Spread at ±2σ (%)").fill("10");
  await expect(
    dialog.getByText("About 95% of packs · 3,240–3,960 m · 162–198 kg"),
  ).toBeVisible();
  await field("Minimum remainder").fill("5");
  await dropdown("Remainder unit").selectOption("kg");
  for (const [length, mass, height] of [
    [5200, 260, 1150],
    [7600, 380, 1350],
  ]) {
    await button("Add pack").click();
    await expect(field("Height (mm)")).toHaveValue("");
    await field("Height (mm)").fill(String(height));
    await field("Quantity per container").fill(String(length));
    await field("Mass per container (kg)").fill(String(mass));
    await expect(field("Gross weight (kg)")).toHaveText(
      mass + 25 + " kg gross",
    );
    await expect(field("Spread at ±2σ (%)")).toHaveValue("10");
  }
  await field("Spread at ±2σ (%)").fill("100");
  await dropdown("Allowed packs").selectOption("0");
  await button("Save").click();
  await expect(dialog.getByRole("alert")).toContainText("Pack 3");
  await expect(dropdown("Allowed packs")).toHaveValue("2");
  await field("Spread at ±2σ (%)").fill("10");
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Save").click();
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL(/\/plants$/);
  const saved = (await read(id)).document.site.materials![0];
  expect(saved).toMatchObject({
    quantity: 3600,
    unit: "m",
    massKg: 180,
    twoSigmaPct: 10,
    minRest: 5,
    minRestUnit: "kg",
    carrier: { tareKg: 25, grossKg: 205, heightMm: 950 },
    packVariants: [
      {
        quantity: 5200,
        massKg: 260,
        twoSigmaPct: 10,
        carrier: { grossKg: 285, heightMm: 1150 },
      },
      {
        quantity: 7600,
        massKg: 380,
        twoSigmaPct: 10,
        carrier: { grossKg: 405, heightMm: 1350 },
      },
    ],
  });
  await page.goto("/lean-lab/factory-twin/plants?project=" + id);
  await openModel(page, "Materials");
  await button("Backing paper · Edit").click();
  await expand("Carrier & load");
  await field("Carrier weight (kg)").fill("21");
  const shared = dialog.getByRole("checkbox", {
    name: /Apply the default carrier weight/,
  });
  await expect(shared).not.toBeChecked();
  await shared.check();
  await button("Save").click();
  await button("Backing paper · Edit").click();
  await expand("Handling & delivery");
  await expect(dropdown("Remainder unit")).toHaveValue("kg");
  await dropdown("Allowed packs").selectOption("1");
  await expect(field("Quantity per container")).toHaveValue("5200");
  await expand("Carrier & load");
  await expect(field("Carrier weight (kg)")).toHaveValue("21");
  await expect(field("Gross weight (kg)")).toHaveText("281 kg gross");
  await expect(field("Height (mm)")).toHaveValue("1150");
  await button("Make default").click();
  await dropdown("Allowed packs").selectOption("2");
  await button("Remove pack").click();
  await button("Save").click();
  await button("Backing paper · Edit").click();
  await expect(field("Quantity per container")).toHaveValue("5200");
  await expect(dropdown("Allowed packs").locator("option")).toHaveCount(2);
});
