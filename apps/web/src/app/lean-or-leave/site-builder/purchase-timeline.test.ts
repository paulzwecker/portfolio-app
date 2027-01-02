import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { summarizeHorizon } from "./horizon";
import { plannedPurchases } from "./procurement-plan";
import { PurchaseTimeline } from "./purchase-timeline";
import type { PurchaseTrace } from "./purchase-timing";
import { dynamicMaterialsStudy } from "./week-dynamic.fixture";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";

function view(props: ComponentProps<typeof PurchaseTimeline>) {
  return renderToStaticMarkup(createElement(PurchaseTimeline, props))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function studyAt(release: number) {
  const study = dynamicMaterialsStudy();
  const { site, plan, options } = study;
  plan.orders = plan.orders.slice(0, 3);
  plan.orders[1].release = release;
  options.dynamicMaterials = true;
  const material = site.materials!.find((m) => m.id === "base")!;
  material.supplierLeadHours = 16;
  material.purchaseReviewHours = 4;
  return study;
}

describe("Purchase timeline", () => {
  it("shows supplier and receipt targets without disclosing simulated delays in the plan", () => {
    const { site, plan } = studyAt(2599);
    const lots = plannedPurchases(site, [plan]).lots;
    const text = view({ site, lots });
    expect(text).toContain("Request 44 h before week start");
    expect(text).toContain(
      "Request Tue 21:20 Supplier commitment Wed 01:20 Receipt Wed 17:20",
    );
    expect(text).not.toContain("undefined");
    expect(text).not.toContain("Arrived");
    expect(view({ site, lots, materialId: "paper" })).toBe("");
  });

  it("distinguishes a cancelled C01 request from a firm delivery and released B01 surplus", () => {
    for (const release of [2599, 2601]) {
      const study = studyAt(release);
      const { site, plan, options } = study;
      const run = simulateWeek(site, plan, options);
      expect(run.issues).toEqual([]);
      const next = view({ site, run, lotIds: new Set(["IN-base-C01-1-mix"]) });
      const donor = view({ site, run, lotIds: new Set(["IN-base-B01-1-mix"]) });
      const metrics = summarizeHorizon(study, run, 1).purchases;
      expect(next).toContain("Requested Tue 21:20");
      expect(next).not.toContain("IN-base-B01-1-mix");
      if (release < 2600) {
        expect(next).toContain("Cancelled Wed 01:19");
        expect(next).toContain("Commitment target Wed 01:20");
        expect(next).not.toContain("Arrived");
        expect(donor).not.toContain("125 kg surplus");
        expect(metrics).toMatchObject({
          commitments: 2,
          receipts: 2,
          cancellations: 1,
          surplus: 0,
        });
      } else {
        expect(next).toContain("Committed Wed 01:20");
        expect(next).toContain("Arrived Wed 17:20");
        expect(donor).toContain("125 kg surplus");
        expect(metrics).toMatchObject({
          commitments: 3,
          receipts: 3,
          cancellations: 0,
          surplus: 1,
        });
      }
    }
  });

  it("never labels an outstanding order, a held delivery or expired stock as available surplus", () => {
    const study = studyAt(2601);
    const { site, plan, options } = study;
    const result = simulateWeek(site, plan, options);
    const trace: PurchaseTrace = {
      lotId: "C",
      materialId: "base",
      plannedQuantity: 125,
      quantity: 125,
      remaining: 125,
      requestAt: 0,
      commitAt: 100,
      plannedAt: 180,
      requestedAt: 0,
      approvedAt: 130,
      committedAt: 130,
      status: "committed",
    };
    const run = { ...result, purchases: [trace] };
    expect(view({ site, run })).toContain(
      "Committed Mon 08:10 Target Mon 07:40",
    );
    expect(view({ site, run })).toContain("Receipt target Mon 09:00");
    expect(view({ site, run })).not.toContain("Arrived");
    trace.arrivedAt = 210;
    for (const status of ["checking", "held", "expired"] as const) {
      trace.status = status;
      expect(view({ site, run })).not.toContain("125 kg surplus");
      expect(summarizeHorizon(study, run, 1).purchases?.surplus).toBe(0);
    }
    trace.status = "released";
    trace.releasedAt = WEEK + 30;
    expect(view({ site, run })).toContain("Released W2 Mon 06:30");
    expect(view({ site, run })).toContain("125 kg surplus");
    expect(view({ site, run: { ...run, issues: ["invalid"] } })).toBe("");
    expect(view({ site, run: { ...run, purchases: undefined } })).toBe("");
  });
});
