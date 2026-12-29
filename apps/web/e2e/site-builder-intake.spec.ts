import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const builder = "/lean-or-leave/site-builder";
test("capture measured values, persist sources and review model gaps", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto(builder);
  await button("Plant data").click();
  await field("Search master data").fill("M3");
  await button("Master data M3 · Edit").click();
  await field("Capacity").fill("450");
  await button("Apply").click();
  await expect(
    page.getByText("The new capacity must fit every existing recipe."),
  ).toBeVisible();
  await field("Capacity").fill("1050");
  await field("Origin Capacity").selectOption("measured");
  await field("Source Capacity").fill("Q-01");
  await button("Apply").click();
  await expect(page.getByText("1050 kg", { exact: true })).toBeVisible();
  await page.reload();
  await button("Plant data").click();
  await button("Master data M3 · Edit").click();
  await expect(field("Capacity")).toHaveValue("1050");
  await expect(field("Origin Capacity")).toHaveValue("measured");
  await expect(field("Source Capacity")).toHaveValue("Q-01");
  await field("Capacity").fill("1100");
  await expect(field("Origin Capacity")).toHaveValue("unknown");
  await button("Cancel").click();
  await button("Model check").click();
  await expect(
    page.getByRole("heading", { name: "Model check" }),
  ).toBeVisible();
  expect(
    await page
      .locator(".intake")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

// Scalar cells as written by spreadsheet editors, including shared and inline strings.
function workbook(formula = false) {
  const headers = [
    "Name",
    "Container",
    "Quantity",
    "Unit",
    "Storage",
    "Thawing (h)",
    "Preheating (h)",
    "Outtime (h)",
    "Origin",
    "Source",
  ];
  const xml = (s: string) =>
    strToU8('<?xml version="1.0" encoding="UTF-8"?>' + s);
  const cells = headers
    .map(
      (_, i) =>
        '<c t="s" r="' +
        String.fromCharCode(65 + i) +
        '1"><v>' +
        i +
        "</v></c>",
    )
    .join("");
  return Buffer.from(
    zipSync({
      "xl/workbook.xml": xml(
        '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Material" sheetId="1" r:id="rId3"/></sheets></workbook>',
      ),
      "xl/_rels/workbook.xml.rels": xml(
        '<Relationships><Relationship Id="rId3" Target="worksheets/sheet2.xml"/></Relationships>',
      ),
      "xl/sharedStrings.xml": xml(
        "<sst>" +
          headers.map((s) => "<si><t>" + s + "</t></si>").join("") +
          "</sst>",
      ),
      "xl/worksheets/sheet2.xml": xml(
        '<worksheet><sheetData><row r="1">' +
          cells +
          '</row><row r="2">' +
          '<c r="A2" t="inlineStr"><is><t>Resin 29</t></is></c><c r="B2" t="str"><v>Drum</v></c>' +
          '<c r="C2">' +
          (formula ? "<f>40+40</f>" : "") +
          '<v>80</v></c><c r="D2" t="str"><v>kg</v></c><c r="E2" t="str"><v>Freezer</v></c>' +
          '<c r="F2"><v>18</v></c><c r="G2"><v>0</v></c><c r="I2" t="str"><v>Verified</v></c>' +
          "</row></sheetData></worksheet>",
      ),
    }),
  );
}

test("preview CSV and Excel, reject duplicates or formulas and apply each import atomically", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const upload = (name: string, buffer: Buffer) =>
    page.getByLabel("Choose CSV or XLSX").setInputFiles({
      name,
      mimeType: name.endsWith(".csv")
        ? "text/csv"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer,
    });
  await page.goto(builder);
  await button("Plant data").click();
  await button("CSV / Excel").click();
  const header =
    "Type;Name;Capacity;People;X (m);Y (m);Width (m);Depth (m);Origin;Source\r\n";
  const data = "Mixer;M-101;350;2;20;20;10;11;Measured;Q1\r\n";
  await upload("Duplicate.csv", Buffer.from(header + data + data));
  await expect(page.getByText(/appears twice in the file/)).toBeVisible();
  await expect(button("Apply import")).toBeDisabled();
  await upload("Equipment.csv", Buffer.from(header + data));
  await expect(
    page.getByRole("dialog").getByText("M-101", { exact: true }),
  ).toBeVisible();
  await button("Apply import").click();
  await expect(button("Master data M-101 · Edit")).toBeVisible();
  await button("Material master").click();
  await button("CSV / Excel").click();
  await upload("Formula.xlsx", workbook(true));
  await expect(page.getByText(/Convert formulas to values/)).toBeVisible();
  await expect(button("Apply import")).toBeDisabled();
  await upload("Material.xlsx", workbook());
  await expect(
    page.getByRole("dialog").getByText("Resin 29", { exact: true }),
  ).toBeVisible();
  await button("Apply import").click();
  await button("Master data Resin 29 · Edit").click();
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("80");
  await expect(page.getByLabel("Origin Quantity", { exact: true })).toHaveValue(
    "verified",
  );
});
