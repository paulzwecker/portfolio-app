import { describe, expect, it } from "vitest";
import { departmentStaff } from "./department-staff";
import { materialWaits } from "./material-wait";
import { materialWaitStudy } from "./material-wait.fixture";
import { waitHighlights } from "./material-wait-highlight";
import { simulateProcess } from "./process-v7";
import { planningReport } from "./production-plan";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { parseStudy, serializeStudy, type WeekStudy } from "./week-study";

const receipt = "IN-base-A01-1-mix";
const operation = "A01-1-mix";
const graphFor = ({ site }: WeekStudy) =>
  site.workflows!.find((model) => model.id === "goods")!.graph;

function execute({ site, plan, options }: WeekStudy) {
  const run = simulateWeek(site, plan, options);
  expect(run.issues).toEqual([]);
  return { run, waits: materialWaits(site, run) };
}

describe("Trace one mixer call back to the material workflow", () => {
  it.each([
    ["approval", "Purchasing", 60, 240],
    ["unload", "Warehouse", 185, 365],
    ["inspection", "Lab", 250, 430],
  ] as const)(
    "matches a 120 min increase at %s across trial, schedule and run, then recovers by undoing just that edit",
    (blockId, owner, start, end) => {
      const study = parseStudy(serializeStudy(materialWaitStudy(blockId)));
      const graph = graphFor(study);
      const { run, waits } = execute(study);
      expect(run.lots).toMatchObject([
        {
          id: "A01-1",
          start: 1110,
          area: 3000,
          status: "complete",
          stockUses: [
            { operation, lotId: receipt, amount: 125, issuedAt: 455 },
          ],
        },
      ]);
      expect(waits).toMatchObject([
        {
          lotId: "A01-1",
          machineId: "M2",
          operation,
          start: 180,
          end: 440,
          status: "released",
          supplies: [
            {
              inventoryId: receipt,
              materialId: "base",
              readyAt: 440,
              critical: true,
            },
          ],
        },
      ]);
      const cause = waits[0].supplies[0].reasons.find(
        (r) => r.blockId === blockId,
      );
      expect(cause).toMatchObject({
        owner,
        modelId: "goods",
        start,
        end,
        critical: true,
        ...(blockId === "approval" && { overrun: 120 }),
      });
      expect(waitHighlights(waits[0])).toEqual([cause]);
      expect(run.events).toContainEqual(
        expect.objectContaining({
          lotId: receipt,
          blockId,
          processOwner: owner,
          start,
          end,
        }),
      );
      // The standalone process starts with the request, 60 min after the
      // start of this week. A delayed supplier approval shifts the shipment.
      const trial = simulateProcess(study.site, graph);
      expect(trial.issues).toEqual([]);
      expect(trial.steps.find((s) => s.blockId === blockId)).toMatchObject({
        start: start - 60,
        end: end - 60,
      });
      expect(trial.steps.find((s) => s.blockId === "issue")?.end).toBe(
        455 - 60,
      );
      const report = planningReport({ ...study, weeks: 1, backlog: false });
      expect(report.issues).toEqual([]);
      expect(report.operations.find((o) => o.assetId === "M2")).toMatchObject({
        lotId: "A01-1",
        plannedStart: 180,
        actualStart: 1110,
      });
      expect(materialWaits(study.site, report.run)).toEqual(waits);

      graph.blocks.find((b) => b.id === blockId)!.minutes = 60;
      expect(study).toEqual(parseStudy(serializeStudy(materialWaitStudy())));
      const control = execute(study);
      expect(control.waits).toMatchObject([{ start: 180, end: 320 }]);
      expect(control.run.lots).toMatchObject([
        {
          start: 990,
          area: 3000,
          status: "complete",
          stockUses: [{ issuedAt: 335 }],
        },
      ]);
    },
  );

  it("counts two overlapping receipts once and identifies the last release", () => {
    const study = materialWaitStudy();
    study.site.inventory![0].confirmed = [
      { id: "EARLY", arrival: 100, quantity: 55 },
      { id: "LAST", arrival: 180, quantity: 70 },
    ];
    const { waits, run } = execute(study);
    expect(run.lots[0].start).toBe(990);
    expect(waits).toMatchObject([{ start: 180, end: 320 }]);
    expect(waits[0].supplies).toHaveLength(2);
    expect(waits[0].supplies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          inventoryId: "PO-base-EARLY",
          readyAt: 240,
          critical: false,
        }),
        expect.objectContaining({
          inventoryId: "PO-base-LAST",
          readyAt: 320,
          critical: true,
        }),
      ]),
    );
  });

  it("separates delayed delivery from purchasing when approval was on time", () => {
    const study = materialWaitStudy();
    study.site.inventory![0].delayHours = 2;
    const { waits, run } = execute(study);
    expect(run.purchases).toMatchObject([{ committedAt: 120, arrivedAt: 300 }]);
    expect(waits).toMatchObject([{ start: 180, end: 440 }]);
    const reasons = waits[0].supplies[0].reasons;
    expect(waitHighlights(waits[0])).toMatchObject([
      { stage: "Delivery", start: 180, end: 300 },
    ]);
    expect(reasons.some((r) => r.stage === "Purchasing" && r.critical)).toBe(
      false,
    );
  });

  it("shows elapsed supplier delay after late approval without revealing a future arrival", () => {
    const study = materialWaitStudy("approval");
    study.site.inventory![0].delayHours = 200;
    const { waits, run } = execute(study);
    expect(run.purchases?.[0].arrivedAt).toBeUndefined();
    expect(waits).toMatchObject([{ start: 180, end: WEEK, status: "pending" }]);
    expect(waitHighlights(waits[0])).toMatchObject([
      { stage: "Delivery", start: 240, end: WEEK, overrun: WEEK - 300 },
    ]);
  });

  it("ends the wait on quarantine without inventing a material release", () => {
    const study = materialWaitStudy();
    const lab = graphFor(study).blocks.find((b) => b.id === "inspection")!;
    lab.outcomes!.forEach((o, i) => (o.probability = i === 1 ? 100 : 0));
    const { waits, run } = execute(study);
    expect(run.lots[0].status).toBe("blocked");
    expect(waits).toMatchObject([{ start: 180, end: 310, status: "held" }]);
    expect(waits[0].supplies[0].readyAt).toBeUndefined();
    expect(waits[0].supplies[0].stopReason).toContain("Quarantine lot");
    expect(run.lots[0].stockUses![0].issuedAt).toBeUndefined();
  });

  it("keeps an unstaffed approval pending through the end of the week", () => {
    const study = materialWaitStudy();
    study.site.departmentStaff = departmentStaff(study.site);
    study.site.departmentStaff.Purchasing = { Früh: 0, Spät: 0, Nacht: 0 };
    const { waits, run } = execute(study);
    expect(run.lots[0].start).toBeUndefined();
    expect(waits).toMatchObject([{ start: 180, end: WEEK, status: "pending" }]);
    expect(waits[0].supplies[0].reasons).toContainEqual(
      expect.objectContaining({
        owner: "Purchasing",
        blockId: "approval",
        end: WEEK,
      }),
    );
  });

  it("does not charge picking, issue or oven preparation as a wait for released stock", () => {
    const study = materialWaitStudy();
    study.site.inventory![0].opening = 125;
    const { waits, run } = execute(study);
    expect(run.lots[0].stockUses![0].issuedAt).toBe(195);
    expect(run.lots[0].start).toBe(850);
    expect(waits).toEqual([]);
  });

  it("attributes a timed material handover without inventing an editable process block", () => {
    const study = materialWaitStudy();
    const edge = graphFor(study).edges.find((e) => e.from === "unload")!;
    Object.assign(edge, {
      name: "Move sample",
      owner: "Warehouse",
      minutes: 200,
      people: 1,
    });
    const { waits } = execute(study);
    expect(waits).toMatchObject([{ start: 180, end: 520 }]);
    const highlights = waitHighlights(waits[0]);
    expect(highlights).toMatchObject([
      {
        label: "Move sample",
        owner: "Warehouse",
        start: 245,
        end: 445,
        critical: true,
      },
    ]);
    expect(highlights[0].blockId).toBeUndefined();
  });

  it("distinguishes the delaying branch of two real parallel approvals", () => {
    const study = materialWaitStudy("approval");
    const graph = graphFor(study);
    graph.edges.find((e) => e.to === "approval")!.to = "split";
    graph.edges.find((e) => e.from === "approval")!.from = "join";
    graph.blocks.push(
      {
        id: "split",
        name: "Parallel approvals",
        kind: "split",
        groupId: "flow",
      },
      {
        id: "certificate",
        name: "Check supplier certificate",
        kind: "activity",
        groupId: "flow",
        owner: "Quality",
        minutes: 150,
        people: 1,
      },
      { id: "join", name: "Both replies", kind: "join", groupId: "flow" },
    );
    for (const id of ["approval", "certificate"])
      graph.edges.push({ from: "split", to: id }, { from: id, to: "join" });

    const { waits } = execute(study);
    expect(waits).toMatchObject([{ start: 180, end: 440 }]);
    expect(waits[0].supplies[0].reasons).toContainEqual(
      expect.objectContaining({
        blockId: "certificate",
        owner: "Quality",
        start: 60,
        end: 210,
        critical: false,
      }),
    );
    expect(waitHighlights(waits[0])).toMatchObject([
      { blockId: "approval", overrun: 120 },
    ]);

    // Even when the handover exceeds the purchase overrun it finishes
    // before Purchasing, so shortening it alone cannot improve the wait.
    graph.blocks.find((b) => b.id === "certificate")!.minutes = 10;
    Object.assign(
      graph.edges.find((e) => e.to === "certificate")!,
      {
        name: "Send certificate",
        kind: "information",
        owner: "Quality",
        minutes: 150,
        people: 1,
      },
    );
    const [parallel] = execute(study).waits;
    expect(parallel.supplies[0].reasons).toContainEqual(
      expect.objectContaining({
        label: "Send certificate",
        owner: "Quality",
        start: 60,
        end: 210,
        critical: false,
      }),
    );
    expect(waitHighlights(parallel)).toMatchObject([{ blockId: "approval" }]);
  });

  it("does not invent a separate supplier delay while an untimed purchase is being approved", () => {
    const study = materialWaitStudy("approval");
    const base = study.site.materials!.find((m) => m.id === "base")!;
    delete base.supplierLeadHours;
    delete base.purchaseReviewHours;
    const { waits } = execute(study);
    expect(waits).toMatchObject([{ start: 180, end: 500 }]);
    expect(waitHighlights(waits[0])).toMatchObject([
      { blockId: "approval", start: 180, end: 360 },
    ]);
  });

  it("recognizes a late approval for a pre-week request without blaming normal transit for the same delay", () => {
    const study = materialWaitStudy("approval");
    study.site.materials!.find((m) => m.id === "base")!.supplierLeadHours = 4;
    const { waits, run } = execute(study);
    expect(run.purchases).toMatchObject([
      { requestAt: -120, commitAt: -60, approvedAt: 60, arrivedAt: 300 },
    ]);
    expect(waits).toMatchObject([{ start: 180, end: 440 }]);
    expect(waitHighlights(waits[0])).toMatchObject([
      { blockId: "approval", start: -120, end: 60, overrun: 120 },
    ]);
  });
});
