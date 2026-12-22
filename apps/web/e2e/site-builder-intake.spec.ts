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
  await button("Werksaufnahme").click();
  await field("Stammdaten suchen").fill("M3");
  await button("Stammdaten M3 bearbeiten").click();
  await field("Kapazität").fill("450");
  await field("Herkunft Kapazität").selectOption("measured");
  await field("Quelle Kapazität").fill("Q-01");
  await button("Übernehmen").click();
  await expect(page.getByText("450 kg", { exact: true })).toBeVisible();
  await page.reload();
  await button("Werksaufnahme").click();
  await button("Stammdaten M3 bearbeiten").click();
  await expect(field("Kapazität")).toHaveValue("450");
  await expect(field("Herkunft Kapazität")).toHaveValue("measured");
  await expect(field("Quelle Kapazität")).toHaveValue("Q-01");
  await field("Kapazität").fill("500");
  await expect(field("Herkunft Kapazität")).toHaveValue("unknown");
  await button("Abbrechen").click();
  await button("Modellprüfung").click();
  await expect(
    page.getByRole("heading", { name: "Modellprüfung" }),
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
    "Gebinde",
    "Menge",
    "Einheit",
    "Lagerung",
    "Auftauen (h)",
    "Aufwärmen (h)",
    "Outtime (h)",
    "Herkunft",
    "Quelle",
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
          '<c r="A2" t="inlineStr"><is><t>Harz 29</t></is></c><c r="B2" t="str"><v>Fass</v></c>' +
          '<c r="C2">' +
          (formula ? "<f>40+40</f>" : "") +
          '<v>80</v></c><c r="D2" t="str"><v>kg</v></c><c r="E2" t="str"><v>Freezer</v></c>' +
          '<c r="F2"><v>18</v></c><c r="G2"><v>0</v></c><c r="I2" t="str"><v>Verifiziert</v></c>' +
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
    page.getByLabel("CSV oder XLSX auswählen").setInputFiles({
      name,
      mimeType: name.endsWith(".csv")
        ? "text/csv"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer,
    });
  await page.goto(builder);
  await button("Werksaufnahme").click();
  await button("CSV / Excel").click();
  const header =
    "Typ;Name;Kapazität;Personal;X (m);Y (m);Breite (m);Tiefe (m);Herkunft;Quelle\r\n";
  const data = "Mischer;M-101;350;2;20;20;10;11;Gemessen;Q1\r\n";
  await upload("Doppelt.csv", Buffer.from(header + data + data));
  await expect(page.getByText(/doppelt in der Datei/)).toBeVisible();
  await expect(button("Import übernehmen")).toBeDisabled();
  await upload("Maschinen.csv", Buffer.from(header + data));
  await expect(
    page.getByRole("dialog").getByText("M-101", { exact: true }),
  ).toBeVisible();
  await button("Import übernehmen").click();
  await expect(button("Stammdaten M-101 bearbeiten")).toBeVisible();
  await button("Materialstamm").click();
  await button("CSV / Excel").click();
  await upload("Formel.xlsx", workbook(true));
  await expect(page.getByText(/Formeln bitte/)).toBeVisible();
  await expect(button("Import übernehmen")).toBeDisabled();
  await upload("Material.xlsx", workbook());
  await expect(
    page.getByRole("dialog").getByText("Harz 29", { exact: true }),
  ).toBeVisible();
  await button("Import übernehmen").click();
  await button("Stammdaten Harz 29 bearbeiten").click();
  await expect(page.getByLabel("Menge", { exact: true })).toHaveValue("80");
  await expect(page.getByLabel("Herkunft Menge", { exact: true })).toHaveValue(
    "verified",
  );
});
