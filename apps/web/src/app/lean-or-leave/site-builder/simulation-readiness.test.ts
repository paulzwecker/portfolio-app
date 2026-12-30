import { describe, expect, it } from "vitest";
import { addEntries, processFindings } from "./assistant-backlog";
import { applyAssistant, assistantTargets } from "./assistant-model";
import { processId } from "./assistant-process";
import { localProcess } from "./assistant-process-examples";
import { baselineV7Study } from "./baseline-v7";
import { departmentStaff } from "./department-staff";
import { labExample } from "./lab-example";
import { materialFlow } from "./material-flow";
import { applySetting } from "./monte-carlo-engine";
import { assessReadiness } from "./simulation-readiness";
import { simulateWeek } from "./week-engine";
import { inspectProcess } from "./week-process";
import type { WeekStudy } from "./week-study";

describe("Readiness for a specific experiment", () => {
  it("distinguishes an accepted M2 graph, an order release and a stock reservation", () => {
    const study = baselineV7Study();
    const id = processId(study.site.workflows![0].id);
    const check = () => assessReadiness(study, "receipt", id);
    expect(check().blocked).toBe(true);
    const targets = assistantTargets(study.site, new Set([id]));
    study.site = applyAssistant(study.site, [
      localProcess(targets, "10", true),
    ]);
    const model = study.site.workflows![0];
    const previous = processFindings(study.site, model);
    expect(check().blocked).toBe(true);
    expect(check().findings).toEqual(previous);
    expect(addEntries(previous, check().findings).added).toBe(0);
    expect(check().findings.some((f) => f.rule.startsWith("stock:"))).toBe(
      true,
    );
    expect(assessReadiness(study, "lab", id).blocked).toBe(true);
    const groupId = model.graph.blocks.find(
      (b) => b.flowRole === "receipt",
    )!.groupId;
    const binding = {
      stage: "receiving" as const,
      modelId: model.id,
      groupId,
      releaseId: "",
    };
    binding.releaseId = inspectProcess(study.site, binding).exits.find(
      (e) => !e.hold,
    )!.id;
    study.plan.orders[2].process = binding;
    expect(check().blocked).toBe(false);
    expect(check().checks).toContainEqual(
      expect.objectContaining({
        label: "Goods receipt",
        level: "warning",
        detail: expect.stringContaining("does not reserve stock"),
      }),
    );
    const lab = assessReadiness(study, "lab", id);
    expect(lab.blocked).toBe(false);
    expect(lab.checks).toContainEqual(
      expect.objectContaining({
        label: "Order coverage",
        level: "warning",
        detail: expect.stringContaining("1 of 25"),
      }),
    );

    expect(lab.checks).toContainEqual(
      expect.objectContaining({ label: "Sample transport", level: "warning" }),
    );
    binding.releaseId = "removed";
    expect(check().blocked).toBe(true);
  });

  it("distinguishes allocations from opening stock and irrelevant incoming quantities", () => {
    const study = baselineV7Study();
    study.plan.orders = study.plan.orders.slice(0, 2);
    const { site } = study;
    const modelId = "goods",
      groupId = "receiving";
    const graph = materialFlow(site, site.products[0]);
    const stock = graph.blocks.find((b) => b.flowRole === "inventory")!;
    stock.materialId = "base";
    stock.to = "stock";
    site.workflows!.push({ id: modelId, name: "Stock", graph });
    const { exits } = inspectProcess(site, {
      stage: "receiving",
      modelId,
      groupId,
      releaseId: "",
    });
    const policy = {
      modelId,
      groupId,
      materialId: "base",
      locationId: "stock",
      inventoryId: stock.id,
      releaseId: exits.find((e) => !e.hold)!.id,
      opening: 0,
      confirmed: [{ id: "po", quantity: 1, arrival: 30 }],
    };
    site.inventory = [policy];
    const check = () => assessReadiness(study, "receipt", processId(modelId));
    expect(check().blocked).toBe(false);
    expect(check().checks).toContainEqual(
      expect.objectContaining({ label: "Goods receipt", level: "ok" }),
    );
    policy.opening = 100_000;
    expect(check().blocked).toBe(true);
    expect(assessReadiness(study, "lab").blocked).toBe(true);
    policy.groupId = "removed";
    expect(check().checks[0].label).toBe("Weekly binding");
  });

  it("requires a staffed task on the selected calendar path, including handovers", () => {
    const study = baselineV7Study();
    const missing = assessReadiness(study, "lab");
    expect(missing.blocked).toBe(true);
    const added = addEntries([], missing.findings);
    expect(added.added).toBe(1);
    expect(addEntries(added.items, missing.findings).added).toBe(0);
    const demo = labExample(study);
    expect(
      assessReadiness(demo, "lab", processId(study.site.workflows![0].id))
        .blocked,
    ).toBe(true);
    const { graph } = demo.site.workflows!.at(-1)!;
    const lab = graph.blocks[1];
    lab.people = 0;
    expect(assessReadiness(demo, "lab").blocked).toBe(true);
    lab.people = 1;
    delete lab.owner;
    expect(assessReadiness(demo, "lab").blocked).toBe(false);
    lab.owner = "Quality";
    expect(assessReadiness(demo, "lab").blocked).toBe(true);
    graph.edges[0].owner = "Lab";
    expect(assessReadiness(demo, "lab").blocked).toBe(false);
    demo.site.departmentStaff = {
      ...departmentStaff(demo.site),
      Lab: { Früh: 0, Spät: 1, Nacht: 0 },
    };
    expect(assessReadiness(demo, "lab").checks).toContainEqual(
      expect.objectContaining({ label: "Shift coverage", level: "warning" }),
    );
  });

  it("preserves the source and demonstrates real waits on two shifts in the teaching case", () => {
    const study = baselineV7Study();
    const snapshot = structuredClone(study);
    const demo = labExample(study);
    const report = assessReadiness(demo, "lab");
    expect(report.blocked).toBe(false);
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        label: "Distribution evidence",
        detail: expect.stringContaining("1 assumed"),
      }),
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({ label: "Sample transport", level: "ok" }),
    );
    const waits = (s: WeekStudy) => {
      const run = simulateWeek(s.site, s.plan, s.options);
      expect(run.issues).toEqual([]);
      expect(
        run.events.some((e) => e.processOwner === "Lab" && e.crew?.length),
      ).toBe(true);
      return run.events
        .filter((e) => e.processOwner === "Lab" && e.kind === "staff")
        .reduce((n, e) => n + e.end - e.start, 0);
    };
    const baseline = waits(demo);
    expect(baseline).toBeGreaterThan(0);
    for (const value of [1, 2, 3])
      expect(
        waits(applySetting(demo, { key: "labStaff", value })),
      ).toBeLessThan(baseline);
    expect(study).toEqual(snapshot);
    expect(() => labExample(demo)).toThrow();
  }, 30000);

  it("counts only effective links in the proposed horizon, including repeated schedules and later demand", () => {
    const study = labExample(baselineV7Study());
    const coverage = (demand: "pool" | "repeat" | "carry") =>
      assessReadiness(
        { ...study, period: { weeks: 8, week: 1, demand } },
        "lab",
      ).checks.find((c) => c.label === "Order coverage");
    expect(coverage("carry")?.detail).toContain("25 of 25");
    expect(coverage("repeat")?.detail).toContain("150 of 150");
    expect(coverage("pool")).toMatchObject({
      level: "warning",
      detail: expect.stringMatching(/^25 of /),
    });
  });
  it("checks due orders and planner coverage without assuming Production can sign off", () => {
    const study = baselineV7Study();
    const check = () => assessReadiness(study, "planning");
    expect(check().blocked).toBe(false);
    study.plan.orders.forEach((o) => (o.due = 20000));
    expect(check().checks).toContainEqual(
      expect.objectContaining({ label: "Demand", level: "warning" }),
    );
    study.site.planner = {
      minutes: 30,
      sequence: "due",
      recovery: "review",
      reviewMinutes: 10,
    };
    study.site.departmentStaff = {
      ...departmentStaff(study.site),
      Planning: { Früh: 0, Spät: 0, Nacht: 0 },
    };
    expect(check().blocked).toBe(true);
    expect(assessReadiness(study, "production").blocked).toBe(true);
    study.site.departmentStaff.Planning.Spät = 1;
    expect(check().blocked).toBe(false);
    expect(assessReadiness(study, "lab", processId("deleted")).blocked).toBe(
      true,
    );
    study.plan.orders[0].routeId = "unapproved";
    expect(check().blocked).toBe(true);
    study.plan.orders = [];
    expect(check().blocked).toBe(true);
  });
});
