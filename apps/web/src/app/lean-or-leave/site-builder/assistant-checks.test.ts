import { describe, it, expect } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { checkWorkflow } from "./assistant-checks";
import { localProcess } from "./assistant-process-examples";
import { applyAssistant, assistantTargets } from "./assistant-model";
import { processId } from "./assistant-process";
import { departmentStaff } from "./department-staff";
import { materialFlow } from "./material-flow";
import type { Workflow } from "./werk-process";
import { inspectProcess } from "./week-process";

function receive() {
  const { site } = baselineV7Study();
  const model = site.workflows![0];
  const targets = assistantTargets(site, new Set([processId(model.id)]));
  const result = applyAssistant(site, [localProcess(targets, "10", true)]);
  return { site: result, model: result.workflows![0] };
}
describe("Review workflow gaps", () => {
  it("rechecks the M2 receipt against committed data and distinguishes missing features from open modelling questions", () => {
    const { site } = baselineV7Study();
    const model = site.workflows![0];
    const before = checkWorkflow(site, model);
    const saved = receive();
    const after = checkWorkflow(saved.site, saved.model);
    expect(before.map((f) => f.key)).toEqual(["receipt:base-b"]);
    expect(after.some((f) => f.key === "receipt:base-b")).toBe(false);
    expect(after.find((f) => f.key.startsWith("replacement:"))?.kind).toBe(
      "component",
    );
    expect(after.find((f) => f.key.startsWith("stock:"))?.priority).toBe(
      "high",
    );
    expect(after.find((f) => f.key.startsWith("delivery:"))?.kind).toBe(
      "evidence",
    );
    expect(after.find((f) => f.key.startsWith("outcomes:"))?.kind).toBe(
      "evidence",
    );
    expect(after.find((f) => f.key.startsWith("feedback:"))?.kind).toBe(
      "model",
    );
    expect(after.find((f) => f.key.startsWith("sample:"))?.kind).toBe("model");
    expect(checkWorkflow(site, model)).toEqual(before);
  });
  it("closes only verified gaps when corrected in the editor and follows IDs through renames", () => {
    const { site, model } = receive();
    const { blocks, edges } = model.graph;
    const lab = blocks.find((b) => b.outcomes)!;
    const findings = checkWorkflow(site, model);
    for (const block of blocks) block.name = "Renamed";
    expect(checkWorkflow(site, model).map((f) => f.key)).toEqual(
      findings.map((f) => f.key),
    );
    lab.outcomeSource = { origin: "measured", note: "Last 80 lots" };
    const transfer = edges.find(
      (e) => e.to === lab.id && e.kind === "material",
    )!;
    transfer.minutes = 6;
    transfer.owner = "Warehouse";
    transfer.people = 1;
    const hold = blocks.find((b) => b.flowRole === "quarantine")!;
    blocks.push({
      id: "notice",
      kind: "message",
      owner: "Planning",
      name: "Record hold",
    });
    edges.push({ from: hold.id, to: "notice", kind: "information" });
    const after = checkWorkflow(site, model);
    expect(after.map((f) => f.key)).toEqual(
      findings
        .filter((f) => !f.key.match(/^(feedback|sample|outcomes):/))
        .map((f) => f.key),
    );
  });
  it("does not mistake an unrelated or disconnected receipt for an upstream dependency", () => {
    const { site, model } = receive();
    const receipt = model.graph.blocks.find((b) => b.flowRole === "receipt")!;
    receipt.materialId = "base";
    expect(checkWorkflow(site, model).map((f) => f.key)).toContain(
      "receipt:base-b",
    );
    receipt.materialId = "base-b";
    const ready = model.graph.blocks.find((b) => b.flowRole === "ready")!;
    model.graph.edges = model.graph.edges.filter((e) => e.from !== ready.id);
    expect(checkWorkflow(site, model).map((f) => f.key)).toContain(
      "receipt:base-b",
    );
    expect(checkWorkflow(site, model).some((f) => f.kind === "component")).toBe(
      false,
    );
  });
  it("keeps local keys stable and display fields bounded for imported labels and long IDs", () => {
    const { site, model } = receive();
    const lab = model.graph.blocks.find((b) => b.outcomes)!;
    const id = lab.id;
    lab.id = "a".repeat(160);
    for (const edge of model.graph.edges) {
      if (edge.to === id) edge.to = lab.id;
      if (edge.from === id) edge.from = lab.id;
    }
    lab.name = "🧪".repeat(100) + "\u202e";
    const rows = checkWorkflow(site, model);
    expect(rows.some((f) => f.blockId === lab.id)).toBe(true);
    for (const row of rows) {
      expect(row.component.length).toBeLessThanOrEqual(100);
      expect(row.key.length).toBeLessThanOrEqual(150);
      expect(row.rationale.length).toBeLessThanOrEqual(240);
      expect(row.component + row.rationale).not.toMatch(/[\p{Cf}\p{Cs}]/u);
    }
    const keys = rows.map((f) => f.key);
    lab.name = "Renamed";
    expect(checkWorkflow(site, model).map((f) => f.key)).toEqual(keys);
  });
  it("uses the simulator's qualifications, timing matrix and department staffing including handovers", () => {
    const { site } = baselineV7Study();
    const model: Workflow = {
      id: "check",
      name: "Process",
      graph: {
        blocks: [
          {
            id: "crew",
            name: "Prepare",
            kind: "activity",
            skillId: "M2",
            times: [
              { people: 1, minutes: 20 },
              { people: 3, minutes: 10 },
            ],
          },
          {
            id: "check",
            name: "Check",
            kind: "activity",
            owner: "Warehouse",
            people: 1,
            minutes: 5,
          },
        ],
        groups: [],
        edges: [
          {
            from: "crew",
            to: "check",
            kind: "material",
            minutes: 5,
            people: 1,
          },
        ],
      },
    };
    const qualified = site.people.filter((p) => p.skills.includes("M2"));
    expect(qualified.length).toBeGreaterThan(0);
    expect(checkWorkflow(site, model)).toEqual([]);
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Warehouse.Früh = 0;
    for (const p of qualified) p.skills = p.skills.filter((id) => id !== "M2");
    const findings = checkWorkflow(site, model);
    expect(findings.map((f) => f.priority)).toEqual(["high", "medium"]);
    expect(findings[0].component).toMatch(/Qualification/);
    expect(findings[1].rationale).toContain("Early");
    expect(JSON.stringify(findings)).not.toContain(qualified[0].name);
    model.graph.blocks[1].people = 0;
    expect(
      checkWorkflow(site, model).find(
        (f) => f.component === "Warehouse staffing",
      )?.blockId,
    ).toBe("crew");
  });
  it("respects a linked receiving service on a different canvas and flags broken links", () => {
    const { site } = baselineV7Study();
    const model = site.workflows![0];
    const supply = {
      id: "service",
      name: "Shared receipt",
      graph: materialFlow(site),
    };
    const bin = supply.graph.blocks.find((b) => b.flowRole === "inventory")!;
    bin.materialId = "base-b";
    site.workflows!.push(supply);
    const binding = {
      stage: "receiving" as const,
      modelId: supply.id,
      groupId: "receiving",
      releaseId: "",
    };
    const check = inspectProcess(site, binding);
    expect(check.issues).toEqual([]);
    site.inventory = [
      {
        ...binding,
        locationId: bin.to!,
        materialId: bin.materialId,
        inventoryId: bin.id,
        releaseId: check.exits.find((e) => !e.hold)!.id,
      },
    ];
    expect(checkWorkflow(site, model).map((f) => f.key)).not.toContain(
      "receipt:base-b",
    );
    site.inventory[0].releaseId = "removed";
    expect(checkWorkflow(site, model).map((f) => f.key)).toContain(
      "receipt:base-b",
    );
  });
  it("checks the material master for inventory lead time, respecting an explicit zero", () => {
    const { site } = baselineV7Study();
    const flow = {
      id: "service",
      name: "Shared receipt",
      graph: materialFlow(site),
    };
    const bin = flow.graph.blocks.find((b) => b.flowRole === "inventory")!;
    const material = site.materials!.find((m) => m.id === bin.materialId)!;
    delete material.deliveryLeadDays;
    const lead = () =>
      checkWorkflow(site, flow).find((f) => f.key.startsWith("lead:"));
    expect(lead()).toMatchObject({ kind: "evidence", blockId: bin.id });
    material.deliveryLeadDays = 0;
    expect(lead()).toBeUndefined();
  });
  it("surfaces the editor's validation problem before assuming connected dependencies", () => {
    const { site, model } = receive();
    model.graph.edges.push({ from: "not-a-step", to: "mix" });
    expect(checkWorkflow(site, model)).toMatchObject([
      { key: "validation", priority: "high" },
    ]);
  });
});

it("surfaces stale inventory links even when the last receipt group was deleted", () => {
  const { site } = baselineV7Study();
  const model = site.workflows![0];
  site.inventory = [
    {
      materialId: "base",
      locationId: "stock",
      modelId: model.id,
      groupId: "deleted",
      releaseId: "missing",
      confirmed: [{ id: "PO1", quantity: 800, arrival: 30 }],
    },
  ];
  expect(checkWorkflow(site, model)).toContainEqual(
    expect.objectContaining({
      key: "binding:base",
      priority: "high",
      rationale: expect.stringContaining("missing receiving group"),
    }),
  );
  expect(site.inventory[0].confirmed).toHaveLength(1);
});
