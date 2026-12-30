import { expect, it } from "vitest";
import { blankMaterial } from "./materials";
import {
  readSheet,
  sheetDraft,
  sheetExample,
  sheetRequest,
} from "./recipe-sheet";

const materials = ["Resin B", "Base resin", "Hardener"].map((name, i) => ({
  ...blankMaterial("m" + i),
  name,
  container: "Drum",
}));

it("only resolves exact catalogue labels and compatible units and never invents ids", () => {
  const sheet = readSheet(
    sheetExample.replace("Hardener;10", "?;10,5"),
    materials,
  );
  expect(sheet.rows.map((r) => r.match?.id)).toEqual(["m0", "m1", undefined]);
  expect(() => sheetDraft(sheet, materials, [])).toThrow();
  sheet.rows[2].match = materials[2];
  const draft = sheetDraft(sheet, materials, []);
  expect(draft.inputs).toEqual([
    { name: "Base resin", materialId: "m1", amount: 90, unit: "kg" },
    { name: "Hardener", materialId: "m2", amount: 10.5, unit: "kg" },
  ]);
  expect(draft.phases[1]).toEqual({
    name: "Mix",
    minutes: 45,
    attendance: "automatic",
    people: 0,
  });
  expect(() =>
    sheetDraft(
      sheet,
      [...materials.slice(0, 2), { ...materials[2], unit: "m" }],
      [],
    ),
  ).toThrow();
  expect(() =>
    sheetDraft(
      sheet,
      [...materials.slice(0, 2), { ...materials[2], name: "Replaced" }],
      [],
    ),
  ).toThrow();
  expect(
    readSheet(sheetExample.replace("10;kg", "10;m"), materials).rows[2].match,
  ).toBeUndefined();
  expect(
    readSheet(sheetExample, [...materials, { ...materials[2], id: "other" }])
      .rows[2].match,
  ).toBeUndefined();
});

it("keeps local review identical for tabs and semicolons and stages only referenced new materials", () => {
  const sheet = readSheet(sheetExample.replaceAll(";", "\t"), materials);
  expect(sheet).toEqual(readSheet(sheetExample, materials));
  const draft = sheetDraft(sheet, materials.slice(1), [
    materials[0],
    blankMaterial("other"),
  ]);
  expect(draft.materials).toEqual([materials[0]]);
  expect(sheetRequest("read this")).toMatchObject({
    targets: [],
    history: [],
    context: "Recipe sheet transcription",
  });
  expect(() => sheetRequest("x".repeat(6100))).toThrow();
});
it.each([
  "input;salt;-25;kg",
  "input;oil;1;kg;extra",
  "input;oil;NaN;kg",
  "phase;mix;0",
  "phase;mix;60;automatic;1",
  "phase;mix;60;manual;0",
  "phase;cool;10;manual;31",
  "output;Replace",
  "recipe;Another",
  "remove;item",
])("refuses partial imports for unsafe rows %s", (line) => {
  expect(() => readSheet(sheetExample + "\n" + line, materials)).toThrow();
});
