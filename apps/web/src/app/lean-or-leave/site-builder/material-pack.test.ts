import { describe, expect, it } from "vitest";
import { createAsset, emptySite } from "./example";
import { materialFit, materialFitIndex } from "./material-fit";
import { stageRow } from "./intake-data";
import { recordRest, type Remainder } from "./material-balance";
import {
  carrierChoices,
  copyPack,
  materialPacks,
  packInUnit,
  packValues,
  selectCarrier,
  sharedTareUpdate,
} from "./material-pack-draft";
import {
  grossWeightKg,
  materialPackIssue,
  minimumRemainder,
  remainderUnit,
  remainderUnits,
} from "./material-policy";
import { blankMaterial, saveMaterial, validMaterials } from "./materials";
import type { Material, MaterialPack } from "./model";
import { parseProject } from "./storage";

function roll(quantity: number, heightMm: number): MaterialPack {
  const massKg = quantity / 20;
  return {
    container: "Roll",
    quantity,
    massKg,
    twoSigmaPct: 10,
    carrier: {
      kind: "euro-pallet",
      tareKg: 25,
      grossKg: massKg + 25,
      widthMm: 1200,
      depthMm: 800,
      heightMm,
    },
  };
}
function paper(): Material {
  return {
    ...blankMaterial("paper"),
    ...roll(3600, 950),
    unit: "m",
    name: "Paper",
    minRest: 5,
    minRestUnit: "kg",
    packVariants: [roll(5200, 1150), roll(7600, 1350)],
  };
}

describe("Material packs and loaded carriers", () => {
  it("preserves the nominal planning pack alongside normal variations and independent loads", () => {
    const m = paper();
    const site = saveMaterial(emptySite(), m);
    const saved = parseProject(JSON.stringify(site)).materials![0];
    expect(saved).toEqual(m);
    const packs = materialPacks(saved).map((pack) =>
      packValues(pack, saved.unit),
    );
    expect(packs.map((p) => p.quantity)).toEqual([3600, 5200, 7600]);
    expect(packs.map((p) => p.twoSigmaPct)).toEqual([10, 10, 10]);
    expect(packs.map((p) => p.carrier?.grossKg)).toEqual([205, 285, 405]);
    expect(packs.map((p) => p.carrier?.heightMm)).toEqual([950, 1150, 1350]);
    expect(remainderUnits(saved)).toEqual(["m", "kg"]);
    expect(copyPack(materialPacks(saved)[0])).toMatchObject({
      quantity: "",
      massKg: "",
      heightMm: "",
      tareKg: "25",
      twoSigmaPct: "10",
    });
  });
  it("previews the selected stack against each slot and keeps the catalogue on the default", () => {
    const m = paper();
    m.packVariants = [roll(7600, 1550)];
    const site = {
      ...emptySite(),
      materials: [m],
      assets: [createAsset("rack", [], "r1")],
    };
    const [main, large] = materialPacks(m);
    expect(materialFit(site, { ...m, ...packValues(main, m.unit) }).slots).toBe(
      8,
    );
    expect(
      materialFit(site, { ...m, ...packValues(large, m.unit) }).slots,
    ).toBe(0);
    expect(materialFitIndex(site)(m).slots).toBe(8);
  });
  it("switches between kg and m while preserving both measures and the tare for every size", () => {
    const drafts = materialPacks(paper());
    const kg = drafts.map((p) => packInUnit(p, "kg"));
    expect(kg.map((p) => p.quantity)).toEqual(["180", "260", "380"]);
    expect(kg.map((p) => p.spoolLengthM)).toEqual(["3600", "5200", "7600"]);
    expect(kg.map((p) => packValues(p, "kg").carrier?.grossKg)).toEqual([
      205, 285, 405,
    ]);
    expect(kg.map((p) => packInUnit(p, "m"))).toEqual(drafts);
  });
  it("calculates every full load when quantity, weight or count changes, including intake edits", () => {
    const m = paper();
    const site = saveMaterial(emptySite(), {
      ...m,
      massKg: 200,
      containersPerSlot: 2,
      packVariants: [{ ...roll(5200, 1150), massKg: 275 }],
    });
    expect(site.materials![0].carrier?.grossKg).toBe(425);
    expect(site.materials![0].packVariants![0].carrier?.grossKg).toBe(300);
    expect(m.carrier?.grossKg).toBe(205);
    const drum = {
      ...blankMaterial("resin"),
      name: "Resin",
      container: "Drum",
      quantity: 100,
      containersPerSlot: 3,
      carrier: { ...m.carrier!, grossKg: 325 },
    };
    const updated = stageRow(saveMaterial(site, drum), drum, {
      quantity: { text: "125", status: "unknown" },
    });
    expect(updated.materials![1].carrier?.grossKg).toBe(400);
    expect(validMaterials(updated)).toBe(true);
    expect(grossWeightKg({ ...m, massKg: undefined }, "m")).toBeNaN();
  });
  it("only updates matching empty weights and retains each stack's footprint and height", () => {
    const m = paper();
    const other: Material = {
      ...blankMaterial("film"),
      ...roll(1200, 900),
      name: "Film",
      unit: "m",
      packVariants: [
        {
          ...roll(2200, 1000),
          carrier: { ...roll(2200, 1000).carrier!, depthMm: 810 },
        },
      ],
    };
    const site = { ...emptySite(), materials: [m, other] };
    const edit = { ...m, carrier: { ...m.carrier!, tareKg: 22, grossKg: 202 } };
    const change = sharedTareUpdate(site, m, edit)!;
    expect(change.count).toBe(3);
    const result = saveMaterial(change.site, {
      ...edit,
      packVariants: change.packVariants,
    });
    expect(result.materials![1].carrier).toMatchObject({
      heightMm: 900,
      grossKg: 82,
      tareKg: 22,
    });
    expect(result.materials![1].packVariants).toEqual(other.packVariants);
    expect(result.materials![0].packVariants?.[1].carrier).toMatchObject({
      heightMm: 1350,
      grossKg: 402,
    });
    expect(site.materials[1].carrier!.tareKg).toBe(25);
    expect(validMaterials(result)).toBe(true);
    const choices = carrierChoices(result);
    const saved = choices.get("Euro pallet · 1200 × 800 mm · 22 kg")!;
    expect(selectCarrier(saved.kind, "2", saved)).toMatchObject({
      heightMm: "",
      count: "2",
      tareKg: "22",
    });
    expect(selectCarrier("ibc", "3")).toMatchObject({
      heightMm: "",
      count: "1",
      tareKg: "60",
    });
  });
  it("keeps measured gross weights when no split is known and derives legacy kg tares without guessing a load height", () => {
    const m = paper();
    const carrier = { ...m.carrier!, tareKg: undefined };
    const roll = { ...m, carrier, massKg: undefined, minRestUnit: "m" };
    const draft = materialPacks(roll)[0];
    expect(packValues(draft, "m").carrier).toEqual(carrier);
    expect(
      materialPackIssue({
        ...roll,
        ...packValues({ ...draft, count: "2" }, "m"),
      }),
    ).toBeTruthy();
    const [kg] = materialPacks({ ...roll, unit: "kg", quantity: 180 });
    expect(kg.tareKg).toBe("25");
    expect(packValues({ ...kg, quantity: "150" }, "kg").carrier).toMatchObject({
      tareKg: 25,
      grossKg: 175,
    });
  });
  it("rejects malformed or contradictory sizes, weights, shared units and normal spreads", () => {
    const m = paper();
    const pack = roll(5200, 1150);
    for (const patch of [
      { massKg: 0 },
      { massKg: Infinity },
      { massKg: undefined },
      { quantity: 0 },
      { container: "" },
      { twoSigmaPct: 0 },
      { twoSigmaPct: 100 },
      { twoSigmaPct: "10" },
      { twoSigmaPct: NaN },
      { containersPerSlot: 1.5 },
      { carrier: { ...pack.carrier, grossKg: 300 } },
      { carrier: { ...pack.carrier, tareKg: -1 } },
      { carrier: { ...pack.carrier, heightMm: 0 } },
      { spoolLengthM: -1 },
    ]) {
      expect(
        materialPackIssue({
          ...m,
          packVariants: [{ ...pack, ...patch } as MaterialPack],
        }),
      ).toBeTruthy();
    }
    for (const patch of [
      { packVariants: {} },
      { packVariants: [null] },
      { packVariants: [{ ...pack, unit: "kg" }] },
      { packVariants: [{ ...pack, packVariants: [pack] }] },
      { packVariants: Array(101).fill(pack) },
      { minRestUnit: "g" },
      { massKg: -1 },
    ]) {
      expect(() =>
        parseProject(
          JSON.stringify({ ...emptySite(), materials: [{ ...m, ...patch }] }),
        ),
      ).toThrow();
    }
  });
  it("compares the limit in the physical remainder unit and keeps exact-threshold pieces", () => {
    const m = paper();
    expect(minimumRemainder(m, "m")).toBe(100);
    const rows: Remainder[] = [];
    for (const n of [99, 100]) recordRest(rows, m, n, "m");
    expect(rows[0]).toMatchObject({ scrap: 99, kept: 100, unit: "m" });
    const spool = {
      ...blankMaterial("fibre"),
      name: "Fibre",
      quantity: 20,
      spoolLengthM: 4000,
      minRest: 200,
    };
    expect(remainderUnit(spool)).toBe("m");
    expect(minimumRemainder(spool, "kg")).toBe(1);
    expect(
      minimumRemainder({ ...spool, minRestUnit: "kg", minRest: 3 }, "m"),
    ).toBe(600);
  });
});
