import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MaterialChange } from "./dynamic-materials";
import { summarizeHorizon } from "./horizon";
import { MaterialReallocation } from "./procurement";
import { dynamicMaterialsStudy } from "./week-dynamic.fixture";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { WEEK, type WeekResult } from "./week-model";

function fixture() {
  const study = dynamicMaterialsStudy();
  const { site, plan, options } = study;
  const run = simulateWeek(site, plan, options);
  expect(run.issues).toEqual([]);
  const view = (result: WeekResult, materialId?: string) =>
    renderToStaticMarkup(
      createElement(MaterialReallocation, {
        site,
        run: result,
        materialId,
        expanded: true,
      }),
    )
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const metrics = (result: WeekResult) =>
    summarizeHorizon(study, result, 2).materialChanges;
  return { study, run, view, metrics };
}

describe("Material reallocation results", () => {
  it("shows cross-week reservations and purchases without linked inventory", () => {
    const { study, view, metrics } = fixture();
    const { site, plan, options } = study;
    delete site.inventory;
    const result = simulatePeriod(
      site,
      [
        { ...plan, orders: plan.orders.slice(0, 1) },
        { ...plan, orders: plan.orders.slice(1) },
      ],
      { ...options, dynamicMaterials: true },
    );
    expect(result.issues).toEqual([]);
    const resin = view(result, "base");
    expect(resin).toContain("Released 125 kg · W2-B01-1-mix");
    expect(resin).toContain("Reassigned 125 kg · W2-C01-1-mix");
    expect(resin).toContain("Cancelled purchase · 125 kg → 0 kg");
    expect(view(result)).toContain("Next changes");
    expect(metrics(result)?.cancelled).toBeGreaterThanOrEqual(3);
  });

  it("distinguishes an inactive rule, an unchanged run and invalid results", () => {
    const { run, view, metrics } = fixture();
    expect(view(run)).toBe("");
    expect(metrics(run)).toBeUndefined();
    const active = { ...run, materialPlan: { lots: [], changes: [] } };
    expect(view(active)).toContain("No material changes");
    expect(metrics(active)).toMatchObject({ containers: 0, slots: 0 });
    expect(view({ ...active, issues: ["Invalid run"] })).toBe("");
  });

  it("separates released and reassigned amounts from whole-container savings across weeks", () => {
    const { run, view, metrics } = fixture();
    const base = { at: WEEK + 5, materialId: "base", lotId: "B", amount: 125 };
    const reduction = {
      ...base,
      kind: "reduce" as const,
      lotId: "C",
      containers: 1,
    };
    const changes: MaterialChange[] = [
      { ...base, kind: "release", operation: "B01-1-mix" },
      { ...base, kind: "transfer", operation: "C01-1-mix", previousLotId: "C" },
      { ...reduction, before: 250, after: 125, slots: 0 },
      {
        ...reduction,
        lotId: "D",
        materialId: "paper",
        amount: 1000,
        before: 2000,
        after: 1000,
        slots: 1,
      },
      { ...reduction, at: WEEK + 10, before: 125, after: 0, slots: 1 },
    ];
    const active = { ...run, materialPlan: { lots: [], changes } };
    expect(metrics(active)).toEqual({
      releases: 1,
      transfers: 1,
      cancelled: 1,
      reduced: 1,
      containers: 3,
      slots: 2,
    });
    const resin = view(active, "base");
    expect(resin).toContain("2 containers avoided · 1 inbound slot avoided");
    expect(resin).toContain("W2 Mon 06:05");
    expect(resin).toContain("Released 125 kg · B01-1-mix");
    expect(resin).toContain("Reassigned 125 kg · C01-1-mix C → B");
    expect(resin).toContain("Reduced purchase · 250 kg → 125 kg");
    expect(resin).toContain("Cancelled purchase · 125 kg → 0 kg");
    expect(resin).not.toContain("Backing paper");
    expect(view(active, "paper")).toContain(
      "Reduced purchase · 2,000 m → 1,000 m",
    );
    expect(view(active, "paper-lower")).toContain("No material changes");
  });
});
