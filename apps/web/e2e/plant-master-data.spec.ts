import { expect, test, type Page } from "@playwright/test";
import { sampleSketch } from "../src/app/lean-or-leave/site-builder/assistant-sketch-example";
import {
  createAsset,
  emptySite,
} from "../src/app/lean-or-leave/site-builder/example";
import { checkIntake } from "../src/app/lean-or-leave/site-builder/intake-summary";
import type { Site } from "../src/app/lean-or-leave/site-builder/model";
import { openModel } from "./plant-navigation";
import { plantFixture } from "./plant-projects";

const home = "/lean-lab/factory-twin/plants";
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
const materials = [
  {
    name: "Base resin",
    quantity: "50",
    materialType: "raw",
    storage: "Room temperature",
  },
  {
    name: "Hardener",
    quantity: "25",
    materialType: "raw",
    storage: "Room temperature",
  },
  { name: "Resin H1", quantity: "80", materialType: "wip", storage: "Freezer" },
].map((row, i) => ({ ...row, unit: i === 0 ? "L" : "kg", container: "Drum" }));

async function openPlant(page: Page, name: string) {
  const site: Site = {
    ...emptySite(),
    name,
    width: 160,
    height: 100,
    assets: sampleSketch.map((row) => {
      const a = createAsset(row.kind, [], row.kind);
      if (a.place) a.place.machineId = "mixer";
      return { ...a, ...row };
    }),
  };
  await page.goto(home);
  await page.getByRole("button", { name: /Import plant/ }).click();
  await page.getByLabel("Plant file").setInputFiles({
    name: "layout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(site)),
  });
  await click(page, "Import as new plant");
  await page.waitForURL(/\?project=/);
  return new URL(page.url()).searchParams.get("project")!;
}

async function followFinding(
  page: Page,
  label: string | RegExp,
  destination: string,
) {
  await click(page, "Plant data");
  await click(page, "Model check");
  const row = page
    .locator(".intake-findings section > div")
    .filter({ hasText: label });
  await row.getByRole("button", { name: destination, exact: true }).click();
}

async function manual(page: Page) {
  await openModel(page, "Materials");
  for (const m of materials) {
    await click(page, "Add material");
    const dialog = page.getByRole("dialog", { name: "Add material" });
    await dialog.getByLabel("Material name").fill(m.name);
    await dialog.getByLabel("Material type").selectOption(m.materialType);
    await dialog.getByLabel("Container", { exact: true }).fill(m.container);
    await dialog.getByLabel("Quantity per container").fill(m.quantity);
    await dialog.getByLabel("Unit", { exact: true }).fill(m.unit);
    await dialog.getByLabel("Storage conditions").fill(m.storage);
    await click(page, "Save");
  }
  const link = page.getByLabel("Material at location");
  for (const [label, output] of [
    ["M1 delivery", false],
    ["M1 pickup", true],
  ] as const) {
    await followFinding(page, label, "Plant map");
    await expect(link).toBeFocused();
    await link.selectOption({ label: output ? "Resin H1" : "Base resin" });
    if (!output) {
      await page.getByText(/Additional materials ·/).click();
      await page.getByRole("checkbox", { name: "Hardener" }).check();
    }
    await click(page, "Close properties");
  }
  await followFinding(page, "M1 requires kg.", "Materials");
  const unit = page.getByLabel("Unit", { exact: true });
  await expect(unit).toBeFocused();
  await expect(unit).toHaveValue("L");
  await unit.fill("kg");
  await click(page, "Save");
}

async function assisted(page: Page) {
  const object = (id: string, fields: Record<string, string>) => ({
    id,
    fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
    reason: "Check against the specification.",
    assumption: true,
  });
  const inputs = "create:material:1,create:material:2";
  await page.route("**/api/lean-or-leave/assistant/chat", (route) =>
    route.fulfill({
      json: {
        reply: "Review units, links and batch size.",
        questions: [],
        changes: [
          ...materials.map((m, i) => object("create:material:" + (i + 1), m)),
          object("location:inbound", { material: inputs }),
          object("location:outbound", { material: "create:material:3" }),
          {
            id: "capacity:mixer",
            values: [280],
            reason: "Mixer plate.",
            assumption: false,
          },
        ],
      },
    }),
  );
  await click(page, "Open assistant");
  await page.getByLabel("Include plant context").check();
  await page
    .getByLabel("Message assistant")
    .fill(
      "Link both raw materials to M1 delivery and Resin H1 to M1 pickup. M1 can mix 280 kg.",
    );
  await click(page, "Send message");
  const review = page.getByRole("group", { name: "Review suggestions" });
  await expect(review).toContainText("of 6");
  await expect(review).toContainText("M1 requires kg.");
  await expect(
    review.getByRole("button", { name: "Accept", exact: true }),
  ).toBeDisabled();
  await click(page, "Review changes");
  const apply = page.getByRole("button", { name: "Accept all" });
  await expect(apply).toBeDisabled();
  await page
    .getByRole("group", { name: "Material · Base resin", exact: true })
    .getByLabel("Proposed unit")
    .fill("kg");
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(review).toHaveCount(0);
  await click(page, "Collapse assistant");
}

function snapshot(site: Site) {
  const name = (id?: string) => site.materials?.find((m) => m.id === id)?.name;
  const linked = (kind: string) => {
    const place = site.assets.find((a) => a.kind === kind)!.place!;
    return (place.materialIds ?? [place.materialId]).map(name);
  };
  expect(site.assets).toHaveLength(6);
  expect(site.materials).toHaveLength(3);
  const room = site.assets.find((a) => a.kind === "room")!;
  expect(room.place?.materialId).toBeUndefined();
  expect(room.place?.materialIds).toBeUndefined();
  expect(linked("inbound")).toEqual(["Base resin", "Hardener"]);
  expect(linked("outbound")).toEqual(["Resin H1"]);
  expect(site.assets.find((a) => a.id === "mixer")?.capacity).toBe(280);
  const step = site.products[0].steps[0];
  expect(name(step.outputMaterialId)).toBe("Resin H1");
  expect(step.machines).toEqual(["mixer"]);
  expect(step.inputs).toEqual([]);
  const findings = checkIntake(site).findings;
  expect(findings.filter((f) => f.tab !== 1 && f.tab !== 2)).toEqual([]);
  expect(
    findings.some((f) => f.message.includes("bill of materials")),
  ).toBeTruthy();
  return {
    materials: site
      .materials!.map(
        ({ name, quantity, unit, storage, container, materialType }) => ({
          name,
          quantity,
          unit,
          storage,
          container,
          materialType,
        }),
      )
      .sort((a, b) => a.name.localeCompare(b.name)),
    findings: findings.map((f) => [f.label, f.message]),
  };
}

test("manual and reviewed master data survive reopening with identical mixer links and no demand", async ({
  page,
}) => {
  test.setTimeout(125_000);
  const { read, suffix } = await plantFixture(page);
  const runs = [];
  for (const mode of ["Manual", "Assisted"]) {
    const name = mode + " master data" + suffix;
    const id = await openPlant(page, name);
    if (mode === "Manual") await manual(page);
    else await assisted(page);
    await openModel(page, "Equipment editor");
    await page.getByRole("tab", { name: "Equipment details" }).click();
    const capacity = page.getByLabel("Maximum batch size", { exact: true });
    if (mode === "Manual") {
      await capacity.fill("280");
      await capacity.press("Enter");
    }
    await expect(capacity).toHaveValue("280");
    await followFinding(page, "Select the output material", "Equipment");
    await expect(page.locator('[data-intake-field="approval"]')).toBeFocused();
    await page
      .getByLabel("Mixer output material")
      .selectOption({ label: "Resin H1 · 80 kg per Drum" });
    await click(page, "Review approval");
    await click(page, "Approve material");
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.getByLabel("Search plants").fill(name);
    await page
      .getByRole("link", { name: name + " Plant", exact: true })
      .click();
    await openModel(page, "Equipment editor");
    await page.getByRole("tab", { name: "Recipes & BOM" }).click();
    await expect(
      page.getByLabel("Recipe for").locator("option:checked"),
    ).toContainText("Resin H1");
    const project = await read(id);
    expect(project.document.study).toBeUndefined();
    runs.push(snapshot(project.document.site));
  }
  expect(runs[0]).toEqual(runs[1]);
});
