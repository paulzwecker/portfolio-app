import { describe, expect, it } from "vitest";
import { applyAssistant, assistantTargets } from "./assistant-model";
import { applyObjects, objectResult, objectTargets } from "./assistant-objects";
import { targetId, type ObjectChange } from "./assistant-types";
import { emptySite, createAsset } from "./example";
import { contained, placeAtPoint } from "./geometry";
import {
  previewChanges,
  reviewProposals,
  acceptChanges,
} from "./assistant-review";
import { evidence, record } from "./intake-provenance";
import { machineKinds, type Site } from "./model";
import { qualification, staffing } from "./staffing";
import { parseProject } from "./storage";
import { weekRoutes } from "./week-routes";
import { werkSite } from "./werk-v7";

const edit = (id: string, data: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(data).map(([key, value]) => ({ key, value })),
  reason: "Agreed with the shift lead",
  assumption: false,
});
const machine = "create:equipment:1";
const material = "create:material:1";
const building = "create:location:1";
const location = "create:location:2";
const operator = "create:operator:1";
const mixer = edit(machine, {
  name: "M4",
  kind: "mixer",
  capacity: "310",
  crew: "1",
});
const resin = edit(material, {
  name: "Resin 4",
  container: "Drum",
  quantity: "80",
  unit: "kg",
  storage: "Room temperature",
  materialType: "raw",
  containersPerSlot: "2",
  deliveryLeadDays: "5",
  minRest: "0.5",
  thaw: "4",
  warm: "2",
  outtime: "30",
});
const delivery = edit(location, {
  name: "Receipt M4",
  kind: "inbound",
  machine,
  material,
  capacity: "6",
  occupied: "2",
  incoming: "1",
});
const worker = edit(operator, {
  shift: "early",
  skills: machine,
  assignment: machine,
});

describe("Factory Twin assistant master data", () => {
  it("uses the editor defaults, resolves forward references and persists linked objects without approvals", () => {
    const site = emptySite();
    const previous = structuredClone(site);
    const additions = [
      worker,
      edit(location, {
        ...Object.fromEntries(
          delivery.fields.map(({ key, value }) => [key, value]),
        ),
        hall: building,
      }),
      edit(machine, {
        name: "M4",
        kind: "mixer",
        hall: building,
        capacity: "310",
        crew: "1",
      }),
      resin,
      edit(building, {
        name: "Hall 4",
        kind: "hall",
        width: "70",
        height: "55",
      }),
    ];
    const next = applyAssistant(site, additions);
    expect(next).toEqual(applyAssistant(site, additions.toReversed()));
    expect(site).toEqual(previous);
    expect(next.products).toBe(site.products);
    const [hall, m4, receipt] = next.assets;
    expect(contained(m4, hall)).toBe(true);
    expect(contained(receipt, hall)).toBe(true);
    expect(receipt.x >= m4.x + m4.width || receipt.y >= m4.y + m4.height).toBe(
      true,
    );
    expect(m4).toMatchObject({
      name: "M4",
      kind: "mixer",
      capacity: 310,
      crew: 1,
      parts: createAsset("mixer", []).parts,
    });
    expect(m4.recipes).toBeUndefined();
    expect(evidence(m4, "capacity").status).toBe("estimated");
    expect(evidence(m4, "x").source).toMatch(/placement/);
    const m = next.materials![0];
    expect(m).toMatchObject({
      name: "Resin 4",
      quantity: 80,
      containersPerSlot: 2,
      deliveryLeadDays: 5,
      minRest: 0.5,
      thaw: 4,
      warm: 2,
      outtime: 30,
    });
    expect(receipt).toMatchObject({
      kind: "buffer",
      storage: { mode: "inbound" },
    });
    expect(receipt.place).toMatchObject({
      materialId: m.id,
      material: m.name,
      machineId: m4.id,
      occupied: 2,
      incoming: 1,
    });
    expect(qualification(next.people[0], m4.id)).toBe("Assigned");
    expect(
      staffing([m4], next.people, "Früh").assigned.get(m4.id)?.length,
    ).toBe(1);
    expect(next.departmentStaff).toBe(site.departmentStaff);
    const read = parseProject(JSON.stringify(next));
    expect(objectResult(site, read, worker).current).toContain("Assigned M4");
    expect(objectResult(site, read, resin).current).toContain("80 kg per Drum");
    expect(objectResult(site, read, delivery).current).toContain("Receipt M4");
    expect(objectResult(site, read, mixer).id).toBe(
      targetId("equipment", m4.id),
    );
  });

  it("reviews and saves the minimum usable length on a single film material", () => {
    const site = werkSite();
    const { upperMaterial, lowerMaterial } = weekRoutes(site).routes[0];
    const id = targetId("material", upperMaterial.id);
    const proposals = previewChanges(site, assistantTargets(site), [
      edit(id, { minRest: "125.5", minRestUnit: "m" }),
    ]);
    expect(proposals[0].review.after).toContain("Minimum remainder 125.5 m");
    expect(upperMaterial.minRest).not.toBe(125.5);
    const next = parseProject(JSON.stringify(acceptChanges(site, proposals)));
    const [route] = weekRoutes(next).routes;
    expect(route.upperMaterial).toMatchObject({
      minRest: 125.5,
      minRestUnit: "m",
    });
    expect(route.lowerMaterial).toEqual(lowerMaterial);
  });

  it("preserves an existing recipe and measured evidence, and propagates master renames without changing input amounts", () => {
    const site = werkSite();
    const m2 = site.assets.find((a) => a.id === "M2")!;
    m2.provenance = record(m2, "capacity", {
      status: "measured",
      source: "internal note",
    });
    const old = m2.recipes![0].inputs.find((i) => i.materialId)!;
    const updated = applyAssistant(site, [
      edit("equipment:M2", {
        name: "M2b",
        capacity: String(m2.capacity),
        crew: "3",
      }),
      edit(targetId("material", old.materialId!), {
        name: "Renamed input",
        quantity: "120",
      }),
      edit("operator:P001", {
        shift: "late",
        skills: "equipment:M2,equipment:M1",
        assignment: "equipment:M2",
      }),
    ]);
    const result = updated.assets.find((a) => a.id === "M2")!;
    expect(result).toMatchObject({ name: "M2b", capacity: 300, crew: 3 });
    expect(evidence(result, "capacity").status).toBe("measured");
    expect(result.recipes![0].inputs).toContainEqual({
      ...old,
      name: "Renamed input",
    });
    expect(
      updated.products
        .flatMap((p) =>
          p.steps.flatMap((s) =>
            s.inputs.filter((i) => i.materialId === old.materialId),
          ),
        )
        .every((i) => i.name === "Renamed input"),
    ).toBe(true);
    expect(updated.people[0]).toMatchObject({
      id: "P001",
      name: "P001",
      shift: "Spät",
      assignment: "M2",
      skills: ["M2", "M1"],
    });
    const unassign = applyObjects(updated, [
      edit("operator:P001", { assignment: "none" }),
    ]);
    expect(qualification(unassign.people[0], "M2")).toBe("Qualified");
    expect(site.people[0].assignment).toBeUndefined();
  });

  it("exposes only operator codes and resolves imported machine IDs with separators", () => {
    const site: Site = {
      ...emptySite(),
      assets: [createAsset("tape", [], "T:1,2%")],
      people: [
        {
          id: "private-id",
          name: "Private operator",
          shift: "Nacht",
          skills: [],
        },
      ],
    };
    expect(JSON.stringify(assistantTargets(site))).not.toMatch(
      /private-id|Private operator/,
    );
    const first = objectTargets(site).find(
      (t) => t.field === "operator" && !t.create,
    )!;
    expect(first.id).toBe("operator:P001");
    const id = targetId("equipment", site.assets[0].id);
    const next = applyObjects(site, [
      edit(first.id, { skills: id, assignment: id }),
    ]);
    expect(next.people[0]).toMatchObject({
      ...site.people[0],
      skills: [site.assets[0].id],
      assignment: site.assets[0].id,
    });
  });

  it("detects an imported operator being replaced under the same anonymous code", () => {
    const site: Site = {
      ...emptySite(),
      people: [
        {
          id: "private-id",
          name: "Private operator",
          shift: "Nacht",
          skills: [],
        },
      ],
    };
    const changed = {
      ...site,
      people: [{ ...site.people[0], id: "replacement" }],
    };
    const target = (s: Site) =>
      objectTargets(s).find((t) => t.id === "operator:P001")!;
    expect(target(site).current).toBe(target(changed).current);
    expect(target(site).fingerprint).not.toBe(target(changed).fingerprint);
  });

  it("places a delivery in the assigned machine’s building rather than the first available hall", () => {
    const site = werkSite();
    const next = applyObjects(site, [
      resin,
      edit(location, {
        name: "Receiving M2",
        kind: "inbound",
        machine: "equipment:M2",
        material,
      }),
    ]);
    const point = next.assets.at(-1)!;
    const hall = site.assets.find((a) => a.id === "p2")!;
    expect(contained(point, hall)).toBe(true);
    expect(point.place?.machineId).toBe("M2");
  });

  it("does not revive dangling equipment or material links from an older process", () => {
    const site = emptySite();
    const [oldMachine, oldMaterial] = [machine, material].map((id) =>
      objectTargets(site).find((t) => t.id === id)!,
    );
    site.workflows = [
      {
        id: "old",
        name: "Unresolved step",
        graph: {
          blocks: [
            {
              id: "step",
              kind: "activity",
              name: "Processing",
              assetId: oldMachine.assetId,
              materialId: oldMaterial.materialId,
            },
          ],
          groups: [],
          edges: [],
        },
      },
    ];
    const next = applyObjects(site, [mixer, resin]);
    expect(next.assets[0].id).not.toBe(oldMachine.assetId);
    expect(next.materials![0].id).not.toBe(oldMaterial.materialId);
    expect(next.workflows).toBe(site.workflows);
  });

  it("supports all five machine types without enrolling them in existing routes or the production staff", () => {
    const site = werkSite();
    const next = applyAssistant(
      site,
      machineKinds.map((kind, index) =>
        edit("create:equipment:" + (index + 1), { name: "New " + kind, kind }),
      ),
    );
    expect(next.assets.slice(-5).map((a) => a.kind)).toEqual(machineKinds);
    expect(next.products).toBe(site.products);
    expect(next.people).toBe(site.people);
    expect(next.assets.slice(-5).every((a) => !a.recipes?.length)).toBe(true);
  });

  it("turns new Kanban references into a rack and preserves the reviewed slot count and reorder point", () => {
    const next = applyObjects(emptySite(), [
      mixer,
      resin,
      edit(location, {
        kind: "kanban",
        name: "R4",
        machine,
        material,
        capacity: "12",
        reorderAt: "3",
      }),
    ]);
    const rack = next.assets.find((a) => a.name === "R4")!;
    expect(rack).toMatchObject({
      kind: "rack",
      capacity: 12,
      storage: { mode: "kanban", layout: { bays: 2, levels: 2, slots: 3 } },
      place: {
        machineId: next.assets.find((a) => a.name === "M4")!.id,
        materialId: next.materials![0].id,
        reorderAt: 3,
      },
    });
    expect(parseProject(JSON.stringify(next))).toEqual(next);
  });

  it("keeps an existing handoff on its old identifier and type when editing its capacity", () => {
    const site = emptySite();
    const legacy = createAsset("inbound", [], "old-handoff");
    site.assets.push(legacy);
    const next = applyObjects(site, [
      edit(targetId("location", legacy.id), { capacity: "8" }),
    ]);
    expect(next.assets).toMatchObject([
      { kind: "inbound", id: legacy.id, capacity: 8, place: legacy.place },
    ]);
  });

  it("assigns racks to equipment without inventing compatible materials", () => {
    const result = applyObjects(emptySite(), [
      mixer,
      edit(location, { kind: "rack", name: "Rack", machine }),
    ]);
    const rack = result.assets.find((a) => a.kind === "rack")!;
    expect(rack.place?.machineId).toBe(
      result.assets.find((a) => a.kind === "mixer")!.id,
    );
    expect(rack.place?.materialId).toBeUndefined();
    expect(rack.storage?.mode).toBe("random");
    expect(parseProject(JSON.stringify(result))).toEqual(result);
  });

  it("rejects unsafe batches atomically and guards the same lower capacity limit as the numerical editor", () => {
    const site = werkSite();
    const original = structuredClone(site);
    const invalid = [
      edit("equipment:M2", { capacity: "20" }),
      edit("equipment:M2", { crew: "1.2" }),
      edit("equipment:M2", { kind: "film" }),
      edit("equipment:M2", { recipes: "new" }),
      edit("equipment:M2", { name: "m1" }),
      edit("equipment:M2", { x: "-1" }),
      edit("operator:P001", { skills: "none", assignment: "equipment:M2" }),
      edit("operator:P001", { name: "Private person" }),
      edit("operator:P001", { skills: "location:lab" }),
      edit("operator:P001", { assignment: "create:equipment:5" }),
      edit("create:location:1", {
        kind: "hall",
        name: "Building",
        capacity: "3",
      }),
      edit("create:location:1", { kind: "room", name: "Room", machine }),
      edit("create:location:1", {
        kind: "inbound",
        name: "New",
        capacity: "1",
        occupied: "2",
      }),
      edit("create:location:1", {
        kind: "kanban",
        name: "New",
        capacity: "3",
        reorderAt: "3",
      }),
      edit("create:material:1", { name: "Unknown" }),
      edit("create:material:1", {
        name: "New",
        unit: "kg",
        container: "Drum",
        quantity: "50",
        materialType: "finished",
        deliveryLeadDays: "5",
      }),
      edit("material:agent-h1", { quantity: "0" }),
      edit("material:agent-h1", { deliveryLeadDays: "2.5" }),
      edit("material:agent-h1", { supplierLeadHours: "8761" }),
      edit("material:agent-h1", { purchaseReviewHours: "2.5" }),
      edit("material:h1", { supplierLeadHours: "16" }),
    ];
    for (const bad of invalid)
      expect(
        () => applyAssistant(site, [mixer, bad]),
        JSON.stringify(bad),
      ).toThrow();
    expect(() => applyAssistant(site, [mixer, mixer])).toThrow();
    expect(site).toEqual(original);
  });

  it("does not squeeze footprints, overlap other equipment, or silently move an occupied building", () => {
    const site = emptySite();
    const full = applyObjects({ ...site, width: 10, height: 11 }, [mixer]);
    expect(() =>
      applyObjects(full, [edit(machine, { kind: "mixer", name: "M5" })]),
    ).toThrow();
    const campus = werkSite();
    expect(() =>
      applyObjects(campus, [edit("location:p1", { x: "2", y: "3" })]),
    ).toThrow();
    expect(() =>
      applyObjects(campus, [
        edit(machine, { kind: "mixer", name: "M4", x: "321", y: "54" }),
      ]),
    ).toThrow();
    expect(() =>
      applyObjects(campus, [
        edit(machine, { kind: "mixer", name: "M4", hall: "location:lab" }),
      ]),
    ).toThrow();
  });
});

describe("Assisted placement and storage", () => {
  it("uses the same building default as the map and honors explicit measurements", () => {
    const site = { ...emptySite(), width: 80, height: 60 };
    const expected = placeAtPoint(
      createAsset("hall", []),
      { x: 40, y: 30 },
      site,
      1,
    )!;
    const add = (size: Record<string, string>) =>
      applyObjects(site, [
        edit(building, { name: "North", kind: "hall", ...size }),
      ]).assets[0];
    expect(add({})).toMatchObject({
      width: expected.width,
      height: expected.height,
    });
    const wide = add({ width: "60" });
    expect(wide.width).toBe(60);
    expect(wide.width * wide.height).toBeLessThanOrEqual((80 * 60) / 8);
    expect(add({ width: "60", height: "55" })).toMatchObject({
      width: 60,
      height: 55,
    });
  });
  it("recognises racks drawn within a room, validates the parent and detects a changed temperature", () => {
    const site = emptySite();
    const shelf = edit(building, {
      name: "Shelf 1",
      kind: "rack",
      x: "5",
      y: "5",
    });
    const room = edit(location, {
      name: "Store 1",
      kind: "room",
      x: "1",
      y: "1",
    });
    const batch = previewChanges(site, assistantTargets(site), [shelf, room]);
    expect(batch[0].review.dependsOn).toContain("Location · Store 1");
    expect(batch[0].review.after).toContain("Room Store 1");
    expect(() => acceptChanges(site, [batch[0]])).toThrow();
    const next = acceptChanges(site, batch);
    const [store, rack] = next.assets;
    expect(rack.storage?.parentId).toBe(store.id);
    expect(store.capacity).toBe(rack.capacity);
    expect(parseProject(JSON.stringify(next))).toEqual(next);
    const proposals = previewChanges(next, assistantTargets(next), [
      edit(targetId("location", rack.id), { name: "A1" }),
    ]);
    const changed = {
      ...next,
      assets: [
        { ...store, storage: { ...store.storage, temperatureC: -18 } },
        rack,
      ],
    };
    expect(
      reviewProposals(assistantTargets(changed), proposals)[0].conflict,
    ).toBeTruthy();
  });
});
