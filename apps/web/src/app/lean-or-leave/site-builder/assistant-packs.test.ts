import { describe, expect, it } from "vitest";
import { assistantTargets, applyAssistant } from "./assistant-model";
import {
  previewChanges,
  reviewProposals,
  acceptChanges,
  sharedTargets,
} from "./assistant-review";
import { previewReply } from "./assistant-local";
import { editorValues } from "./assistant-edit";
import { parseProject } from "./storage";
import { emptySite } from "./example";
import { blankMaterial } from "./materials";
import type { Site } from "./model";

const site = (): Site => ({
  ...emptySite(),
  materials: [
    {
      ...blankMaterial("film"),
      name: "Paper",
      container: "Roll",
      unit: "m",
      quantity: 3600,
      massKg: 180,
      twoSigmaPct: 10,
      containersPerSlot: 1,
      carrier: {
        kind: "euro-pallet",
        heightMm: 950,
        widthMm: 1200,
        depthMm: 800,
        tareKg: 25,
        grossKg: 205,
      },
    },
  ],
});
const edit = (values: Record<string, string>) => ({
  id: "material:film",
  fields: Object.entries(values).map(([key, value]) => ({ key, value })),
  reason: "Material specification",
  assumption: false,
});
const change = (s: Site, values: Record<string, string>) =>
  applyAssistant(s, [edit(values)]);
const preview = (s: Site, values: Record<string, string>) =>
  previewChanges(s, assistantTargets(s), [edit(values)]);
const local = (s: Site, message: string) => {
  const targets = assistantTargets(s);
  return previewChanges(
    s,
    targets,
    previewReply({
      message,
      history: [],
      context: "Materials",
      targets: sharedTargets(targets, []),
    }).changes,
  );
};
const newPack = {
  pack: "new",
  quantity: "5200",
  massKg: "260",
  heightMm: "1150",
};
const read = (s: Site) => parseProject(JSON.stringify(s)).materials![0];

describe("Material proposals", () => {
  it("keeps the default pack intact while editing, promoting and removing allowed alternatives", () => {
    const s = site();
    const p = local(s, "Add pack 5200 m, 260 kg, ±10%, 1150 mm for Paper");
    expect(p[0].review.after).toContain("285 kg gross");
    expect(s.materials![0].packVariants).toBeUndefined();
    const two = acceptChanges(s, p);
    const three = change(two, {
      ...newPack,
      quantity: "7600",
      massKg: "380",
      heightMm: "1350",
    });
    expect(read(three).packVariants?.map((v) => v.carrier?.grossKg)).toEqual([
      285, 405,
    ]);
    const update = preview(three, {
      pack: "P2",
      heightMm: "1151",
      tareKg: "20",
    });
    expect(update[0].review.before).toContain("1150 mm");
    expect(editorValues(three, update[0], [])).toMatchObject({
      quantity: "5200",
      massKg: "260",
      tareKg: "20",
      heightMm: "1151",
    });
    const adjusted = acceptChanges(three, update);
    expect(read(adjusted).packVariants![0].carrier).toMatchObject({
      heightMm: 1151,
      grossKg: 280,
    });
    expect(read(adjusted)).toMatchObject(s.materials![0]);
    const promoted = acceptChanges(
      adjusted,
      local(adjusted, "Make default P3 for Paper"),
    );
    expect(read(promoted).quantity).toBe(7600);
    expect(read(promoted).packVariants!.map((v) => v.quantity)).toEqual([
      3600, 5200,
    ]);
    const remove = local(promoted, "Remove pack P2 for Paper");
    expect(remove[0].review.after).toContain("Remove pack P2");
    expect(
      read(acceptChanges(promoted, remove)).packVariants!.map(
        (v) => v.quantity,
      ),
    ).toEqual([5200]);
    const kg = read(change(three, { unit: "kg" }));
    expect(kg.quantity).toBe(180);
    expect(kg.packVariants!.map((v) => v.quantity)).toEqual([260, 380]);
    expect(kg.packVariants!.map((v) => v.spoolLengthM)).toEqual([5200, 7600]);
  });
  it("recalculates gross weights for mass-only changes with saved carrier tares", () => {
    const s = change(site(), newPack);
    const main = preview(s, { massKg: "210" });
    expect(main[0].review.after).toContain("235 kg gross");
    const adjusted = acceptChanges(s, main);
    expect(read(adjusted).carrier).toEqual({
      ...read(s).carrier,
      grossKg: 235,
    });
    expect(read(adjusted).packVariants).toEqual(read(s).packVariants);
    const variant = preview(adjusted, { pack: "P2", massKg: "290" });
    expect(variant[0].review.after).toContain("315 kg gross");
    const saved = read(acceptChanges(adjusted, variant));
    expect(saved.packVariants![0].carrier).toEqual({
      ...read(s).packVariants![0].carrier,
      grossKg: 315,
    });
    expect(saved.carrier?.grossKg).toBe(235);
  });
  it("blocks invalid edits, protects late-index variants and catches conflicts after a manual edit", () => {
    const s = change(site(), newPack);
    const m = s.materials![0];
    m.packVariants = Array.from({ length: 100 }, () => ({
      ...m.packVariants![0],
    }));
    const pending = preview(s, { pack: "P101", twoSigmaPct: "12" });
    expect(pending[0].review.after).toContain("±12%");
    const manual = change(s, { pack: "P101", heightMm: "1190" });
    expect(
      reviewProposals(assistantTargets(manual), pending)[0].conflict,
    ).toBeTruthy();
    expect(() => acceptChanges(manual, pending)).toThrow();
    for (const invalid of [
      { ...newPack },
      { pack: "P1", quantity: "50" },
      { pack: "P2", packRemove: "yes", quantity: "10" },
      { pack: "P2", unit: "kg" },
      { pack: "P2", heightMm: "-1" },
      { pack: "P2", packDefault: "yes", packRemove: "yes" },
    ] as Record<string, string>[])
      expect(() => change(s, invalid)).toThrow();
    expect(() => change(site(), { pack: "P2", packRemove: "yes" })).toThrow();
    expect(() =>
      change(site(), { pack: "new", quantity: "5200", massKg: "260" }),
    ).toThrow();
  });
  it("reviews a new test plan, preserves linked events and only removes on explicit confirmation", () => {
    const s = site();
    const p = local(s, "Test Paper after receipt and at 75% of 60 days");
    expect(p[0].review.after).toContain("Incoming inspection");
    const next = acceptChanges(s, p);
    expect(read(next).inspection).toMatchObject({
      agePercent: 75,
      shelfLifeDays: 60,
      triggers: ["receipt", "age"],
      method: "Incoming inspection",
    });
    const dispatch = change(next, { testTriggers: "production,dispatch" });
    const combined = acceptChanges(
      dispatch,
      local(dispatch, "Test Paper after receipt and at 75% of 60 days"),
    );
    expect(read(combined).inspection?.triggers).toEqual([
      "production",
      "dispatch",
      "receipt",
      "age",
    ]);
    const edited = change(next, {
      testTriggers: "production,dispatch",
      testFrequency: "amount",
      testInterval: "500",
      testIntervalUnit: "m",
      labMinutes: "28",
    });
    expect(read(edited).inspection).toMatchObject({
      measurement: 28,
      frequency: "amount",
      interval: 500,
    });
    expect(read(edited).inspection?.agePercent).toBeUndefined();
    const remove = preview(edited, { testRemove: "yes" });
    expect(remove[0].review.after).toContain("Remove test plan");
    expect(read(acceptChanges(edited, remove)).inspection).toBeUndefined();
    expect(() =>
      change(edited, { testRemove: "yes", testMethod: "Changed" }),
    ).toThrow();
    expect(() => change(s, { testTriggers: "receipt" })).toThrow();
    expect(() => change(next, { testFrequency: "roll" })).toThrow();
  });
});
