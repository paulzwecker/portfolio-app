import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { assistantTargets } from "./assistant-model";
import { applyObjects } from "./assistant-objects";
import { previewReply } from "./assistant-local";
import {
  previewChanges,
  acceptChanges,
  reviewProposals,
  sharedTargets,
} from "./assistant-review";
import { conversationStarters } from "./assistant-starters";
import {
  bindRackSelection,
  shareStorageFocus,
  shareMaterialFit,
} from "./assistant-storage";
import { targetId, type ObjectChange } from "./assistant-types";
import { emptySite, createAsset } from "./example";
import { storageConditions } from "./storage-layout";
import { usageAt } from "./storage-uses";
import { parseProject } from "./storage";
import type { RackSelection } from "./rack-selection";
import { editProposal } from "./assistant-input";

const edit = (id: string, data: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(data).map(([key, value]) => ({ key, value })),
  reason: "Check this assignment",
  assumption: false,
});
const a = { bay: 1, level: 1, slot: 1 },
  b = { bay: 2, level: 2, slot: 2 },
  c = { ...a, slot: 2 };

function model() {
  const site = applyObjects(emptySite(), [
    edit("create:material:1", {
      name: "Base resin",
      container: "Drum",
      quantity: "80",
      unit: "kg",
      storage: "Room temperature",
    }),
  ]);
  const room = createAsset("room", [], "room");
  room.storage = {};
  const rack = createAsset("rack", [], "rack");
  rack.storage = { mode: "random", layout: { bays: 2, levels: 2, slots: 2 } };
  rack.x = 40;
  const buffer = createAsset("buffer", [], "buffer");
  buffer.x = 70;
  site.assets.push(room, rack, buffer);
  return site;
}

function local(
  site: ReturnType<typeof model>,
  activeId: string,
  selection?: RackSelection,
) {
  const catalogue = assistantTargets(site);
  const targets = shareStorageFocus(
    site,
    sharedTargets(catalogue, [], activeId),
    activeId,
    selection,
  );
  const starters = conversationStarters(
    site,
    targets,
    activeId,
    true,
    "Plant map",
    "",
    selection,
  );
  function stage(title: string) {
    const message = starters.find((s) => s.title === title)?.message ?? title;
    const reply = previewReply({
      targets,
      message,
      history: [],
      context: "Plant map",
    });
    return previewChanges(
      site,
      catalogue,
      bindRackSelection(reply.changes, activeId, selection),
    );
  }
  return { targets, starters, stage };
}

describe("Room and rack assistant proposals", () => {
  it("adds a gate only after review, preserves its ID on movement and rejects a stale or overlapping gate", () => {
    const initial = model();
    const [proposal] = local(initial, "room").stage("Add a gate");
    expect(initial.assets[0].gates).toBeUndefined();
    expect(proposal.review.after).toContain("Gate 1");
    const site = acceptChanges(initial, [proposal]);
    const g = site.assets[0].gates![0];
    const { targets, stage } = local(site, "room");
    expect(targets.find((t) => t.id === "location:room")?.current).toContain(
      "G1 Gate 1",
    );
    const move = stage("Move gate G1 E 4 m 2 m");
    const corrected = editProposal(
      site,
      assistantTargets(site),
      move,
      "location:room",
      { gateName: "East gate" },
    );
    const next = acceptChanges(site, corrected);
    expect(next.assets[0].gates).toMatchObject([
      { id: g.id, name: "East gate", side: "E", widthM: 2 },
    ]);
    expect(parseProject(JSON.stringify(next)).assets[0].gates).toEqual(
      next.assets[0].gates,
    );
    expect(
      reviewProposals(assistantTargets(next), move)[0].conflict,
    ).toBeTruthy();
    expect(() => acceptChanges(next, move)).toThrow();
    const invalidGates: Record<string, string>[] = [
      { gate: "new", gateWall: "E", gatePositionM: "4" },
      { gate: "G1", gateWidthM: "200" },
      { gate: "G2", gateName: "No such gate" },
    ];
    for (const input of invalidGates)
      expect(() =>
        applyObjects(next, [edit("location:room", input)]),
      ).toThrow();
    const removed = applyObjects(next, [
      edit("location:room", { gate: "G1", gateRemove: "yes" }),
    ]);
    expect(removed.assets[0].gates).toBeUndefined();
  });

  it("freezes arbitrary positions for shared pickup and exposes their mixed state in the next turn", () => {
    const initial = model();
    const selection = [a, b];
    const proposals = local(initial, "rack", selection).stage("Shared pickup");
    selection[0] = c;
    const next = acceptChanges(initial, proposals);
    const rack = next.assets[1];
    expect(usageAt(rack, a).role).toBe("outbound");
    expect(usageAt(rack, b).role).toBe("outbound");
    expect(usageAt(rack, c).role).toBe("random");
    expect(usageAt(rack, a).place.machineId).toBeUndefined();
    const target = local(next, "rack", [b, c]).targets.find(
      (t) => t.id === "location:rack",
    );
    expect(target?.impact).toContain("B2L2S2 Pickup · shared FCFS");
    expect(target?.impact).toContain("B1L1S2 Storage");
    expect(parseProject(JSON.stringify(next)).assets[1].storage).toEqual(
      rack.storage,
    );
    expect(() => local(next, "rack", []).stage("Shared delivery")).toThrow();
    const [bound] = bindRackSelection(
      [edit("location:rack", { usage: "inbound" })],
      "rack",
      [a, b],
    );
    expect(bound).toMatchObject({ rackSelection: [a, b] });
    const [revised] = bindRackSelection(
      [edit("location:rack", { scope: "selected", usage: "outbound" })],
      "rack",
      [c],
      bound,
    );
    expect(revised).toMatchObject({ rackSelection: [a, b] });
    expect(() =>
      bindRackSelection(
        [edit("location:rack", { scope: "selected", usage: "inbound" })],
        "other",
        selection,
      ),
    ).toThrow();
  });

  it("links a shared Kanban material, allows dedicated equipment and leaves other areas untouched", () => {
    const initial = model();
    const preview = local(initial, "rack", [a, b]).stage("Shared Kanban");
    const next = acceptChanges(initial, preview);
    for (const scope of [a, b]) {
      const use = usageAt(next.assets[1], scope);
      expect(use.role).toBe("kanban");
      expect(use.place.materialId).toBe(initial.materials![0].id);
      expect(use.place.machineId).toBeUndefined();
    }
    const fields = {
      scope: "L1",
      usage: "inbound",
      temperatureC: "-12",
      allowed: "Toxic",
      machine: "create:equipment:1",
    };
    const assigned = applyObjects(initial, [
      edit("location:rack", fields),
      edit("create:equipment:1", { name: "Mixer X", kind: "mixer" }),
    ]);
    expect(usageAt(assigned.assets[1], a).place.machineId).toBe(
      assigned.assets.find((x) => x.name === "Mixer X")?.id,
    );
    expect(storageConditions(assigned, assigned.assets[1], a)).toEqual({
      temperatureC: -12,
      allowed: ["Toxic"],
    });
    expect(
      storageConditions(assigned, assigned.assets[1], b).temperatureC,
    ).toBe(20);
    const cleared = applyObjects(assigned, [
      edit("location:rack", {
        scope: "L1",
        machine: "none",
        temperatureC: "inherit",
        allowed: "inherit",
      }),
    ]);
    expect(usageAt(cleared.assets[1], a).place.machineId).toBeUndefined();
    expect(storageConditions(cleared, cleared.assets[1], a).temperatureC).toBe(
      20,
    );
    const sharedBuffer = acceptChanges(
      initial,
      local(initial, "buffer").stage("Shared delivery"),
    );
    expect(usageAt(sharedBuffer.assets[2]).role).toBe("inbound");
  });

  it("rejects forged selections, unknown addresses and Kanban with no material", () => {
    const site = model();
    const targets = sharedTargets(assistantTargets(site), []);
    const id = targetId("location", "rack");
    const change = edit(id, { scope: "selected", usage: "outbound" });
    expect(() =>
      assistantReply(
        {
          reply: "a",
          questions: [],
          changes: [{ ...change, rackSelection: [a] }],
        },
        targets,
      ),
    ).toThrow();
    const invalidChanges: Record<string, string>[] = [
      { scope: "B1L2S7", usage: "inbound" },
      { scope: "selected", usage: "outbound" },
      { scope: "B1", usage: "kanban" },
      { gate: "new" },
      { usage: "foo" },
      { scope: "B0", machine: "none" },
    ];
    for (const fields of invalidChanges) {
      expect(() => applyObjects(site, [edit(id, fields)])).toThrow();
    }
  });
});

it("reports nominal material fit only as context, separately from proposed edits", () => {
  const site = model();
  site.assets = site.assets.filter((a) => a.kind === "rack");
  site.assets[0].capacity = 8;
  const m = site.materials![0];
  m.carrier = {
    kind: "ibc",
    widthMm: 1000,
    depthMm: 1000,
    heightMm: 900,
    grossKg: 180,
  };
  m.minTemperatureC = 15;
  const targets = sharedTargets(assistantTargets(site), []);
  const id = targetId("material", m.id);
  const target = targets.find((t) => t.id === id)!;
  const shown = shareMaterialFit(site, targets).find((t) => t.id === id)!;
  expect(shown.current).toContain("180 kg gross");
  expect(shown.impact).toContain("8 nominal storage slots");
  expect(target.impact).not.toContain("storage slots");
  expect(shown.current).toBe(target.current);
});
