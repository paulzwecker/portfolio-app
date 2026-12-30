import { describe, expect, it } from "vitest";
import examples from "../../../../../../packages/contracts/fixtures/twin-assistant.json";
import {
  assistantReply,
  checkObjectChange,
  fieldsByEditor,
  type Editor,
} from "@/app/api/lean-or-leave/assistant-contract";
import { fields as intake } from "./intake-provenance";
import { assistantTargets } from "./assistant-model";
import {
  previewChanges,
  acceptChanges,
  reviewProposals,
} from "./assistant-review";
import { emptySite } from "./example";
import { parseProject } from "./storage";
import { type ObjectChange } from "./assistant-types";
import { names, type Site } from "./model";
import { directLookup } from "./assistant-lookup";
import { draftRows } from "./assistant-lookup-draft";

const edit = (id: string, data: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(data).map(([key, value]) => ({ key, value })),
  reason: "User request",
  assumption: false,
});
const editorOf = (target: string) =>
  target.replace(/^create:/, "").split(":")[0] as Editor;
const references = [
  "equipment:M1",
  "equipment:M2",
  "equipment:F1",
  "location:h",
  "location:lab",
  "location:room",
  "material:base",
  "material:product",
  "material:paper",
  "vehicle:v1",
  "vehicle:v2",
  "device:d1",
  "device:d2",
];

function review(site: Site, change: ObjectChange) {
  const targets = assistantTargets(site);
  const validated = assistantReply(
    { reply: "For review", questions: [], changes: [change] },
    targets,
  );
  return previewChanges(site, targets, validated.changes);
}
function reload(site: Site, p: ReturnType<typeof review>) {
  const before = JSON.stringify(site);
  const saved = parseProject(JSON.stringify(acceptChanges(site, p)));
  expect(JSON.stringify(site)).toBe(before);
  return saved;
}
type Crud = {
  create: Record<string, string>;
  patch: Record<string, string>;
  question: string;
  changed: (s: Site) => boolean;
};
const crud: Record<Exclude<Editor, "control" | "breaks">, Crud> = {
  location: {
    create: { name: "Store", kind: "room" },
    patch: { temperatureC: "-5" },
    question: "List rooms",
    changed: (s) => s.assets[0].storage?.temperatureC === -5,
  },
  equipment: {
    create: { name: "M1", kind: "mixer", crew: "2" },
    patch: { crew: "3" },
    question: "List mixers",
    changed: (s) => s.assets[0].crew === 3,
  },
  material: {
    create: { name: "Base", container: "Box", quantity: "20", unit: "kg" },
    patch: { quantity: "40" },
    question: "List materials",
    changed: (s) => s.materials?.[0].quantity === 40,
  },
  operator: {
    create: { shift: "early" },
    patch: { shift: "late" },
    question: "Show skills for P001",
    changed: (s) => s.people[0].shift === "Spät",
  },
  warehouse: {
    create: { shift: "early" },
    patch: { shift: "late" },
    question: "Show skills for W001",
    changed: (s) => s.teams?.Warehouse?.[0].shift === "Spät",
  },
  labstaff: {
    create: { shift: "early" },
    patch: { shift: "late" },
    question: "Show skills for L001",
    changed: (s) => s.teams?.Lab?.[0].shift === "Spät",
  },
  vehicle: {
    create: {
      name: "Forklift",
      vehicleType: "forklift",
      slots: "2",
      status: "available",
    },
    patch: { slots: "3" },
    question: "List vehicles",
    changed: (s) => s.vehicles?.[0].slots === 3,
  },
  device: {
    create: { name: "DSC", status: "available" },
    patch: { status: "maintenance" },
    question: "List lab devices",
    changed: (s) => s.labDevices?.[0].status === "maintenance",
  },
  rotation: {
    create: { name: "A", template: "24/7" },
    patch: { name: "B" },
    question: "List shift models",
    changed: (s) => s.shiftModels?.[0].name === "B",
  },
};
describe("V21.9 · Every editor and field must have a working assistant route", () => {
  it("accepts every shared API example and fails if an editor adds or drops a field", () => {
    const covered = new Map<string, Set<string>>();
    const refs = new Map(references.map((id) => [id, editorOf(id)]));
    for (const [id, rows] of Object.entries(examples)) {
      const editor = editorOf(id);
      const keys = covered.get(editor) ?? new Set<string>();
      for (const row of rows) {
        const fields = Object.entries(row).map(([key, value]) => ({
          key,
          value,
        }));
        checkObjectChange(id, fields, new Map([...refs, [id, editor]]));
        for (const f of fields) keys.add(f.key);
      }
      covered.set(editor, keys);
    }
    expect([...covered.keys()].sort()).toEqual(
      Object.keys(fieldsByEditor).sort(),
    );
    for (const [name, fields] of Object.entries(fieldsByEditor))
      expect(covered.get(name), name).toEqual(new Set(fields));
    for (const key of intake.material)
      expect(covered.get("material")).toContain(key);
    for (const key of intake.asset)
      expect(covered.get("equipment")).toContain(key);
  });

  it("offers every map and equipment kind in the manual palette", () => {
    for (const kind of Object.keys(names)) {
      const machine = ["mixer", "film", "tape", "slitter", "rewinder"].includes(
        kind,
      );
      const editor = machine ? "equipment" : "location";
      const id = "create:" + editor + ":1";
      const site = emptySite();
      const p = previewChanges(site, assistantTargets(site), [
        edit(id, { kind, name: "Example " + kind }),
      ]);
      const saved = parseProject(JSON.stringify(acceptChanges(site, p)));
      expect(saved.assets[0].name).toBe("Example " + kind);
      expect(saved.assets[0].kind).toBe(
        kind === "kanban"
          ? "rack"
          : ["inbound", "outbound"].includes(kind)
            ? "buffer"
            : kind,
      );
    }
  });

  it("links each manual object editor to create, read, correct, conflict, remove and reload", () => {
    const kinds = assistantTargets(emptySite())
      .filter((t) => t.create && t.kind === "object")
      .map((t) => t.field);
    expect(new Set(kinds)).toEqual(new Set(Object.keys(crud)));
  });
  for (const [editor, { create, patch, question, changed }] of Object.entries(
    crud,
  )) {
    it(editor + " · real target, review, readback and deletion", () => {
      const site = emptySite();
      const slot = "create:" + editor + ":1";
      const creation = review(site, edit(slot, create));
      const id = creation[0].resultId;
      expect(id).not.toBe(slot);
      expect(creation[0].review.kind).toBe("add");
      const added = reload(site, creation);
      const query = directLookup(question);
      expect(query, question).toBeDefined();
      const rows = (s: Site) => draftRows(s, query!);
      expect(rows(added), question).toHaveLength(1);
      const update = review(added, edit(id, patch));
      expect(update[0].review.kind).toBe("edit");
      const updated = reload(added, update);
      expect(changed(updated)).toBe(true);
      expect(changed(added)).toBe(false);
      expect(
        reviewProposals(assistantTargets(updated), update)[0].conflict,
      ).toBeTruthy();
      expect(() => acceptChanges(updated, update)).toThrow();
      const removal = review(updated, edit(id, { remove: "yes" }));
      expect(removal[0].review.kind).toBe("remove");
      const removed = reload(updated, removal);
      expect(assistantTargets(removed).some((t) => t.id === id)).toBe(false);
      expect(rows(removed)).toHaveLength(0);
    });
  }
});
