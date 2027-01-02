import { describe, expect, it } from "vitest";
import { assistantTargets } from "./assistant-model";
import {
  ambiguousChange,
  resolveRequest,
  type Resolution,
} from "./assistant-resolution";
import { acceptChanges, previewChanges } from "./assistant-review";
import { baselineV7Study } from "./baseline-v7";
import { exampleResources } from "./resource-example";
import { createAsset } from "./example";
import type { Site } from "./model";

function example() {
  const site: Site = { ...baselineV7Study().site, ...exampleResources() };
  const catalogue = assistantTargets(site);
  function ask(text: string, prior?: Resolution, roomId?: string) {
    return resolveRequest(
      site,
      catalogue,
      text,
      roomId,
      prior?.kind === "ask" ? prior.followUp : undefined,
    );
  }
  function stage(value: Resolution | undefined) {
    if (value?.kind !== "review")
      throw Error("Expected a reviewable proposal.");
    return previewChanges(site, catalogue, value.proposal.changes);
  }
  return { site, catalogue, ask, stage };
}
describe("Assistant resolutions", () => {
  it.each([
    ["Open M2", "equipment:M2", undefined],
    ["Gehe zu Mischer M1", "equipment:M1", undefined],
    ["Open room Thaw", "location:RT", 0],
    ["Öffne Material „Base resin“.", "material:base", 4],
    ["Go to person W003", "warehouse:W003", 2],
    ["Open lab equipment Test bench A", "device:bench-a", 2],
    ["Öffne Fahrzeug Forklift 01", "vehicle:lift", 2],
  ])(
    "navigates to one exact object, without proposing a change: %s",
    (request, id, tab) => {
      const { ask } = example();
      const result = ask(request);
      expect(result).toMatchObject({ kind: "open", target: { id } });
      if (result?.kind === "open") expect(result.finding?.tab).toBe(tab);
    },
  );
  it("reviews both purchasing times on one named material without changing the receipt buffer", () => {
    const { site, ask, stage } = example();
    const text =
      "Setze für Base resin die Lieferantenbindung auf 16 Stunden und das Prüffenster auf 4 Stunden";
    const proposals = stage(ask(text));
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      source: { id: "material:base" },
      review: { after: "Supplier lead time 16 h · Purchase review window 4 h" },
    });
    const base = site.materials!.find((m) => m.id === "base")!;
    expect(base.supplierLeadHours).toBeUndefined();
    const accepted = acceptChanges(site, proposals);
    expect(accepted.materials!.find((m) => m.id === "base")).toEqual({
      ...base,
      supplierLeadHours: 16,
      purchaseReviewHours: 4,
    });
    for (const invalid of [
      text.replace("Base resin", "Base"),
      text.replace("16", "8761"),
    ])
      expect(ask(invalid)?.kind).toBe("ask");
    expect(ask(text + " und bestelle 100 kg")?.kind).not.toBe("review");
    expect(ask(text + "?")?.kind).not.toBe("review");
  });
  it("uses only the requested mixer after a question and revalidates the plant", () => {
    const { site, catalogue, stage, ask } = example();
    const question = ask("Set the mixer capacity to 350 kg");
    expect(question).toMatchObject({
      kind: "ask",
      question: expect.stringContaining("M1"),
    });
    const pending = stage(ask("M2", question));
    expect(pending[0].source.id).toBe("capacity:M2");
    expect(site.assets.find((a) => a.id === "M2")?.capacity).toBe(300);
    expect(
      acceptChanges(site, pending).assets.find((a) => a.id === "M2")?.capacity,
    ).toBe(350);
    const changed = { ...site };
    if (question?.kind === "ask")
      expect(
        resolveRequest(changed, catalogue, "M2", undefined, question.followUp),
      ).toMatchObject({
        kind: "ask",
        question: expect.stringContaining("plant changed"),
      });
    expect(
      stage(ask("375 kg", ask("Ändere die Kapazität von M1")))[0].change,
    ).toMatchObject({ id: "capacity:M1", values: [375] });
    expect(ask("Open M2", question)).toMatchObject({ kind: "open" });
  });
  it("asks for the room and material and keeps those edits in review", () => {
    const { ask, stage } = example();
    const gate = ask("Füge dem ausgewählten Raum ein Tor hinzu.");
    const pack = ask("Neues Gebinde 160 kg für Base");
    expect(gate?.kind).toBe("ask");
    expect(pack?.kind).toBe("ask");
    expect(stage(ask("Thaw", gate))[0].source.id).toBe("location:RT");
    expect(stage(ask("Base resin", pack))[0].source.label).toBe(
      "Material · Base resin",
    );
    expect(ask("Add a gate", undefined, "RT")).toBeUndefined();
  });
  it("asks instead of guessing when a linked name is unknown or ambiguous", () => {
    const { ask, catalogue, stage } = example();
    const question = ask("Add an early shift operator qualified for F1 or F2");
    expect(question?.kind).toBe("ask");
    expect(stage(ask("Beide", question))[0].change).toMatchObject({
      fields: [
        { key: "shift", value: "early" },
        { key: "skills", value: "equipment:F1,equipment:F2" },
      ],
    });
    expect(ask("F1 and F20", question)?.kind).toBe("ask");
    expect(
      ask("Add an early shift operator qualified for F1 and F20")?.kind,
    ).toBe("ask");
    const film = catalogue.find((t) => t.id === "equipment:F1")!;
    expect(
      ambiguousChange(
        [...catalogue, { ...film, id: "equipment:distant" }],
        [
          {
            id: "create:operator:1",
            fields: [{ key: "skills", value: "equipment:F1,equipment:F2" }],
            reason: "Requested",
            assumption: false,
          },
        ],
      ),
    ).toMatch(/Several/);
  });
  it("combines only complete commands, groups nested rows and preserves every qualification", () => {
    const { site, ask, stage } = example();
    const lines = [
      "Set M1 capacity to 350 kg",
      "Add an early shift operator qualified for F1 and F2",
      "Add a late shift operator qualified for F2",
      "Neues Gebinde 160 kg für Base resin",
      "Add pack 120 kg for Base resin",
      "Add a gate N 4 2",
      "Add a gate S 4 2",
    ];
    const pending = stage(ask(lines.join("; "), undefined, "RT"));
    expect(pending).toHaveLength(5);
    expect(site.people[0].skills).not.toEqual(["F1", "F2"]);
    const changed = acceptChanges(site, pending);
    expect(changed.people).toHaveLength(site.people.length + 2);
    expect(changed.people.slice(0, 2)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ skills: ["F1", "F2"], shift: "Früh" }),
        expect.objectContaining({ skills: ["F2"], shift: "Spät" }),
      ]),
    );
    expect(
      changed.materials
        ?.find((m) => m.id === "base")
        ?.packVariants?.map((p) => p.quantity),
    ).toEqual([160, 120]);
    expect(
      changed.assets.find((a) => a.id === "RT")?.gates?.map((g) => g.side),
    ).toEqual(["N", "S"]);
    expect(changed.assets.find((a) => a.id === "M1")?.capacity).toBe(350);
    expect(ask(lines.join("\n"))?.kind).toBe("ask");
    expect(ask([lines[0], lines[0]].join("; "))?.kind).toBe("ask");
    expect(ask([lines[0], "Set M9 capacity to 270 kg"].join("; "))?.kind).toBe(
      "ask",
    );
    expect(ask([lines[0], "Do something else"].join("; "))).toBeUndefined();
    expect(ask("Add pack 100 kg, ±110% for Base resin")?.kind).toBe("ask");
  });
  it("protects repeated and partial names and keeps removal in the usual approval flow", () => {
    const { site } = example();
    const asset = createAsset("mixer", site.assets, "standalone");
    asset.name = "Standalone";
    site.assets.push(asset);
    const catalogue = assistantTargets(site);
    const request = (text: string) => resolveRequest(site, catalogue, text);
    for (const text of [
      "Lösche den Mischer",
      "Delete M",
      "Remove material missing",
      "Delete M1 and M2",
      "Open M",
    ])
      expect(request(text)?.kind).toBe("ask");
    expect(request("Do not remove M1")).toBeUndefined();
    expect(request("Remove pack P2 for Base resin")).toBeUndefined();
    const deletion = request("Lösche Mischer Standalone");
    if (deletion?.kind !== "review") throw Error("Missing review");
    expect(
      ambiguousChange(catalogue, deletion.proposal.changes, undefined, true),
    ).toMatch(/whole object/);
    expect(
      ambiguousChange(catalogue, deletion.proposal.changes),
    ).toBeUndefined();
    const pending = previewChanges(site, catalogue, deletion.proposal.changes);
    expect(pending[0].review.kind).toBe("remove");
    expect(site.assets).toContain(asset);
    expect(acceptChanges(site, pending).assets).not.toContain(asset);
    const duplicate = { ...asset, id: "second" };
    site.assets.push(duplicate);
    expect(
      resolveRequest(site, assistantTargets(site), "Remove Standalone")?.kind,
    ).toBe("ask");
  });
});
