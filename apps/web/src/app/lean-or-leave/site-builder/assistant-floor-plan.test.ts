import { describe, it, expect } from "vitest";
import { editProposal } from "./assistant-input";
import {
  layoutTargets,
  metres,
  sketchChanges,
  sketchRequest,
} from "./assistant-floor-plan";
import { previewReply } from "./assistant-local";
import { assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  reviseProposals,
  sharedTargets,
} from "./assistant-review";
import { sketchPrompt } from "./assistant-sketch-example";
import { emptySite } from "./example";
import { parseProject } from "./storage";

const site = { ...emptySite(), width: 160, height: 100 };
const fields = assistantTargets(site);
const targets = sharedTargets(fields, []);
const context = "Plant map";
function preview(width = "60 m") {
  const scale = previewReply({
    message: sketchPrompt,
    context,
    targets,
    history: [],
  });
  expect(scale.changes).toEqual([]);
  expect(scale.questions[0]).toContain("How wide");
  return previewReply({
    message: width,
    context,
    targets,
    history: [
      { role: "user", text: sketchPrompt },
      { role: "assistant", text: scale.reply },
    ],
  });
}

describe("Floor plan review", () => {
  it("uses only map targets and an explicit, positive scale from the current drawing", () => {
    const shared = layoutTargets(targets);
    expect(shared.length).toBe(12);
    expect(shared.find((t) => t.id === "create:location:1")?.impact).toContain(
      "160 × 100 m",
    );
    for (const raw of ["", "0", "0,00", "-1", "60 kg", "1e9", "NaN", "15001"]) {
      expect(metres(raw)).toBeUndefined();
      expect(sketchRequest("Hall", raw, "")).toBeUndefined();
    }
    expect(sketchRequest(" ", "10", "")).toBeUndefined();
    expect(sketchRequest("North wall", "30,5", "Include M1")).toContain(
      "Known length of North wall = 30.5 m.\nInclude M1",
    );
    expect(preview("unknown").changes).toHaveLength(0);
    expect(preview("0 m").changes).toHaveLength(0);
    const changes = preview().changes;
    expect(() => sketchChanges(changes, false)).toThrow(/known length/);
    const dataSheet = [
      {
        id: "equipment:1",
        reason: "Label on the machine",
        assumption: false,
        fields: [{ key: "width", value: "12" }],
      },
    ];
    expect(sketchChanges(dataSheet, false)).toEqual(dataSheet);
    expect(() => sketchChanges(dataSheet, true)).toThrow(/position and size/);
    expect(() =>
      sketchChanges(
        [{ id: "crews", reason: "Estimate", assumption: false, values: [2] }],
        true,
      ),
    ).toThrow(/size/);
    expect(
      sketchChanges(
        changes.map((c) => ({ ...c, assumption: false })),
        true,
      ),
    ).toEqual(changes);
  });
  it("stages a linked hall and two stores on a blank site, accepts the corrected drawing and reopens it", () => {
    const proposals = reviseProposals(site, fields, [], preview().changes);
    expect(site.assets).toHaveLength(0);
    expect(proposals).toHaveLength(6);
    const storage = proposals[2].source.id;
    const invalid = editProposal(site, fields, proposals, storage, {
      x: "155",
      y: "35",
    });
    expect(() => acceptChanges(site, invalid)).toThrow(/highlighted/);
    const corrected = editProposal(site, fields, invalid, storage, {
      x: "86",
      width: "18",
      height: "14",
    });
    const saved = parseProject(JSON.stringify(acceptChanges(site, corrected)));
    const byName = (name: string) => saved.assets.find((a) => a.name === name)!;
    expect(byName("Mixing hall")).toMatchObject({
      kind: "hall",
      width: 60,
      height: 40,
    });
    expect(byName("Raw store")).toMatchObject({ kind: "room", x: 85 });
    expect(byName("Freezer")).toMatchObject({
      kind: "freezer",
      x: 86,
      width: 18,
      height: 14,
    });
    expect(byName("M1")).toMatchObject({ kind: "mixer", x: 35, y: 25 });
    for (const [label, mode] of [
      ["M1 delivery", "inbound"],
      ["M1 pickup", "outbound"],
    ]) {
      expect(byName(label)).toMatchObject({
        kind: "buffer",
        capacity: 6,
        storage: { mode },
        place: { machineId: byName("M1").id },
      });
    }
    expect(saved.people).toHaveLength(0);
    expect(saved.products).toHaveLength(0);
  });
  it("scales every footprint, not only the building", () => {
    const proposals = reviseProposals(
      site,
      fields,
      [],
      preview("30 m").changes,
    );
    expect(proposals[0].previewAsset).toMatchObject({
      width: 30,
      height: 20,
      x: 5,
      y: 5,
    });
    expect(proposals[3].previewAsset).toMatchObject({
      width: 5,
      height: 5.5,
      x: 17.5,
      y: 12.5,
    });
  });
});
