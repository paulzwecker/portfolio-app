import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { editorOptions, editorValues, entryEditors } from "./assistant-edit";
import { editProposal } from "./assistant-input";
import { assistantTargets, applyAssistant } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  remainingProposals,
  reviewProposals,
  reviseProposals,
  sharedTargets,
} from "./assistant-review";
import type { ObjectChange } from "./assistant-types";
import { emptySite } from "./example";
import type { Site } from "./model";
import { parseProject } from "./storage";

const edit = (id: string, values: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(values).map(([key, value]) => ({ key, value })),
  reason: "Planner confirmation",
  assumption: false,
});
const preview = (site: Site, ...changes: ObjectChange[]) => {
  const catalogue = assistantTargets(site);
  const reply = assistantReply(
    { reply: "Review these changes.", questions: [], changes },
    sharedTargets(catalogue, []),
  );
  return previewChanges(site, catalogue, reply.changes);
};

const pattern = edit("create:rotation:1", {
  template: "24/7",
  name: "Continuous",
});
const join = (slot: string, team: string) =>
  edit("create:" + slot, { shift: pattern.id + "/" + team });
const gates = {
  gate: "new",
  gateWall: "N",
  gateName: "Inbound",
  gateWidthM: "3",
  "gate#2": "new",
  "gateName#2": "Outbound",
  "gateWall#2": "S",
  "gateWidthM#2": "2",
};
const packs = {
  pack: "new",
  quantity: "80",
  twoSigmaPct: "5",
  "pack#2": "new",
  "quantity#2": "160",
  "twoSigmaPct#2": "10",
};
const components = {
  component: "Drive",
  intervalHours: "400",
  serviceMinutes: "25",
  "component#2": "Seal",
  "intervalHours#2": "250",
  "serviceMinutes#2": "45",
};
const setup = () =>
  applyAssistant(emptySite(), [
    edit("create:location:1", {
      kind: "room",
      name: "Stores",
      width: "20",
      height: "14",
    }),
    edit("create:material:1", {
      name: "Base",
      container: "Drum",
      quantity: "200",
      unit: "kg",
    }),
    edit("create:equipment:1", { name: "M1", kind: "mixer" }),
  ]);
const room = "location:location-1",
  material = "material:material-1",
  mixer = "equipment:equipment-1";
const reopen = (site: Site) => parseProject(JSON.stringify(site));

describe("Related changes across the plant", () => {
  it("binds a proposed rotation to all roles, including partial decisions, manual correction and reset", () => {
    const site = emptySite();
    const rows = assistantTargets(site);
    const pending = preview(
      site,
      join("operator:1", "A"),
      join("warehouse:1", "B"),
      join("labstaff:1", "D"),
      pattern,
    );
    expect(pending[0].review.dependsOn).toEqual(["Shift model · Continuous"]);
    expect(() => acceptChanges(site, [pending[1]])).toThrow();
    const options = editorOptions(
      site,
      rows,
      pending,
      reviewProposals(rows, pending),
    );
    expect(options.map((o) => o.id)).toContain("create:rotation:1/D");
    const adjusted = editProposal(site, rows, pending, pending[0].source.id, {
      shift: pattern.id + "/C",
    });
    const all = acceptChanges(site, adjusted);
    expect(all.people[0].rotation).toEqual({ modelId: "rotation-1", team: 2 });
    expect(all.teams?.Warehouse?.[0].rotation?.team).toBe(1);
    expect(all.teams?.Lab?.[0].rotation?.team).toBe(3);
    const first = acceptChanges(site, [adjusted[3]]);
    const left = remainingProposals(adjusted, [adjusted[3]], first, site);
    expect(left[0].draft?.input.shift).toBe("rotation:rotation-1/C");
    expect(left[0].review.dependsOn).toBeUndefined();
    const second = acceptChanges(first, [left[1]]);
    const rest = remainingProposals(left, [left[1]], second, first);
    expect(reopen(acceptChanges(second, rest))).toEqual(reopen(all));
    const reset = editProposal(
      first,
      assistantTargets(first),
      left,
      left[0].source.id,
    );
    expect(acceptChanges(first, reset).people[0].rotation?.team).toBe(0);
    expect(() => preview(site, join("operator:1", "A"))).toThrow();
    expect(() =>
      preview(
        site,
        join("operator:1", "B"),
        edit(pattern.id, { template: "8/5", name: "Day" }),
      ),
    ).toThrow();
    const declined = remainingProposals(pending, [pending[3]], undefined, site);
    expect(reviewProposals(rows, declined).every((p) => p.conflict)).toBe(true);
    expect(site).toEqual(emptySite());
  });

  it("refreshes linked qualification names after approval but preserves a manual conflict", () => {
    const site = setup();
    const pending = preview(
      site,
      edit(mixer, { name: "Pilot" }),
      edit("create:operator:1", { shift: "early", skills: mixer }),
    );
    const first = acceptChanges(site, [pending[0]]);
    const rest = remainingProposals(pending, [pending[0]], first, site);
    expect(rest[0].review.after).toContain("Pilot");
    expect(acceptChanges(first, rest).people[0].skills).toEqual([
      "equipment-1",
    ]);
    const declined = remainingProposals(pending, [pending[0]], undefined, site);
    expect(declined[0].review.after).toContain("M1");
    expect(acceptChanges(site, declined).people[0].skills).toEqual([
      "equipment-1",
    ]);
    const manual = applyAssistant(site, [
      edit("create:operator:1", { shift: "night" }),
    ]);
    const accepted = acceptChanges(manual, [pending[0]]);
    const stale = remainingProposals(pending, [pending[0]], accepted, manual);
    expect(() => acceptChanges(accepted, stale)).toThrow();
    expect(accepted.people.map((p) => p.shift)).toEqual(["Nacht"]);
  });

  it("compares the reviewed values even if two private entries have identical display summaries", () => {
    const site = emptySite();
    const id = "create:operator:1";
    const change = (absencePct: string) =>
      edit(id, { shift: "early", absencePct });
    const [proposal] = preview(site, change("4"));
    expect(() =>
      acceptChanges(site, [{ ...proposal, change: change("20") }]),
    ).toThrow(/preview changed/i);
  });

  it("keeps local rates private and prevents incomplete replies dropping nested entries", () => {
    const site = setup();
    const rows = assistantTargets(site);
    const id = "create:operator:1";
    const pending = preview(
      site,
      edit(id, { shift: "early" }),
      edit(room, gates),
    );
    const corrected = editProposal(site, rows, pending, id, {
      absencePct: "7.45",
    });
    expect(
      sharedTargets(rows, corrected).find((t) => t.id === id)?.pending,
    ).not.toContain("7.45");
    const next = reviseProposals(site, rows, corrected, [
      edit(id, { shift: "night" }),
    ]);
    expect(acceptChanges(site, next).people[0]).toMatchObject({
      shift: "Nacht",
      absence: { params: [7.45] },
    });
    expect(() =>
      reviseProposals(site, rows, next, [
        edit(room, { gate: "new", gateName: "One" }),
      ]),
    ).toThrow(/all proposed entries/);
    expect(
      acceptChanges(site, next).assets.find((a) => a.kind === "room")?.gates,
    ).toHaveLength(2);
  });

  it("reviews, corrects and reopens two gates, two alternative packs and two maintenance tasks together", () => {
    const site = setup();
    const before = structuredClone(site);
    const rows = assistantTargets(site);
    let list = preview(
      site,
      edit(room, gates),
      edit(material, packs),
      edit(mixer, components),
    );
    expect(list.map((p) => p.review.after)).toEqual([
      expect.stringMatching(/G1 Inbound.*G2 Outbound/),
      expect.stringMatching(/P2 .*80 kg.*P3 .*160 kg/),
      expect.stringMatching(/Drive.*25 min.*Seal.*45 min/),
    ]);
    const values = list.map((p) => editorValues(site, p, []));
    expect(values[0]).toMatchObject({ gate: "G1", "gate#2": "G2" });
    expect(values[1]).toMatchObject({ quantity: "80", "quantity#2": "160" });
    expect(values[2]).toMatchObject({
      serviceMinutes: "25",
      "serviceMinutes#2": "45",
    });
    const corrected: Record<string, string | undefined> = {};
    const editors = entryEditors({
      target: list[1].source,
      review: list[1].review,
      values: values[1],
      options: [],
      changed: false,
      disabled: false,
      select: () => {},
      reveal: () => {},
      reset: () => {},
      edit: (patch) => Object.assign(corrected, patch),
    });
    editors[1].edit({ quantity: "150" });
    expect(corrected).toEqual({ "quantity#2": "150" });
    list = editProposal(site, rows, list, material, corrected);
    list = editProposal(site, rows, list, room, { "gateWidthM#2": "2.5" });
    list = editProposal(site, rows, list, mixer, { "serviceMinutes#2": "40" });
    expect(site).toEqual(before);
    const saved = reopen(acceptChanges(site, list));
    expect(
      saved.assets.find((a) => a.kind === "room")?.gates?.map((g) => g.widthM),
    ).toEqual([3, 2.5]);
    expect(saved.materials?.[0].quantity).toBe(200);
    expect(saved.materials?.[0].packVariants?.map((p) => p.quantity)).toEqual([
      80, 150,
    ]);
    expect(
      saved.assets
        .find((a) => a.kind === "mixer")
        ?.parts.filter((p) => p.maintenance)
        .map((p) => p.maintenance?.duration),
    ).toEqual([25, 40]);
    const changed = applyAssistant(site, [
      edit(room, { gate: "new", gateName: "Manual" }),
    ]);
    expect(() => acceptChanges(changed, list)).toThrow(/plant changed/i);
    expect(changed.materials).toEqual(site.materials);
  });

  it("rejects malformed or overlapping rows without publishing a partial change", () => {
    const site = setup();
    const before = structuredClone(site);
    for (const invalid of [
      edit(room, { gate: "new", "gate#3": "new" }),
      edit(room, { ...gates, "gate#2": "G1" }),
      edit(room, { ...gates, "gateWidthM#2": "500" }),
      edit(room, { ...gates, "gateWall#2": "Q" }),
      edit(room, { ...gates, "name#2": "Hidden" }),
      edit(material, { ...packs, "pack#2": "P2" }),
      edit(material, { ...packs, "packDefault#2": "yes" }),
      edit(material, { ...packs, "twoSigmaPct#2": "500" }),
      edit(mixer, { ...components, "component#2": "dRIvE" }),
      edit(mixer, { ...components, "serviceMinutes#2": "0" }),
      edit(mixer, { ...components, "crew#2": "5" }),
      edit("create:operator:1", { shift: "early", "shift#2": "late" }),
    ])
      expect(() => preview(site, invalid)).toThrow();
    expect(site).toEqual(before);
  });
});
